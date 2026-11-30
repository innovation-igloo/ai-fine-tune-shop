# CUAD use case

Start with `make help` and `README.md`. This folder prepares evidence-extraction
data and scores raw model outputs; it does not implement training or serving.

- `load_data.py`: checksum-pinned source download, original document test split,
  derived validation split, length-limited full contexts, deterministic prepared
  records, manifest validation, and explicit Snowflake load command.
- `snowflake_data.py` / `sql/`: two comment-marked, use-case-owned tables in an
  explicitly configured existing namespace. No default database, schema, role,
  warehouse, pool, automatic setup, or destructive replacement.
- `score.py`: strict JSON and exact source-span set scoring. Preserve missing,
  invalid, and incorrect predictions. Never normalize away errors silently.
- `judge.py`: required independent five-field starter rubric, bounded full split,
  explicit connector calls, raw JSONL judgments and separate summary. No default model.
- `Makefile`: safe default help; thin wrappers. `train`/`status` always fail here
  and redirect to the selected backend. Never submit a billable job implicitly.
- `tests/`: offline synthetic fixtures, not evidence of business-quality gains.

The confirmed task is reproduction of annotated passages, so deterministic exact
matching remains the primary scorer. Validate data after preparation; score only
after model inference produces outputs. The evaluated model must never see gold
completions for held-out examples. Backend notebooks own orchestration of baseline
inference, training/validation, tuned inference, and both evaluation workflows.
Keep this folder's implementations small and direct; do not build a generalized
training, deployment, or evaluation engine. Respect the user's edit scope. For
authorized notebook work, use dedicated notebook tools, never raw JSON reads or
filesystem edits; check kernel status before execution. Both backend notebooks
have run end to end on validation.

A Cortex LLM-as-a-judge workflow is required alongside exact scoring, not optional
or limited to disagreement diagnostics. The implementation is not approved for
automatic calls and has not been tested live. Assess evidence quality under
`cuad-evidence-v2`; keep assessments/errors separate from exact scores. Never
relabel test data, repair outputs, or overwrite exact failures with favorable
judgments. Baseline and tuned use the same unchanged prepared fingerprint, full
validation/test split, sorted IDs, judge model and token setting. Empty or >100
splits fail before execution; never sample. Keep positive/no-answer counts visible.
Validation can inform selection under a declared rule; test cannot. Review a
representative validation sample independently with humans before trusting the
rubric; this is a README recommendation, not a code calibration/finalization gate.
Structured JSON does not guarantee truth or injection resistance.

Use direct `judge.py` flags or `make judge`. Default execution is offline validation
and logging only, with no files/connections/calls, even if a test fake is injected.
Live execution requires `--execute --model <explicit-choice>` (Make: `EXECUTE=yes
MODEL=<explicit-choice>`). Temperature is zero; max_tokens is 1..1024. Bind model,
prompt, parameters and schema through the existing connector; connection is lazy
and uses the same five required environment settings as the loader. No live
compile/account call is part of an offline review.

Fresh executed directories contain only `judgments.jsonl` and `report.json`.
Preserve full raw candidates/responses, usage when reported, query IDs, and
sanitized unavailable errors; flag every row for human review. Invalid/missing
candidates remain unassessable, never repaired. Do not retry ambiguous calls or
truncate inputs to pass the 40000-character prompt-plus-schema limit. Monetary
cost is null (unknown, not free); character bounds are not token/context limits.
Keep original prepared data/raw predictions alongside the reports for review.
There is no resume, journal, population-file, agreement, finalization or reference
framework. Failed judgments remain unavailable and CLI exits nonzero; an
interrupted run can have partial JSONL without a summary and must not be treated
as complete. Do not add compatibility machinery for old backend report consumers.

Use `uv` for explicit environment setup and keep `uv.lock`; `make test` uses the
existing local `.venv/bin/python` without installation/sync. Run it after edits.
Prepared/downloaded data, outputs, environments, and secrets are ignored.
Use a unique output directory for each real inference, exact-score, or live-judge
run; do not treat synthetic fixtures or scorer self-checks as model-quality evidence.
Offline tests may use temporary synthetic directories, never project output fixtures.
Confirm the intended Snowflake destination before setup/load. Use the
named connector connection in `connections.toml`; never expose credentials.

Keep GPU training/serving independent of this folder's Python imports: consume
the same versioned data contract, fingerprint, and split instead. Local backend
notebooks may call the documented judge API after inference. Human legal
review remains required. Source license and underlying-contract rights must be
reviewed before use. No production readiness or customer-quality claim follows
from this public, short-contract subset. Near-duplicate templates still need
review beyond the implemented exact-text leakage checks.