"""
Direct Cortex Training teaching example; importing performs no I/O.

Table of contents
1. Model choices and local-only runtime loading.
2. Non-thinking Qwen prompts, completion-only next-token batches, save results.
3. Train and predict: explicit SDK calls, small saved outputs, finally cancel.
"""
import json
import logging
from pathlib import Path

LOGGER = logging.getLogger(__name__)
HARDWARE = ("H200", "B200", "B300")  # GPU types the managed service accepts
LORA = {"peft_type": "Lora", "r": 32, "lora_alpha": 32, "lora_dropout": 0.0,
        "bias": "none", "target_modules": ["q_proj", "k_proj", "v_proj", "o_proj",
                                         "gate_proj", "up_proj", "down_proj"]}
MODELS = {
    "qwen3-0.6b": {"model_name": "Qwen/Qwen3-0.6B", "learning_rate": 2e-5,
                   "revision": "c1899de289a04d12100db370d81485cdf75e47ca", "peft_config": LORA},
    "qwen3-1.7b": {"model_name": "Qwen/Qwen3-1.7B", "learning_rate": 2e-5,
                   "revision": "70d244cc86ccca08cf5af4e1e306ecf908b1ad5e", "peft_config": LORA},
    "qwen3-8b": {"model_name": "Qwen/Qwen3-8B", "learning_rate": 1e-4,
                 "revision": "b968826d9c46dd6066d109eabc6255188de91218", "peft_config": LORA},
}


"""1. The notebook supplies its client; tokenizer files must already exist locally."""
def _runtime(tokenizer_dir):
    path = Path(tokenizer_dir).expanduser().resolve()
    if not path.is_dir():
        raise ValueError("Supply an existing local tokenizer directory")
    from transformers import AutoTokenizer
    import cortex_training
    tokenizer = AutoTokenizer.from_pretrained(str(path), local_files_only=True, trust_remote_code=False)
    return cortex_training, tokenizer


"""2. Mask the rendered prompt, supervise the untouched completion and genuine EOS."""
def _prompt(tokenizer, prompt):
    text = tokenizer.apply_chat_template([{"role": "user", "content": prompt}], tokenize=False,
                                        add_generation_prompt=True, enable_thinking=False)
    if not text.endswith("<|im_start|>assistant\n<think>\n\n</think>\n\n"):
        raise ValueError("Expected the Qwen non-thinking assistant prefix")
    return text, tokenizer.encode(text, add_special_tokens=False)


def _sequence(tokenizer, row, max_seq_len):
    if row.get("split", "train") != "train":
        raise ValueError("Pass only train records to train")
    if not isinstance(row["completion"], str) or not row["completion"]:
        raise ValueError("A nonempty completion is required")
    if any(type(token) is not int or token < 0 for token in
           (tokenizer.eos_token_id, tokenizer.pad_token_id)):
        raise ValueError("Tokenizer must declare EOS and padding")
    prefix, prompt_ids = _prompt(tokenizer, row["prompt"])
    full = tokenizer.apply_chat_template(
        [{"role": "user", "content": row["prompt"]}, {"role": "assistant", "content": row["completion"]}],
        tokenize=False, add_generation_prompt=False, enable_thinking=False)
    if full != prefix + row["completion"] + tokenizer.eos_token + "\n":
        raise ValueError("Chat template alters the completion boundary")
    tokens = tokenizer.encode(full[:-1], add_special_tokens=False)
    if (tokens[:len(prompt_ids)] != prompt_ids or len(tokens) <= len(prompt_ids) + 1 or
            tokens[-1] != tokenizer.eos_token_id or
            tokenizer.encode(tokenizer.eos_token, add_special_tokens=False) != [tokenizer.eos_token_id]):
        raise ValueError("Chat token prefix or EOS boundary differs")
    if len(tokens) > max_seq_len:
        raise ValueError("Training sequence too long; no truncation")
    # forward_backward shifts labels itself, so label i is input token i (not i+1).
    # Pre-shifting here trains two tokens ahead; measured 27.18 vs 1.82 base-model loss.
    labels = [token if index >= len(prompt_ids) else -100 for index, token in enumerate(tokens)]
    return tokens, labels


def _batch(tokenizer, sequences):
    width = max(len(tokens) for tokens, _ in sequences)
    return {
        "input_ids": [tokens + [tokenizer.pad_token_id] * (width - len(tokens)) for tokens, _ in sequences],
        "labels": [labels + [-100] * (width - len(labels)) for _, labels in sequences],
        "attention_mask": [[1] * len(tokens) + [0] * (width - len(tokens)) for tokens, _ in sequences],
        "include_attention_mask": True, "position_ids": "arange",
    }


def _checkpoint(checkpoints, checkpoint_id="training"):
    # The requested name is stable; the async save response need not repeat it.
    if not isinstance(checkpoints, list):
        raise RuntimeError("Unsupported checkpoint listing")
    matches = [row for row in checkpoints if isinstance(row, dict) and
               row.get("checkpoint_id") == checkpoint_id]
    if len(matches) != 1 or matches[0].get("checkpoint_type") != "weights-only":
        raise RuntimeError("Requested weights-only checkpoint is not uniquely listed")
    return checkpoint_id


def _write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _cancel(client, job_id, primary_error):
    try:
        client.cancel_job(job_id)
    except Exception as error:
        LOGGER.error("Cancellation failed for job %s (%s)", job_id, type(error).__name__)
        if not primary_error:
            raise


"""3. Calls allocate remote GPUs; the notebook owns approval and its False execution switch."""
def train(records, *, client, model, tokenizer_dir, output_dir, n_gpus, hardware="H200",
          steps=2, batch_size=1, max_seq_len=8192, learning_rate=None, seed=42):
    """Run LoRA steps, save weights-only checkpoint, return the absolute run.json Path."""
    if hardware not in HARDWARE:
        raise ValueError(f"hardware must be one of {HARDWARE}")
    if (type(n_gpus) is not int or not 1 <= n_gpus <= 8 or
            type(batch_size) is not int or batch_size < 1 or batch_size % n_gpus):
        raise ValueError("n_gpus must be 1..8; positive batch_size must be divisible by n_gpus")
    if type(steps) is not int or steps < 1 or not records:
        raise ValueError("Positive steps and nonempty train records required")
    profile = MODELS[model]
    learning_rate = profile["learning_rate"] if learning_rate is None else learning_rate
    sdk, tokenizer = _runtime(tokenizer_dir)
    sequences = [_sequence(tokenizer, row, max_seq_len) for row in records]
    sub_job = sdk.SubJobConfig.training_job(
        model_name=profile["model_name"], optimizer={"name": "AdamW", "lr": learning_rate, "weight_decay": 0.0},
        max_seq_len=max_seq_len, train_batch_size=batch_size, n_gpus=n_gpus,
        gradient_clipping=1.0, dtype="bfloat16", seed=seed, model_post_init=[],
        extra_training={"peft_config": profile["peft_config"], "attn_implementation": "flash_attention_3",
                        "activation_checkpointing": True, "ds_config": {
                            "train_batch_size": batch_size, "train_micro_batch_size_per_gpu": batch_size // n_gpus,
                            "gradient_accumulation_steps": 1, "zero_optimization": {"stage": 2},
                            "bf16": {"enabled": True}}})
    directory = Path(output_dir).expanduser().resolve()
    directory.mkdir(parents=True, exist_ok=False)
    state = {"job_id": None, "checkpoint_id": None, "model_name": profile["model_name"],
             "revision": profile["revision"], "hardware": hardware, "n_gpus": n_gpus,
             "decoding": None, "complete": False}
    job_id, failed = None, False
    try:
        job_id = client.create_job(sub_jobs=[sub_job], hardware=hardware,
                                   idle_timeout_seconds=300, pending_timeout_seconds=300)
        state["job_id"] = job_id
        _write(directory / "run.json", state)
        client.wait_for_job(job_id)
        for step in range(steps):
            selected = [sequences[(step * batch_size + index) % len(sequences)] for index in range(batch_size)]
            payload = sdk.build_forward_backward_payload(_batch(tokenizer, selected))
            client.poll_request(job_id, client.forward_backward(job_id, data=payload))
            client.poll_request(job_id, client.step(job_id, learning_rate=learning_rate))
            LOGGER.info("Completed training step %d/%d", step + 1, steps)
        result = client.poll_request(job_id, client.save(job_id, checkpoint_id="training", checkpoint_type="weights-only"))
        _write(directory / "save_result.json", result)
        state.update(checkpoint_id=_checkpoint(client.list_checkpoints(job_id)), complete=True)
        _write(directory / "run.json", state)
    except Exception:
        failed = True
        raise
    finally:
        if job_id is not None:
            _cancel(client, job_id, failed)
    return directory / "run.json"


def predict(records, *, client, model, tokenizer_dir, output_dir, n_gpus=1, hardware="H200",
            source_run=None, max_seq_len=8192, max_tokens=512, temperature=0.0, top_p=1.0, seed=42):
    """Baseline if source_run is None; otherwise load training run.json. Return prediction Path."""
    if hardware not in HARDWARE:
        raise ValueError(f"hardware must be one of {HARDWARE}")
    if type(n_gpus) is not int or not 1 <= n_gpus <= 8 or not records:
        raise ValueError("n_gpus must be 1..8; nonempty prediction records required")
    profile = MODELS[model]
    source = None
    if source_run is not None:
        saved = json.loads(Path(source_run).read_text(encoding="utf-8"))
        if saved["model_name"] != profile["model_name"] or not saved["checkpoint_id"] or not saved["job_id"]:
            raise ValueError("Source run needs this model's saved checkpoint and job ID")
        source = {"source_job_id": saved["job_id"], "checkpoint_id": saved["checkpoint_id"]}
    sdk, tokenizer = _runtime(tokenizer_dir)
    prompts = [_prompt(tokenizer, row["prompt"])[1] for row in records]
    if max_tokens < 1 or any(len(tokens) + max_tokens > max_seq_len for tokens in prompts):
        raise ValueError("Prompt plus generation exceeds sequence length; no truncation")
    decoding = {"max_tokens": max_tokens, "temperature": temperature, "top_p": top_p, "seed": seed, "n": 1}
    extra = {"vllm_config": {"tensor_parallel_size": n_gpus, "gpu_memory_utilization": 0.8}}
    if source is not None:
        extra["peft_config"] = profile["peft_config"]
    sub_job = sdk.SubJobConfig.sampling_job(model_name=profile["model_name"], max_seq_len=max_seq_len,
        n_gpus=n_gpus, dtype="bfloat16", seed=seed, source_checkpoint_info=source, extra_sampling=extra)
    directory = Path(output_dir).expanduser().resolve()
    directory.mkdir(parents=True, exist_ok=False)
    state = {"job_id": None, "checkpoint_id": source["checkpoint_id"] if source else None,
             "model_name": profile["model_name"], "revision": profile["revision"],
             "hardware": hardware, "n_gpus": n_gpus,
             "decoding": decoding, "source_checkpoint_info": source, "complete": False}
    job_id, failed = None, False
    try:
        job_id = client.create_job(sub_jobs=[sub_job], hardware=hardware,
                                   idle_timeout_seconds=300, pending_timeout_seconds=300)
        state["job_id"] = job_id
        _write(directory / "run.json", state)
        client.wait_for_job(job_id)
        with (directory / "predictions.jsonl").open("x", encoding="utf-8") as output:
            for index, (row, tokens) in enumerate(zip(records, prompts), 1):
                result = client.poll_request(job_id, client.generate(job_id, prompts=[tokens], sampling_params=decoding))
                values = result.get("results") if isinstance(result, dict) else None
                if (not isinstance(values, list) or len(values) != 1 or not isinstance(values[0], dict) or
                        not isinstance(values[0].get("text"), str)):
                    raise RuntimeError("Unsupported generate result; expected results[0].text")
                output.write(json.dumps({"example_id": row["example_id"], "prediction": values[0]["text"]},
                                        ensure_ascii=False) + "\n")
                output.flush()
                LOGGER.info("Answered question %d/%d", index, len(records))
        state["complete"] = True
        _write(directory / "run.json", state)
    except Exception:
        failed = True
        raise
    finally:
        if job_id is not None:
            _cancel(client, job_id, failed)
    return directory / "predictions.jsonl"