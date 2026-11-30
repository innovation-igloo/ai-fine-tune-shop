"""
One single-GPU job: train a QLoRA adapter OR generate raw predictions.

Table of contents
1. CLI and staged inputs
2. Chat tokens and answer-only training
3. 4-bit base model, training loop
4. Raw prediction rows and explicit staged outputs

=== 1. CLI and staged inputs ===
Imports are inert. The notebook stages prepared rows and submits this directory;
only main creates a Snowpark session and loads the staged model on CUDA.
QLoRA: the base model is loaded in 4 bits (NF4) so a 4B model fits one 24 GB GPU,
and only the small LoRA add-on is trained.
"""
import argparse
import json
import logging
import math
import os
from pathlib import Path, PurePosixPath
import random
import re
import sys
import tempfile
import time

LOGGER = logging.getLogger("run")  # notebook_display shows "run" progress lines in place
MODELS = {  # Hugging Face name and pinned revision; custom-training/stage_model.py puts each on the stage
    "qwen3-0.6b": ("Qwen/Qwen3-0.6B", "c1899de289a04d12100db370d81485cdf75e47ca"),
    "qwen3-1.7b": ("Qwen/Qwen3-1.7B", "70d244cc86ccca08cf5af4e1e306ecf908b1ad5e"),
    "qwen3-8b": ("Qwen/Qwen3-8B", "b968826d9c46dd6066d109eabc6255188de91218"),
    "qwen3-4b-instruct-2507": ("Qwen/Qwen3-4B-Instruct-2507", "cdbee75f17c01a7cc42f958dc650907174af0554"),
}
TARGET_MODULES = ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]
WARMUP = 0.06  # share of steps spent ramping the learning rate up, then linear decay to zero


def stage_path(value):
    identifier = r"[A-Za-z_][A-Za-z0-9_]*"
    if (not re.fullmatch(rf"@{identifier}\.{identifier}\.{identifier}(?:/[A-Za-z0-9_-][A-Za-z0-9_.-]*)+", value)
            or ".." in value.split("/")):
        raise ValueError("Use @DATABASE.SCHEMA.STAGE/safe/prefix with unquoted identifiers")
    return value


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description="Staged-only CUDA QLoRA training or prompt-only prediction")
    parser.add_argument("--operation", required=True, choices=("train", "predict"))
    parser.add_argument("--model", required=True, choices=tuple(MODELS))
    parser.add_argument("--split", required=True, choices=("train", "validation", "test"))
    for name in ("examples-stage", "model-stage", "output-stage"):
        parser.add_argument("--" + name, required=True, type=stage_path)
    parser.add_argument("--adapter-stage", type=stage_path, help="predict only; omit for the untrained model")
    parser.add_argument("--passes", type=int, default=2)
    parser.add_argument("--learning-rate", type=float, default=2e-4)
    parser.add_argument("--batch-size", type=int, default=8, help="records per optimizer step")
    parser.add_argument("--lora-rank", type=int, default=16)
    parser.add_argument("--lora-alpha", type=int, default=32)
    parser.add_argument("--max-seq-length", type=int, default=8192)
    parser.add_argument("--max-new-tokens", type=int, default=512)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args(argv)
    if (args.operation == "train" and (args.split != "train" or args.adapter_stage)
            or args.operation == "predict" and args.split == "train"):
        parser.error("train requires split=train and no adapter; predict requires validation or test")
    if not (1 <= args.passes <= 20 and 0 < args.learning_rate < 1 and 1 <= args.batch_size <= 64
            and 1 <= args.lora_rank <= 256 and args.lora_alpha >= 1 and 16 <= args.max_seq_length <= 32768
            and 1 <= args.max_new_tokens < args.max_seq_length):
        parser.error("Require passes 1..20, 0 < lr < 1, batch 1..64, rank 1..256, sequence 16..32768, "
                     "and 0 < new tokens < sequence")
    return args


def fetch_tree(session, source, directory):
    """LIST then GET each file into its relative parent; GET alone flattens paths."""
    directory = Path(directory)
    prefix = source.split("/", 1)[1]
    downloaded = 0
    for row in session.sql("LIST " + stage_path(source)).collect():
        staged_name = row["name"].split("/", 1)[1]
        if not staged_name.startswith(prefix + "/"):
            continue
        relative = PurePosixPath(staged_name[len(prefix) + 1:])
        location = stage_path(source + "/" + str(relative))
        parent = directory.joinpath(*relative.parts).parent
        parent.mkdir(parents=True, exist_ok=True)
        results = session.file.get(location, str(parent))
        if len(results) != 1 or results[0].status != "DOWNLOADED":
            raise RuntimeError("Staged file download failed")
        downloaded += 1
    if not downloaded:
        raise ValueError("Staged model/adapter prefix is empty")
    return directory


def read_examples(path, operation, split):
    expected = {"example_id", "split", "prompt"} | ({"completion"} if operation == "train" else set())
    if (operation == "train" and split != "train") or (operation == "predict" and split not in {"validation", "test"}):
        raise ValueError("Wrong operation/split")
    rows = [json.loads(line) for line in Path(path).read_text(encoding="utf-8").splitlines() if line.strip()]
    if not rows or any(set(row) != expected or row["split"] != split for row in rows):
        raise ValueError("Require one split and only ID/split/prompt (plus completion for train)")
    if any(not isinstance(value, str) or not value.strip() for row in rows for value in row.values()):
        raise ValueError("Example fields must be nonempty strings")
    if len({row["example_id"] for row in rows}) != len(rows):
        raise ValueError("Duplicate example IDs")
    return rows


"""
=== 2. Chat tokens and answer-only training ===
No truncation or skipped training examples. Verify the assistant chat prefix and
learn only the answer through its end token. enable_thinking=False gives Qwen3's
non-thinking prefix; the Instruct-2507 template has no thinking mode and ignores it.
"""
def prompt_tokens(tokenizer, prompt):
    return tokenizer.apply_chat_template(
        [{"role": "user", "content": prompt}], tokenize=True, truncation=False,
        add_generation_prompt=True, enable_thinking=False)


def training_tokens(tokenizer, row, limit):
    prefix = prompt_tokens(tokenizer, row["prompt"])
    full = tokenizer.apply_chat_template(
        [{"role": "user", "content": row["prompt"]}, {"role": "assistant", "content": row["completion"]}],
        tokenize=True, truncation=False, add_generation_prompt=False, enable_thinking=False)
    if not prefix or full[:len(prefix)] != prefix:
        raise ValueError("Assistant chat tokens do not extend the generation prefix")
    endings = [index for index in range(len(prefix), len(full)) if full[index] == tokenizer.eos_token_id]
    if len(endings) != 1 or endings[0] <= len(prefix):
        raise ValueError("Require a nonempty target and exactly one assistant EOS")
    full = full[:endings[0] + 1]
    if len(full) > limit:
        raise ValueError("Training example exceeds sequence limit; no truncation")
    return {"input_ids": full, "answer_start": len(prefix)}


def answer_logits_to_keep(sequence):
    """Score only the positions that predict answer tokens: logit i predicts token i + 1,
    so keep the last (answer length + 1) positions and drop the final one. This skips a
    vocabulary-wide score table for every prompt token, the biggest memory cost at 8K."""
    return len(sequence["input_ids"]) - sequence["answer_start"] + 1


"""
=== 3. 4-bit base model, training loop ===
NF4 weights with BF16 compute. AdamW on the LoRA weights only, warmup then linear
decay, gradient clipping 1.0, one record per forward pass, BATCH_SIZE records per step.
"""
def load_base(base):
    import torch
    from transformers import AutoModelForCausalLM, BitsAndBytesConfig
    quantization = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_use_double_quant=True,
                                      bnb_4bit_compute_dtype=torch.bfloat16)
    return AutoModelForCausalLM.from_pretrained(str(base), local_files_only=True, trust_remote_code=False,
        use_safetensors=True, quantization_config=quantization, dtype=torch.bfloat16,
        device_map={"": 0}, attn_implementation="sdpa")


def train(base, tokenizer, rows, args, output):
    import torch
    from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
    from transformers import get_linear_schedule_with_warmup
    sequences = [training_tokens(tokenizer, row, args.max_seq_length) for row in rows]
    model = prepare_model_for_kbit_training(load_base(base), use_gradient_checkpointing=True,
                                            gradient_checkpointing_kwargs={"use_reentrant": False})
    model.config.use_cache = False
    model = get_peft_model(model, LoraConfig(r=args.lora_rank, lora_alpha=args.lora_alpha, lora_dropout=0.0,
                                             bias="none", task_type="CAUSAL_LM", target_modules=TARGET_MODULES))
    parameters = [parameter for parameter in model.parameters() if parameter.requires_grad]
    steps = args.passes * math.ceil(len(sequences) / args.batch_size)
    optimizer = torch.optim.AdamW(parameters, lr=args.learning_rate, weight_decay=0.0)
    scheduler = get_linear_schedule_with_warmup(optimizer, round(WARMUP * steps), steps)
    model.train()
    losses = []
    for passed in range(args.passes):
        order = sequences[:]
        random.Random(args.seed + passed).shuffle(order)
        for begin in range(0, len(order), args.batch_size):
            batch = order[begin:begin + args.batch_size]
            optimizer.zero_grad(set_to_none=True)
            step_loss = 0.0
            for sequence in batch:
                input_ids = torch.tensor([sequence["input_ids"]], device="cuda:0")
                logits = model(input_ids=input_ids, logits_to_keep=answer_logits_to_keep(sequence)).logits[0, :-1]
                loss = torch.nn.functional.cross_entropy(logits.float(), input_ids[0, sequence["answer_start"]:]) / len(batch)
                if not torch.isfinite(loss):
                    raise RuntimeError("Nonfinite training loss")
                loss.backward()
                step_loss += float(loss.detach())
            torch.nn.utils.clip_grad_norm_(parameters, 1.0)
            optimizer.step()
            scheduler.step()
            losses.append(step_loss)
            LOGGER.info("Completed training step %d/%d loss=%.4f", len(losses), steps, step_loss)
    model.peft_config["default"].base_model_name_or_path = MODELS[args.model][0]
    model.save_pretrained(output / "adapter", safe_serialization=True)
    longest = max(len(sequence["input_ids"]) for sequence in sequences)
    return ([output / "adapter/adapter_config.json", output / "adapter/adapter_model.safetensors"],
            {"steps": steps, "losses": losses, "longest_record_tokens": longest})


"""
=== 4. Raw prediction rows and explicit staged outputs ===
Same 4-bit base as training, plus the adapter when given. Greedy decoding. Keep all
IDs and null failures; decode without repair, removing only the terminal EOS.
Upload only this run's named output files, not inputs.
"""
def predict(base, tokenizer, rows, args, output, adapter=None):
    import torch
    model = load_base(base)
    if adapter:
        from peft import PeftModel
        model = PeftModel.from_pretrained(model, str(adapter), is_trainable=False, local_files_only=True)
    model.eval()
    failures = []
    with (output / "predictions.jsonl").open("w", encoding="utf-8") as stream:
        for number, row in enumerate(rows, 1):
            prediction = None
            try:
                tokens = prompt_tokens(tokenizer, row["prompt"])
                if not tokens or len(tokens) + args.max_new_tokens > args.max_seq_length:
                    raise ValueError("Prompt plus generation reserve exceeds sequence limit")
                input_ids = torch.tensor([tokens], device="cuda:0")
                with torch.inference_mode():
                    generated = model.generate(input_ids=input_ids, attention_mask=torch.ones_like(input_ids),
                        max_new_tokens=args.max_new_tokens, do_sample=False, num_beams=1,
                        eos_token_id=tokenizer.eos_token_id, pad_token_id=tokenizer.pad_token_id)[0, len(tokens):].tolist()
                if generated and generated[-1] == tokenizer.eos_token_id:
                    generated = generated[:-1]
                prediction = tokenizer.decode(generated, skip_special_tokens=False, clean_up_tokenization_spaces=False)
            except (ValueError, RuntimeError) as error:
                failures.append({"example_id": row["example_id"], "error_type": type(error).__name__})
                LOGGER.warning("Prediction failed for %s: %s", row["example_id"], type(error).__name__)
            stream.write(json.dumps({"example_id": row["example_id"], "prediction": prediction}, ensure_ascii=False) + "\n")
            LOGGER.info("Answered question %d/%d", number, len(rows))
    (output / "failures.jsonl").write_text("".join(json.dumps(row) + "\n" for row in failures), encoding="utf-8")
    return [output / "predictions.jsonl", output / "failures.jsonl"], {"failure_count": len(failures)}


def main(argv=None):
    args = parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1")
    import torch
    # The ML Jobs GPU image ships a flash_attn built for a different torch; importing it
    # crashes. If it won't load, hide it so transformers uses PyTorch's own attention.
    try:
        import flash_attn  # noqa: F401
    except ImportError:
        sys.modules["flash_attn"] = None
    import bitsandbytes
    import peft
    import transformers
    from snowflake.snowpark import Session
    from transformers import AutoTokenizer
    if not torch.cuda.is_available() or not torch.cuda.is_bf16_supported():
        raise RuntimeError("A BF16-capable CUDA GPU is required; no CPU fallback")
    torch.manual_seed(args.seed)
    started = time.time()
    session = Session.builder.getOrCreate()
    with tempfile.TemporaryDirectory(prefix="custom-training-") as scratch:
        scratch = Path(scratch)
        data = scratch / "data"
        data.mkdir()
        results = session.file.get(args.examples_stage, str(data))
        if len(results) != 1 or results[0].status != "DOWNLOADED":
            raise RuntimeError("Require one explicitly staged JSONL file")
        rows = read_examples(data / args.examples_stage.rsplit("/", 1)[1], args.operation, args.split)
        base = fetch_tree(session, args.model_stage, scratch / "base")
        tokenizer = AutoTokenizer.from_pretrained(str(base), local_files_only=True, trust_remote_code=False)
        if tokenizer.eos_token_id is None or tokenizer.pad_token_id is None:
            raise ValueError("Staged tokenizer must provide EOS and padding tokens")
        output = scratch / "output"
        output.mkdir()
        if args.operation == "train":
            files, metrics = train(base, tokenizer, rows, args, output)
        else:
            adapter = fetch_tree(session, args.adapter_stage, scratch / "adapter") if args.adapter_stage else None
            files, metrics = predict(base, tokenizer, rows, args, output, adapter)
        report = {**vars(args), "model_name": MODELS[args.model][0], "revision": MODELS[args.model][1],
                  "row_count": len(rows), **metrics, "gpu": torch.cuda.get_device_name(0),
                  "peak_gpu_memory_gb": round(torch.cuda.max_memory_allocated() / 1e9, 2),
                  "torch": torch.__version__, "transformers": transformers.__version__, "peft": peft.__version__,
                  "bitsandbytes": bitsandbytes.__version__, "minutes": round((time.time() - started) / 60, 2)}
        (output / "run.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        files.append(output / "run.json")
        locations = []
        for path in files:
            relative = path.relative_to(output)
            destination = args.output_stage + ("/" + relative.parent.as_posix() if relative.parent != Path(".") else "")
            uploaded = session.file.put(str(path), destination, auto_compress=False, overwrite=False)
            if len(uploaded) != 1 or uploaded[0].status != "UPLOADED":
                raise RuntimeError("Output upload failed/skipped; use a new output prefix")
            locations.append(destination + "/" + path.name)
        return {"operation": args.operation, "stage_path": args.output_stage, "files": locations,
                **({"adapter_stage": args.output_stage + "/adapter"} if args.operation == "train" else {})}


if __name__ == "__main__":
    __return__ = main()
