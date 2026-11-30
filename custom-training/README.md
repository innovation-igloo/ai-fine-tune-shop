# Custom Training: train on your own GPU pool

Custom Training runs our own training code on a Snowflake compute pool we own, submitted
with [Snowflake ML Jobs](https://docs.snowflake.com/en/developer-guide/snowflake-ml/ml-jobs/overview).
`jobs/train.py` does one operation per job on one CUDA GPU: train a QLoRA adapter (4-bit
base model, small trained add-on) or answer questions with greedy decoding. Importing it
does nothing. `notebooks/01_train_evaluate.ipynb` runs a trial in the same five steps as
the Cortex Training notebook: local checks, answers before training, train, answers after
training, exact scoring (the AI judge stays off until switched on).

## Set up once (from the project folder)

1. `snow sql --connection <your-connection> -f custom-training/sql/00_setup.sql` creates
   schema `FINE_TUNE_SHOP.CUSTOM_TRAINING`, stage `CUSTOM_TRAINING_STAGE`, pool
   `FINE_TUNE_SHOP_GPU` (GPU_NV_S, 1 x A10G, suspends after 5 idle minutes) and
   `FINE_TUNE_SHOP_PYPI_EAI` (PyPI only, for `jobs/requirements.txt`). The integration
   step needs ACCOUNTADMIN.
2. `make -C custom-training env` creates `custom-training/.venv`. In the notebook pick that
   interpreter (Select Another Kernel, Python Environments, `custom-training/.venv/bin/python`).
3. Set `SNOWFLAKE_CONNECTION_NAME` to your Snowflake CLI connection (otherwise `default` is used).
4. `custom-training/.venv/bin/python custom-training/stage_model.py <model>` once per model.
   It downloads the pinned revision in `MODELS` (`jobs/train.py`) and uploads it to
   `@CUSTOM_TRAINING_STAGE/models/<model>/<revision[:8]>`, so jobs never contact
   Hugging Face. Tokenizer files also go to `custom-training/tokenizers/<model>/` for step 1.

## What a job gets

`run_job.py` stages one JSONL file per job, submits `jobs/` with `submit_directory`
(which installs `jobs/requirements.txt` on top of the GPU image), shows progress,
cancels the job if the cell stops, and downloads the small result files.
- Train rows: exactly `example_id`, `split`, `prompt`, `completion`; split=`train`.
- Predict rows: exactly `example_id`, `split`, `prompt`; split=`validation` or `test`.
  The answer key is never staged for answering.
- `--model-stage`: the staged base model. `--adapter-stage` (predict only): the trained
  add-on; omit it for the before-training answers.

Training learns only the answer tokens through the end token; the prompt is masked.
No record is cut short: every record must fit `--max-seq-length` (8,192), and every
prompt plus 512 answer tokens too. Settings come from the notebook: passes, learning
rate, records per step, LoRA rank (alpha 32), 6% warmup then linear decay.

## Outputs

Each job writes to a fresh stage prefix under `<trial folder>/<step>/output`.
Train writes `adapter/adapter_config.json`, `adapter/adapter_model.safetensors`,
`run.json`. Predict writes `predictions.jsonl` (raw model text per ID, null on
failure), `failures.jsonl`, `run.json`. `run.json` records versions, GPU, peak GPU
memory and minutes. The full job log is saved as `job.log` next to them.

## GPU image notes

- Do not pin torch in `jobs/requirements.txt`: it would replace the image's CUDA build.
- The image's `flash_attn` fails to import; `train.py` hides it so transformers uses
  PyTorch's own attention.
- Hugging Face downloads from inside a job are unreliable (file hosts change and network
  rule wildcards cover one subdomain level), which is why base models are staged.

## Tests

```bash
make -C custom-training test
```

Offline only; no account, model or GPU calls. One test uses the real tokenizer and is
skipped until `stage_model.py` has saved it.
