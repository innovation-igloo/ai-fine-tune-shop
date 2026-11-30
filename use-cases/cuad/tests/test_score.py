"""
Offline raw-output scorer tests.

Table of contents
1. Imports and positive/negative evaluation fixtures
2. Perfect-output metric checks
3. Missing, malformed, unsupported, and irrelevant outputs
4. Strict response schema and example-ID boundaries
5. Missing response fields and duplicate JSON keys

=== 1. Imports and positive/negative evaluation fixtures ===
Define two questions for one document: one exact positive span and one no-answer case.
Reuse canonical target rendering, but keep responses synthetic and local.
This tests scorer behavior without a model, LLM judge, or Snowflake connection.
"""
import pytest

from load_data import canonical
from score import parse_prediction, score_predictions


def examples():
    return [
        {"example_id": "positive", "document_id": "doc-1", "split": "test", "category": "Law", "context": "New York. A contract.", "completion": canonical({"category": "Law", "spans": ["New York."]})},
        {"example_id": "negative", "document_id": "doc-1", "split": "test", "category": "Audit", "context": "New York. A contract.", "completion": canonical({"category": "Audit", "spans": []})},
    ]


"""
=== 2. Perfect-output metric checks ===
Feed the expected completions back as predictions to establish the scorer's upper bound.
Check validity, exact answer sets, span F1, and all-category document correctness.
A perfect fixture result verifies arithmetic, not actual model performance.
"""
def test_perfect_predictions():
    expected = examples()
    summary, rows = score_predictions(expected, [{"example_id": record["example_id"], "prediction": record["completion"]} for record in expected], "test")
    assert summary["exact_answer_set_rate"] == 1
    assert summary["schema_valid_rate"] == 1
    assert summary["exact_span_f1"] == 1
    assert summary["all_selected_categories_correct_document_rate"] == 1
    assert len(rows) == 2


"""
=== 3. Missing, malformed, unsupported, and irrelevant outputs ===
Missing rows and non-JSON responses must remain failures in the expected population.
Distinguish invented text from irrelevant text that really appears in the source:
both are false positives, but only invented text increments unsupported-span counts.
"""
def test_missing_and_invalid_remain_failures():
    summary, rows = score_predictions(examples(), [{"example_id": "negative", "prediction": "not JSON"}], "test")
    assert summary["missing_prediction_count"] == 1
    assert summary["invalid_output_count"] == 2
    assert summary["exact_answer_set_rate"] == 0
    assert summary["exact_span_recall"] == 0
    assert summary["exact_span_precision"] is None
    assert summary["no_answer_correct_rate"] == 0


def test_hallucinated_and_irrelevant_supported_spans():
    predictions = [
        {"example_id": "positive", "prediction": canonical({"category": "Law", "spans": ["A contract."]})},
        {"example_id": "negative", "prediction": canonical({"category": "Audit", "spans": ["made up"]})},
    ]
    summary, _ = score_predictions(examples(), predictions, "test")
    assert summary["unsupported_span_count"] == 1
    assert summary["false_positive"] == 2
    assert summary["false_negative"] == 1


"""
=== 4. Strict response schema and example-ID boundaries ===
Test fences, wrong categories, repeated/empty spans, extra keys, and parsed objects.
Reject duplicate and unknown prediction IDs rather than changing the evaluation set.
No response repair or convenient out-of-split filtering is allowed by these checks.
"""
@pytest.mark.parametrize("raw", ["```json\n{}\n```", "[]", '{"category":"Wrong","spans":[]}', '{"category":"Law","spans":["x","x"]}', '{"category":"Law","spans":[""]}', '{"category":"Law","spans":[],"extra":1}', {"category": "Law", "spans": []}])
def test_strict_output_schema(raw):
    with pytest.raises(ValueError):
        parse_prediction(raw, "Law")


def test_duplicate_extra_ids_fail():
    prediction = {"example_id": "positive", "prediction": "{}"}
    with pytest.raises(ValueError, match="Duplicate"):
        score_predictions(examples(), [prediction, prediction], "test")
    with pytest.raises(ValueError, match="out-of-split"):
        score_predictions(examples(), [{"example_id": "other", "prediction": "{}"}], "test")


"""
=== 5. Missing response fields and duplicate JSON keys ===
A known ID with no response field is invalid output, not an exception that aborts scoring.
Duplicate JSON keys must fail instead of letting a later correct value erase an error.
These regression cases protect the raw-output contract against silent score inflation.
"""
def test_missing_prediction_field_is_invalid_not_a_crash():
    summary, _ = score_predictions(examples(), [{"example_id": "positive"}], "test")
    assert summary["invalid_output_count"] == 2
    assert summary["exact_answer_set_rate"] == 0


def test_duplicate_json_keys_are_not_repaired():
    with pytest.raises(ValueError, match="Duplicate JSON key"):
        parse_prediction('{"category":"wrong","category":"Law","spans":[]}', "Law")