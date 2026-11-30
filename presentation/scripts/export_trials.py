"""
Export trial results from a local working project into presentation/data/trials.json.

Table of contents
1. Inputs: trial doc metadata plus each run's scored answers
2. Output: numbers and IDs only, never contract text

=== 1. Inputs ===
Run from the repo root, pointing at the folder that holds the trial run outputs:
    python presentation/scripts/export_trials.py --source /path/to/working/project
Each trial doc (trials/*.html) carries a JSON metadata block naming its run folder
and settings. Scores come from <run>/baseline-exact and <run>/tuned-exact.
"""
import argparse
import json
import logging
import re
from pathlib import Path

LOGGER = logging.getLogger(__name__)
ROOT = Path(__file__).resolve().parents[1]
TRIALS = {  # doc name -> track and short label
    "03-score-108": ("cortex", "Qwen3 0.6B"),
    "04-qwen3-1.7b": ("cortex", "Qwen3 1.7B"),
    "05-balanced-data": ("cortex", "Qwen3 0.6B, balanced data"),
    "06-qwen3-8b": ("cortex", "Qwen3 8B"),
    "07-qwen3-4b-qlora": ("custom", "Qwen3 4B Instruct, QLoRA"),
}
CATEGORIES = ["Governing Law", "Anti-Assignment", "Termination For Convenience"]
# Notebook step times, including queueing or pool startup, when the doc's cost block has none.
MINUTES = {"07-qwen3-4b-qlora": 143.5}  # 12.3 before + 122.4 train + 8.8 after


def scores(folder):
    metrics = json.loads((folder / "metrics.json").read_text())
    rows = [json.loads(line) for line in (folder / "predictions_scored.jsonl").read_text().splitlines() if line.strip()]
    count = lambda keep: sum(row["exact"] for row in rows if keep(row))
    return {
        "exact": count(lambda row: True), "questions": len(rows),
        "passage": count(lambda row: row["gold_count"]), "passageQuestions": sum(1 for row in rows if row["gold_count"]),
        "noPassage": count(lambda row: not row["gold_count"]), "noPassageQuestions": sum(1 for row in rows if not row["gold_count"]),
        "validFormat": round(metrics["schema_valid_rate"] * metrics["examples"]),
        "keyPassagesFound": metrics["true_positive"], "keyPassages": metrics["true_positive"] + metrics["false_negative"],
        "passagesNotInKey": metrics["false_positive"], "notInContract": metrics["unsupported_span_count"],
        "precision": metrics["exact_span_precision"], "recall": metrics["exact_span_recall"], "f1": metrics["exact_span_f1"],
        "byCategory": {category: {
            "passage": count(lambda row, c=category: row["category"] == c and row["gold_count"]),
            "passageQuestions": sum(1 for row in rows if row["category"] == category and row["gold_count"]),
            "noPassage": count(lambda row, c=category: row["category"] == c and not row["gold_count"]),
            "noPassageQuestions": sum(1 for row in rows if row["category"] == category and not row["gold_count"]),
        } for category in CATEGORIES},
    }


"""
=== 2. Output ===
"""
def main():
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    parser = argparse.ArgumentParser(description="Export trial results for the presentation")
    parser.add_argument("--source", type=Path, required=True, help="working project folder holding trials/ and run outputs")
    args = parser.parse_args()
    trials = []
    for name, (track, label) in TRIALS.items():
        text = (args.source / "trials" / f"{name}.html").read_text()
        meta = json.loads(re.search(r'id="snowflake-report-metadata">(.*?)</script>', text, re.S).group(1))
        run = args.source / meta["runRoot"]
        params, cost = meta["parameters"], meta.get("cost") or {}
        trials.append({
            "id": name, "number": int(name[:2]), "track": track, "label": label,
            "model": params.get("modelName") or {"qwen3-0.6b": "Qwen/Qwen3-0.6B"}[params["MODEL"]],
            "method": f"QLoRA rank {params['LORA_RANK']}, 4-bit base" if track == "custom" else f"LoRA rank {params['loraRank']}",
            "trainSelection": params["TRAIN_SELECTION"], "passes": params["PASSES"], "steps": params["steps"],
            "learningRate": params.get("learningRate", params.get("LEARNING_RATE")),
            "batchSize": params.get("batchSize", params.get("BATCH_SIZE")),
            "compute": params.get("hardware") or params.get("computePool"),
            "minutes": cost.get("minutes") or MINUTES.get(name),
            "credits": cost.get("estimatedAiCredits") or cost.get("meteredCredits"),
            "creditType": "AI credits (estimate)" if "estimatedAiCredits" in cost else ("compute credits (metered)" if cost else None),
            "before": scores(run / "baseline-exact"), "after": scores(run / "tuned-exact"),
        })
    out = ROOT / "data" / "trials.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"split": "validation", "dataset": "prepared-30k", "trials": trials}, indent=2) + "\n")
    for trial in trials:
        LOGGER.info("%s %s: %d before, %d after", trial["id"], trial["label"], trial["before"]["exact"], trial["after"]["exact"])


if __name__ == "__main__":
    main()
