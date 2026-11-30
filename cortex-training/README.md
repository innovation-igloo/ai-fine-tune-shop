# Cortex Training: managed fine-tuning

Cortex Training is Snowflake's managed service for training LLM weights. You send
training records and a few settings; Snowflake runs the GPUs, the training loop and
the checkpoints. You never manage a compute pool. `run.py` holds two direct
functions, `train` and `predict`, that call the `cortex_training` SDK. Importing it
does nothing. `notebooks/01_train_evaluate.ipynb` runs a trial in five steps: local
checks, answers before training, train, answers after training, exact scoring (the
AI judge stays off until switched on).

## Set up once (from the project folder)

1. `uv sync --frozen --project cortex-training --python 3.11 --extra runtime --extra notebook`
   creates `cortex-training/.venv`. In the notebook pick that interpreter.
2. `snow sql --connection <your-connection> -f cortex-training/sql/00_setup.sql` creates
   the `FINE_TUNE_SHOP.CORTEX_TRAINING` schema. Each training job creates its own ML
   Experiment there. The role needs `USE CORTEX TRAINING` on the account and
   `CREATE EXPERIMENT` on the schema.
3. Set `SNOWFLAKE_CONNECTION_NAME` to your Snowflake CLI connection (otherwise
   `default` is used). The SDK and the judge reuse it; no credentials are copied.
4. Download the tokenizer files (no weights) for the model you will train, for the
   notebook's local length checks, for example:
   ```bash
   cortex-training/.venv/bin/hf download Qwen/Qwen3-0.6B --revision c1899de289a04d12100db370d81485cdf75e47ca \
     tokenizer.json tokenizer_config.json vocab.json merges.txt LICENSE --local-dir cortex-training/tokenizers/qwen3-0.6b
   ```
   Revisions for every model are in `MODELS` in `run.py`.

## Models

| Key | Hugging Face reference | Learning rate default |
| --- | --- | --- |
| `qwen3-0.6b` | `Qwen/Qwen3-0.6B` @ `c1899de2` | 2e-5 |
| `qwen3-1.7b` | `Qwen/Qwen3-1.7B` @ `70d244cc` | 2e-5 |
| `qwen3-8b` | `Qwen/Qwen3-8B` @ `b968826d` | 1e-4 |

All use the same LoRA add-on: rank 32, alpha 32, on every attention and MLP projection.
The managed service picks catalog models by name; the revisions pin the tokenizer.
Compute is only a GPU type (`H200`, `B200` or `B300`) and a count (1 to 8).

## How training works

- Training learns only the answer tokens through the end token; the prompt and the
  non-thinking prefix are masked. Labels are sent unshifted (the service shifts them).
- One forward/backward, then an optimizer step with the learning rate, per batch;
  then a weights-only checkpoint named `training`, which stays in Snowflake.
- Answering loads the base model or the `training` checkpoint plus the same LoRA,
  with greedy decoding up to 512 tokens. Raw text is saved exactly as returned.
- Long inputs fail instead of being cut short. Every job is cancelled when its call
  finishes, even on error.
- Use a new output folder for each call: `train` returns its `run.json`, `predict`
  returns its `predictions.jsonl`.

## Notebook

One **Trial settings** cell holds everything that changes between trials: trial
(`TRIAL`, `MODEL`), training (`TRAIN_DATA`, `TRAIN_SELECTION`, `PASSES`,
`LEARNING_RATE`, `BATCH_SIZE`), compute (`HARDWARE`, `TRAIN_GPUS`, `ANSWER_GPUS`),
scoring (`EVAL_DATA`, `SPLIT`), safety switches and project settings. Step 1 rejects
bad settings before any GPU starts. Display helpers live in `helpers/notebook_display.py`.

Choose settings on validation. Use the test split once, at the end, with the chosen
settings fixed.

## Tests

```bash
make -C cortex-training test PYTHON=cortex-training/.venv/bin/python
```

Offline only, with a fake SDK and tokenizer; no account or GPU calls.

## Sources

[Cortex Training SDK](https://github.com/snowflakedb/cortex-training/blob/4908ce6b7cd23fe9a9010336ed807ffb8f313d1b/docs/reference/rest-api.md)
and the [model catalog](https://docs.snowflake.com/en/user-guide/snowflake-cortex/cortex-training/models).
