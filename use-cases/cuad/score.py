"""
Score exact evidence spans on a declared split; no model or judge required.

Table of contents
1. Imports and logging
2. Strict raw-output JSON parsing
3. Aggregate metric calculations
4. Prediction alignment, example scoring, and quality slices
5. Command-line inputs, checksummed reports, and script entry point

=== 1. Imports and logging ===
Reuse local bundle validation and canonical output helpers from the data loader.
Hashing and temporary directories support traceable report publication.
No model, external judge, or Snowflake connection is required by this scorer.
"""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import json
import logging
from pathlib import Path
from tempfile import TemporaryDirectory

from load_data import ROOT, canonical, file_sha256, validate_bundle, write_jsonl

LOGGER = logging.getLogger(__name__)


"""
=== 2. Strict raw-output JSON parsing ===
Reject duplicate JSON keys instead of accepting whichever value appeared last.
Require a raw response string with exactly category and spans, matching the task.
Extra prose, wrong categories, blank strings, and repeated spans remain failures;
an empty list is the valid representation of no answer.
"""
def unique_keys(pairs: list[tuple]) -> dict:
    value = {}
    for key, item in pairs:
        if key in value:
            raise ValueError(f"Duplicate JSON key: {key}")
        value[key] = item
    return value


def parse_prediction(raw: object, category: str) -> dict:
    if not isinstance(raw, str):
        raise ValueError("prediction must be a JSON string containing the raw model output")
    value = json.loads(raw, object_pairs_hook=unique_keys)
    if not isinstance(value, dict) or set(value) != {"category", "spans"} or value["category"] != category:
        raise ValueError("Expected exactly category and spans, with the requested category.")
    spans = value["spans"]
    if not isinstance(spans, list) or any(not isinstance(span, str) or not span.strip() for span in spans):
        raise ValueError("spans must be a list of nonempty strings.")
    if len(set(spans)) != len(spans):
        raise ValueError("Repeated spans are invalid.")
    return value


"""
=== 3. Aggregate metric calculations ===
Combine row-level matches into schema validity, answer-set accuracy, and micro
exact-span precision/recall/F1, plus no-answer correctness and failure counts.
Undefined ratios return None; validity and answer-set metrics must accompany
span precision because an invalid nonoutput supplies no predicted false positives.
"""
def aggregate(rows: list[dict]) -> dict:
    total = len(rows)
    true_positive = sum(row["true_positive"] for row in rows)
    false_positive = sum(row["false_positive"] for row in rows)
    false_negative = sum(row["false_negative"] for row in rows)
    negatives = [row for row in rows if row["gold_count"] == 0]
    return {
        "examples": total,
        "schema_valid_rate": sum(row["valid"] for row in rows) / total if total else None,
        "exact_answer_set_rate": sum(row["exact"] for row in rows) / total if total else None,
        "exact_span_precision": true_positive / (true_positive + false_positive) if true_positive + false_positive else None,
        "exact_span_recall": true_positive / (true_positive + false_negative) if true_positive + false_negative else None,
        "exact_span_f1": 2 * true_positive / (2 * true_positive + false_positive + false_negative) if 2 * true_positive + false_positive + false_negative else None,
        "no_answer_correct_rate": sum(row["exact"] for row in negatives) / len(negatives) if negatives else None,
        "unsupported_span_count": sum(row["unsupported_span_count"] for row in rows),
        "missing_prediction_count": sum(row["missing"] for row in rows),
        "invalid_output_count": sum(not row["valid"] for row in rows),
        "true_positive": true_positive, "false_positive": false_positive, "false_negative": false_negative,
    }


"""
=== 4. Prediction alignment, example scoring, and quality slices ===
Match outputs to the requested split by stable example ID; reject duplicates
and out-of-split IDs so predictions cannot alter the evaluation population.
Preserve every expected example, including missing and invalid outputs, and
report category slices and documents with all selected categories correct.
"""
def score_predictions(examples: list[dict], predictions: list[dict], split: str) -> tuple[dict, list[dict]]:
    selected = [example for example in examples if example["split"] == split]
    if not selected:
        raise ValueError(f"No examples in split: {split}")
    expected_ids = {example["example_id"] for example in selected}
    if len(expected_ids) != len(selected):
        raise ValueError("Duplicate expected example IDs.")
    prediction_lookup = {}
    for prediction in predictions:
        if not isinstance(prediction, dict) or not isinstance(prediction.get("example_id"), str):
            raise ValueError("Prediction rows require a string example_id.")
        example_id = prediction["example_id"]
        if example_id in prediction_lookup or example_id not in expected_ids:
            raise ValueError(f"Duplicate or out-of-split prediction ID: {example_id}")
        prediction_lookup[example_id] = prediction.get("prediction")
    """
    Compare unordered exact-string sets, not normalized or semantically judged text.
    A passage outside the source is unsupported; source-supported but irrelevant
    passages are still false positives. Invalid outputs retain all missed gold spans.
    """
    rows = []
    for example in selected:
        gold = set(json.loads(example["completion"])["spans"])
        example_id = example["example_id"]
        missing = example_id not in prediction_lookup
        raw = prediction_lookup.get(example_id)
        valid, error, predicted = False, "Missing prediction", set()
        if not missing:
            try:
                predicted = set(parse_prediction(raw, example["category"])["spans"])
                valid, error = True, None
            except (ValueError, TypeError) as failure:
                error = str(failure)
        rows.append({
            "example_id": example_id, "document_id": example["document_id"], "category": example["category"],
            "valid": valid, "missing": missing, "error": error, "prediction": raw,
            "expected_completion": example["completion"], "gold_count": len(gold),
            "exact": valid and predicted == gold,
            "true_positive": len(predicted & gold), "false_positive": len(predicted - gold),
            "false_negative": len(gold - predicted),
            "unsupported_span_count": sum(span not in example["context"] for span in predicted),
        })
    summary = aggregate(rows)
    summary["by_category"] = {
        category: aggregate([row for row in rows if row["category"] == category])
        for category in sorted({row["category"] for row in rows})
    }
    by_document = Counter(row["document_id"] for row in rows)
    correct = Counter(row["document_id"] for row in rows if row["exact"])
    summary["all_selected_categories_correct_document_rate"] = sum(correct[doc] == count for doc, count in by_document.items()) / len(by_document)
    return summary, rows


"""
=== 5. Command-line inputs, checksummed reports, and script entry point ===
Validate the prepared dataset, read prediction bytes once, and score a declared split.
Record the dataset and input fingerprints, then stage row evidence and metrics.
Publish metrics last with the row-file checksum to expose interrupted mixed reports.
Importing this module does not evaluate outputs or write any files.
"""
def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared-dir", type=Path, default=ROOT / "data/prepared")
    parser.add_argument("--predictions", type=Path, required=True)
    parser.add_argument("--split", choices=("train", "validation", "test"), default="test")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "outputs/evaluation")
    args = parser.parse_args()
    try:
        _, examples, manifest = validate_bundle(args.prepared_dir)
        snapshot = args.predictions.read_bytes()
        predictions = [json.loads(line, object_pairs_hook=unique_keys) for line in snapshot.decode("utf-8").splitlines() if line.strip()]
        summary, rows = score_predictions(examples, predictions, args.split)
        summary.update({"dataset_fingerprint": manifest["dataset_fingerprint"], "split": args.split,
                        "scorer": "exact-string-span-sets-v1", "predictions_sha256": hashlib.sha256(snapshot).hexdigest()})
        args.output_dir.mkdir(parents=True, exist_ok=True)
        # Publish metrics last, linked to row evidence by checksum, so interrupted
        # replacements are detectable rather than silently mixing report versions.
        with TemporaryDirectory(dir=args.output_dir) as staging:
            stage = Path(staging)
            write_jsonl(stage / "predictions_scored.jsonl", rows)
            summary["scored_predictions_sha256"] = file_sha256(stage / "predictions_scored.jsonl")
            (stage / "metrics.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
            (stage / "predictions_scored.jsonl").replace(args.output_dir / "predictions_scored.jsonl")
            (stage / "metrics.json").replace(args.output_dir / "metrics.json")
        LOGGER.info("Scored %d examples: %s", len(rows), canonical(summary))
    except (ValueError, KeyError, OSError) as error:
        parser.exit(2, f"Error: {error}\n")


if __name__ == "__main__":
    main()