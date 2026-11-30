# Cortex Training: keep it small

- One readable `run.py`: direct `train` / `predict`, not a generalized engine. One
  compact offline `tests/test_run.py`; the README explains the workflow.
- Imports must be inert; load the SDK and the local-only tokenizer inside calls.
- Reuse the named Snowflake CLI connection (`SNOWFLAKE_CONNECTION_NAME`) through the SDK's
  `from_configs` and the SQL connector. Never copy credentials into the repository.
- `sql/00_setup.sql` creates only the template database and schema.
- Keep model IDs, tokenizer revisions and the LoRA config pinned in `MODELS`; never
  promise GPU fit.
- Preserve answer-only unshifted labels (forward_backward shifts them), the
  non-thinking chat prefix, EOS and padding. Tuned answering loads the source
  checkpoint plus the same LoRA.
- Save simple run JSON and raw prediction text; never put gold answers in prompts or
  repair outputs. Cancel only the created job, in `finally`.
- `notebooks/01_train_evaluate.ipynb` runs one trial: one Trial settings cell, then
  five steps, each preceded by a plain-language note. Trials change only the Trial
  settings cell. Use the dedicated notebook tools for notebook edits and check kernel
  status before running cells.
- Keep remote execution and live judging explicitly False until a run is approved.
- Validation selects; test evaluates once.
- Python files need a triple-quoted table of contents and a module logger.
