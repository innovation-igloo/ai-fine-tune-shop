"""
Offline checks only; no real SDK, tokenizer, credentials, or models.
Table of contents
1. Tiny tokenizer/client fakes and direct function tests.
2. Shifted masks, checkpoints, raw prediction, and exception cleanup.
"""
import json
import logging
import re
from types import SimpleNamespace

import pytest
import run

LOGGER = logging.getLogger(__name__)

"""1. Character tokens make prompt/target boundaries visible; EOS also pads."""
class Tokenizer:
    eos_token, eos_token_id, pad_token_id = "<|im_end|>", 999, 999

    def apply_chat_template(self, messages, *, tokenize, add_generation_prompt, enable_thinking):
        assert tokenize is False and enable_thinking is False
        prefix = messages[0]["content"] + "<|im_start|>assistant\n<think>\n\n</think>\n\n"
        return prefix if add_generation_prompt else prefix + messages[1]["content"].lstrip("\n") + self.eos_token + "\n"

    def encode(self, text, *, add_special_tokens):
        assert add_special_tokens is False
        return [token for part in re.split("(" + re.escape(self.eos_token) + ")", text)
                for token in ([999] if part == self.eos_token else list(map(ord, part)))]

class Client:
    def __init__(self):
        self.calls, self.fail_wait, self.fail_cancel = [], False, False

    def create_job(self, **kwargs):
        self.calls.append(("create", kwargs)); return "job_1"

    def wait_for_job(self, job_id):
        if self.fail_wait:
            raise TimeoutError("primary")

    def forward_backward(self, job_id, **kwargs):
        self.calls.append(("fb", kwargs)); return "fb"

    def step(self, job_id, **kwargs):
        self.calls.append(("step", kwargs)); return "step"

    def save(self, job_id, **kwargs):
        self.calls.append(("save", kwargs))
        return "save"

    def list_checkpoints(self, job_id):
        self.calls.append(("checkpoints", job_id))
        return [{"checkpoint_id": "training", "checkpoint_type": "weights-only"}]

    def generate(self, job_id, **kwargs):
        self.calls.append(("generate", kwargs)); return "generate"

    def poll_request(self, job_id, request_id):
        return {} if request_id == "save" else {"results": [{"text": " ```json\n[]\n``` "}]}

    def cancel_job(self, job_id):
        self.calls.append(("cancel", job_id))
        if self.fail_cancel:
            raise RuntimeError("cleanup")

@pytest.fixture
def setup(tmp_path, monkeypatch):
    factory = lambda **kwargs: kwargs
    sdk = SimpleNamespace(SubJobConfig=SimpleNamespace(training_job=factory, sampling_job=factory),
                          build_forward_backward_payload=lambda batch: batch)
    monkeypatch.setattr(run, "_runtime", lambda path: (sdk, Tokenizer()))
    row = {"example_id": "one", "prompt": "source", "completion": "gold", "split": "train"}
    return row, dict(client=Client(), model="qwen3-0.6b", tokenizer_dir="unused", output_dir=tmp_path / "run", n_gpus=1)

"""2. Exercise actual helper and call ordering, not remote service behavior."""
def test_masks_and_padding():
    tokenizer = Tokenizer()
    rows = [{"prompt": "source", "completion": answer} for answer in ("a", "long")]
    batch = run._batch(tokenizer, [run._sequence(tokenizer, row, 1000) for row in rows])
    prefix = len(run._prompt(tokenizer, "source")[1])
    assert batch["labels"][0][:prefix] == [-100] * prefix
    assert batch["labels"][0][prefix:prefix + 2] == [ord("a"), 999]
    assert batch["labels"][0][prefix + 2:] == [-100] * (len(batch["labels"][0]) - prefix - 2)
    assert batch["labels"][0][:prefix + 2] == [-100] * prefix + batch["input_ids"][0][prefix:prefix + 2]
    assert sum(batch["attention_mask"][0]) == prefix + 2

def test_train_and_tuned_prediction(setup):
    row, args = setup
    trained = run.train([row], **args)
    state = json.loads(trained.read_text())
    assert state["checkpoint_id"] == "training" and state["complete"]
    assert json.loads((trained.parent / "save_result.json").read_text()) == {}
    assert [name for name, _ in args["client"].calls] == ["create", "fb", "step", "fb", "step", "save", "checkpoints", "cancel"]
    assert next(value for name, value in args["client"].calls if name == "save") == {
        "checkpoint_id": "training", "checkpoint_type": "weights-only"}
    args["output_dir"] = trained.parent / "tuned"
    predicted = run.predict([row], source_run=trained, **args)
    assert json.loads(predicted.read_text())["prediction"] == " ```json\n[]\n``` "
    sampling = [value["sub_jobs"][0] for name, value in args["client"].calls if name == "create"][-1]
    assert sampling["source_checkpoint_info"] == {"source_job_id": "job_1", "checkpoint_id": "training"}
    assert sampling["extra_sampling"]["peft_config"] == run.LORA
    tokens = next(value["prompts"][0] for name, value in args["client"].calls if name == "generate")
    assert tokens == run._prompt(Tokenizer(), "source")[1]
    args["output_dir"] = trained.parent / "baseline"
    run.predict([row], **args)
    sampling = [value["sub_jobs"][0] for name, value in args["client"].calls if name == "create"][-1]
    assert sampling["source_checkpoint_info"] is None and "peft_config" not in sampling["extra_sampling"]
    assert {value["hardware"] for name, value in args["client"].calls if name == "create"} == {"H200"}
    assert state["hardware"] == "H200" and state["n_gpus"] == 1

def test_hardware_is_passed_and_checked(setup):
    row, args = setup
    trained = run.train([row], hardware="B200", **args)
    assert json.loads(trained.read_text())["hardware"] == "B200"
    assert args["client"].calls[0][1]["hardware"] == "B200"
    for call in (run.train, run.predict):
        with pytest.raises(ValueError, match="hardware"):
            call([row], hardware="A100", **{**args, "output_dir": args["output_dir"].parent / call.__name__})

@pytest.mark.parametrize("primary", [True, False])
def test_cleanup(setup, primary, caplog):
    row, args = setup
    args["client"].fail_wait, args["client"].fail_cancel = primary, True
    with pytest.raises(TimeoutError if primary else RuntimeError, match="primary" if primary else "cleanup"):
        run.train([row], **args)
    assert "Cancellation failed" in caplog.text

@pytest.mark.parametrize("result", [
    {}, [], [None], [{"checkpoint_id": "other", "checkpoint_type": "weights-only"}],
    [{"checkpoint_id": "training", "checkpoint_type": "resumable"}],
    [{"checkpoint_id": "training"}],
    [{"checkpoint_id": "training", "checkpoint_type": "weights-only"}] * 2,
])
def test_unknown_checkpoint(result):
    with pytest.raises(RuntimeError):
        run._checkpoint(result)

def test_missing_checkpoint_cancels_incomplete_training(setup, monkeypatch):
    row, args = setup
    monkeypatch.setattr(args["client"], "list_checkpoints", lambda job_id: [])
    with pytest.raises(RuntimeError, match="not uniquely listed"):
        run.train([row], **args)
    assert not json.loads((args["output_dir"] / "run.json").read_text())["complete"]
    assert args["client"].calls[-1] == ("cancel", "job_1")

@pytest.mark.parametrize("change", [{"split": "test"}, {"completion": "\ngold"}, {"prompt": "x" * 1001}])
def test_bad_sequence(change):
    with pytest.raises(ValueError):
        run._sequence(Tokenizer(), {"prompt": "source", "completion": "gold", **change}, 1000)