"""
Offline checks for the training job.

Table of contents
1. Target masks, chat prefix, and intact sequence limits
2. Explicit split/CLI/stage inputs
3. Inert imports

=== 1. Target masks, chat prefix, and intact sequence limits ===
Tiny synthetic tokens test pure logic; no account, model or GPU calls.
"""
import ast
import json
import logging
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from jobs.train import answer_logits_to_keep, fetch_tree, parse_args, read_examples, stage_path, training_tokens

LOGGER = logging.getLogger(__name__)
ROOT = Path(__file__).resolve().parents[1]


class Tokenizer:
    eos_token_id = 9
    def apply_chat_template(self, messages, **kwargs):
        assert kwargs["enable_thinking"] is False and kwargs["truncation"] is False
        return [1, 2, 3] if len(messages) == 1 else [1, 2, 3, 4, 5, 9, 8]


def test_target_only_mask_and_eos():
    result = training_tokens(Tokenizer(), {"prompt": "p", "completion": "c"}, 6)
    assert result == {"input_ids": [1, 2, 3, 4, 5, 9], "answer_start": 3}
    with pytest.raises(ValueError, match="no truncation"):
        training_tokens(Tokenizer(), {"prompt": "p", "completion": "c"}, 5)


def test_answer_logits_line_up_with_answer_tokens():
    sequence = {"input_ids": [1, 2, 3, 4, 5, 9], "answer_start": 3}
    positions = list(range(len(sequence["input_ids"])))  # logit i predicts token i + 1
    kept = positions[-answer_logits_to_keep(sequence):][:-1]
    assert [sequence["input_ids"][i + 1] for i in kept] == sequence["input_ids"][sequence["answer_start"]:]


def test_real_instruct_tokenizer_learns_answer_through_end_token():
    from transformers import AutoTokenizer
    folder = ROOT / "tokenizers/qwen3-4b-instruct-2507"
    if not folder.is_dir():
        pytest.skip("run stage_model.py qwen3-4b-instruct-2507 first")
    tokenizer = AutoTokenizer.from_pretrained(str(folder))
    completion = '{"category":"Governing Law","spans":[]}'
    result = training_tokens(tokenizer, {"prompt": "Find the passage.", "completion": completion}, 8192)
    answer = result["input_ids"][result["answer_start"]:]
    assert tokenizer.decode(answer) == completion + "<|im_end|>"
    assert tokenizer.decode(result["input_ids"][:result["answer_start"]]).endswith("<|im_start|>assistant\n")


@pytest.mark.parametrize("tokens", [[7, 4, 9], [1, 2, 3, 9], [1, 2, 3, 4], [1, 2, 3, 4, 9, 9]])
def test_bad_prefix_or_empty_target_or_eos(tokens):
    tokenizer = Tokenizer()
    tokenizer.apply_chat_template = lambda messages, **kwargs: [1, 2, 3] if len(messages) == 1 else tokens
    with pytest.raises(ValueError):
        training_tokens(tokenizer, {"prompt": "p", "completion": "c"}, 20)


"""
=== 2. Explicit split/CLI/stage inputs ===
Train cannot consume held-out rows; predictions reject completion fields.
"""
def arguments(operation="train", split="train"):
    return ["--operation", operation, "--model", "qwen3-0.6b", "--split", split,
            "--examples-stage", "@DB.SCHEMA.DATA/train.jsonl", "--model-stage", "@DB.SCHEMA.MODELS/base",
            "--output-stage", "@DB.SCHEMA.OUTPUT/run1"]


@pytest.mark.parametrize("extra", [["--split", "test"], ["--adapter-stage", "@DB.SCHEMA.MODELS/adapter"],
                                   ["--passes", "0"], ["--max-new-tokens", "8192"], ["--lora-rank", "0"]])
def test_invalid_training_args(extra):
    with pytest.raises(SystemExit):
        parse_args(arguments() + extra)


def test_train_and_predict_args():
    assert parse_args(arguments()).passes == 2
    assert parse_args(arguments("predict", "validation") + ["--adapter-stage", "@DB.SCHEMA.OUT/run/adapter"]).adapter_stage
    with pytest.raises(SystemExit):
        parse_args(arguments("predict", "train"))


@pytest.mark.parametrize("value", ["@DB.SCHEMA.STAGE/x;DROP", "@DB.SCHEMA.STAGE/../x", "@DB.SCHEMA.STAGE/x'",
                                  "@STAGE/x", "https://example.com/data", "@DB.SCHEMA.STAGE/x/"])
def test_stage_whitelist(value):
    with pytest.raises(ValueError):
        stage_path(value)


def test_split_and_prompt_only_rows(tmp_path):
    path = tmp_path / "examples.jsonl"
    row = {"example_id": "id-1", "split": "train", "prompt": "p", "completion": "c"}
    path.write_text(json.dumps(row) + "\n")
    assert read_examples(path, "train", "train") == [row]
    row["split"] = "validation"
    path.write_text(json.dumps(row) + "\n")
    with pytest.raises(ValueError):
        read_examples(path, "train", "train")
    with pytest.raises(ValueError):
        read_examples(path, "predict", "validation")
    del row["completion"]
    path.write_text(json.dumps(row) + "\n")
    assert read_examples(path, "predict", "validation") == [row]
    path.write_text((json.dumps(row) + "\n") * 2)
    with pytest.raises(ValueError, match="Duplicate"):
        read_examples(path, "predict", "validation")


def test_staged_tree_keeps_nested_paths(tmp_path):
    session = Mock()
    session.sql.return_value.collect.return_value = [{"name": "models/base/nested/config.json"}, {"name": "models/base2/no.json"}]
    session.file.get.return_value = [SimpleNamespace(status="DOWNLOADED")]
    fetch_tree(session, "@DB.SCHEMA.MODELS/base", tmp_path)
    session.file.get.assert_called_once_with("@DB.SCHEMA.MODELS/base/nested/config.json", str(tmp_path / "nested"))


"""
=== 3. Inert imports ===
Only the standard library loads at import; torch, transformers and Snowpark load inside main.
"""
def test_no_heavy_imports_at_module_level():
    imports = [node for node in ast.parse((ROOT / "jobs/train.py").read_text()).body if isinstance(node, (ast.Import, ast.ImportFrom))]
    assert all(not isinstance(node, ast.ImportFrom) or node.module in {"pathlib"} for node in imports)