"""
Offline preparation and integrity tests.

Table of contents
1. Imports and synthetic source fixtures
2. Reproducible preparation and whole-contract length limits
3. Duplicate documents and split-leakage guards
4. Invalid annotations and recipe configuration
5. Prepared-bundle tampering and missing-category detection
6. Fingerprint sensitivity and order independence

=== 1. Imports and synthetic source fixtures ===
Build small, original test contracts with two positive categories and one negative.
The fixture includes explicit original test titles and source-style answer offsets.
These inputs exercise preparation offline; they are not downloaded CUAD evidence
or proof that a trained model solves the business task.
"""
import argparse
import copy
import json
from pathlib import Path

import pytest

from load_data import (
    CATEGORIES, build_records, canonical, content_fingerprint,
    prepare, summarize, validate_answers, validate_bundle, write_jsonl,
)


def source_fixture():
    source = []
    for index in range(12):
        context = f"Contract {index}. New York law applies. No transfer without consent."
        questions = []
        for category in CATEGORIES:
            text = "New York law applies." if category == "Governing Law" else "No transfer without consent."
            answers = [] if category == "Termination For Convenience" else [{"text": text, "answer_start": context.index(text)}]
            questions.append({
                "id": f"contract-{index}__{category}",
                "question": f'Highlight the parts (if any) of this contract related to "{category}" that should be reviewed by a lawyer.',
                "answers": answers, "is_impossible": not answers,
            })
        source.append({"title": f"contract-{index}", "paragraphs": [{"context": context, "qas": questions}]})
    return source, {"contract-10", "contract-11"}


def records():
    source, test = source_fixture()
    return build_records(source, test, limit_per_split=0)


"""
=== 2. Reproducible preparation and whole-contract length limits ===
Reversing input document order must leave deterministic split/record construction intact.
Check that test titles remain test, category coverage is complete, and negatives survive.
An overlength contract must be excluded as a whole rather than silently truncated.
"""
def test_determinism_and_original_test_split():
    source, test = source_fixture()
    first = build_records(source, test, limit_per_split=0)
    assert first == build_records(list(reversed(source)), test, limit_per_split=0)
    documents, examples, _ = first
    assert {doc["title"] for doc in documents if doc["split"] == "test"} == test
    assert len(examples) == len(documents) * 3
    assert {doc["split"] for doc in documents} == {"train", "validation", "test"}
    assert any(not example["answers"] for example in examples)
    assert all(json.loads(example["completion"])["category"] == example["category"] for example in examples)


def test_length_cap_does_not_truncate_or_move_answers():
    source, test = source_fixture()
    source[0]["paragraphs"][0]["context"] += "x" * 1000
    documents, _, report = build_records(source, test, max_context_chars=100, limit_per_split=0)
    assert "contract-0" not in {doc["title"] for doc in documents}
    assert sum(report["excluded_by_length"].values()) == 1


"""
=== 3. Duplicate documents and split-leakage guards ===
Reject repeated document titles and exact text shared across the original test boundary.
When two differently named training contracts share text, they must receive one split.
These tests cover exact duplicates only; near-duplicate contract templates need review.
"""
def test_duplicate_source_titles_rejected():
    source, test = source_fixture()
    source.append(source[0])
    with pytest.raises(ValueError, match="Duplicate"):
        build_records(source, test)


def test_cross_original_test_duplicate_rejected():
    source, test = source_fixture()
    source[0]["paragraphs"][0]["context"] = source[-1]["paragraphs"][0]["context"]
    with pytest.raises(ValueError, match="duplicate contract"):
        build_records(source, test)


def test_duplicate_training_context_stays_in_one_split():
    source, test = source_fixture()
    source[1]["paragraphs"] = copy.deepcopy(source[0]["paragraphs"])
    for question in source[1]["paragraphs"][0]["qas"]:
        question["id"] = question["id"].replace("contract-0", "contract-1")
    documents, _, _ = build_records(source, test, limit_per_split=0)
    selected = [doc for doc in documents if doc["title"] in {"contract-0", "contract-1"}]
    assert len({doc["split"] for doc in selected}) == 1


"""
=== 4. Invalid annotations and recipe configuration ===
Wrong source text, negative offsets, and empty positive spans must fail validation.
Unknown category names and invalid split fractions must fail before creating records.
Parameterized fixtures verify several annotation errors without touching external data.
"""
@pytest.mark.parametrize("answers", [[{"text": "wrong", "answer_start": 0}], [{"text": "a", "answer_start": -1}], [{"text": "", "answer_start": 0}]])
def test_invalid_answer_offsets_fail(answers):
    with pytest.raises(ValueError):
        validate_answers("abc", answers)


def test_unknown_category_and_invalid_config():
    source, test = source_fixture()
    with pytest.raises(ValueError, match="Unknown categories"):
        build_records(source, test, categories=("Unknown",))
    with pytest.raises(ValueError, match="Invalid"):
        build_records(source, test, validation_fraction=1)


"""
=== 5. Prepared-bundle tampering and missing-category detection ===
Replace download/source reading with local fixtures and write into pytest temp directories.
A changed target must break the fingerprint; recomputing a fingerprint and counts must
still not hide a missing category, because semantic coverage is checked separately.
"""
def test_bundle_validation_detects_edit(tmp_path, monkeypatch):
    source, test = source_fixture()
    monkeypatch.setattr("load_data.download", lambda path: path)
    monkeypatch.setattr("load_data.read_source", lambda path: (source, test))
    args = argparse.Namespace(archive=Path("unused"), output_dir=tmp_path,
                              categories=list(CATEGORIES), seed=42, validation_fraction=0.2,
                              max_context_chars=12000, limit_per_split=0)
    prepare(args)
    _, examples, _ = validate_bundle(tmp_path)
    examples[0]["completion"] = canonical({"category": "Governing Law", "spans": ["invented"]})
    write_jsonl(tmp_path / "examples.jsonl", examples)
    with pytest.raises(ValueError, match="fingerprint"):
        validate_bundle(tmp_path)


def test_bundle_rejects_missing_category_even_with_updated_fingerprint(tmp_path, monkeypatch):
    source, test = source_fixture()
    monkeypatch.setattr("load_data.download", lambda path: path)
    monkeypatch.setattr("load_data.read_source", lambda path: (source, test))
    args = argparse.Namespace(archive=Path("unused"), output_dir=tmp_path,
                              categories=list(CATEGORIES), seed=42, validation_fraction=0.2,
                              max_context_chars=12000, limit_per_split=0)
    prepare(args)
    documents, examples, manifest = validate_bundle(tmp_path)
    examples.pop()
    fingerprint = content_fingerprint(documents, examples, manifest["recipe"])
    for record in documents + examples:
        record["dataset_fingerprint"] = fingerprint
    manifest["dataset_fingerprint"] = fingerprint
    manifest["counts"] = summarize(documents, examples)
    write_jsonl(tmp_path / "documents.jsonl", documents)
    write_jsonl(tmp_path / "examples.jsonl", examples)
    (tmp_path / "manifest.json").write_text(json.dumps(manifest))
    with pytest.raises(ValueError, match="per declared category"):
        validate_bundle(tmp_path)


"""
=== 6. Fingerprint sensitivity and order independence ===
The fingerprint must bind recipe settings so a different seed identifies new content.
Reordering already prepared rows must not change the same dataset's identity.
This protects the common contract consumed by both independent training backends.
"""
def test_fingerprint_changes_with_recipe_and_not_row_order():
    documents, examples, _ = records()
    fingerprint = content_fingerprint(documents, examples, {"seed": 42})
    assert fingerprint == content_fingerprint(documents[::-1], examples[::-1], {"seed": 42})
    assert fingerprint != content_fingerprint(documents, examples, {"seed": 43})