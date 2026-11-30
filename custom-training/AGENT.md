# Custom Training: keep it small

- One `jobs/train.py` argparse entrypoint: QLoRA train OR predict; no helper framework.
- `run_job.py` stages rows, submits one job, follows it, downloads results. `stage_model.py`
  puts a pinned base model on the stage once. Keep preparation, submission and scoring in
  `notebooks/01_train_evaluate.ipynb`, same five steps as the Cortex notebook.
- Preserve explicit False switches for remote GPU work and the AI judge; set
  `EXECUTE_REMOTE` back to False after a trial.
- Use dedicated notebook tools for notebook edits. Check kernel status before executing
  cells; the kernel must be `custom-training/.venv`.
- Stage train-only completions; prediction rows contain ID/split/prompt only.
- Models and adapters load only from explicit internal-stage prefixes; jobs never call
  Hugging Face. The integration allows PyPI only.
- Never pin torch in `jobs/requirements.txt` (it replaces the image's CUDA build).
- Use CUDA BF16; no CPU fallback, truncation, skipped training rows, or output repair.
- Learn the answer tokens through EOS only; preserve prediction IDs and null failures.
- Explicit output-stage PUT uploads only named run outputs, never inputs or secrets.
- Exact scoring and the AI judge remain separate reports; select on validation and
  run test only once.
- Every Python file needs a triple-quoted table of contents and a logger.
