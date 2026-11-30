# CUAD evidence extraction

Find exact contract passages answering a review question. Return
`{"category": "Governing Law", "spans": ["exact source text"]}` or an empty
`spans` list for no answer. This is evidence assistance, not legal advice.

This folder implements data preparation, explicit Snowflake loading, exact scoring,
and an independent evidence-quality judge. It does not implement training/serving;
`make train` and `make status` intentionally fail and refer to the selected backend.
Judge calls require explicit execution and have not been tested against a live account.

## Files

```text
use-cases/cuad/
  AGENT.md                Agent guardrails and entry points
  README.md               This guide
  Makefile                Discoverable command interface
  pyproject.toml          Minimal connector and test dependencies
  uv.lock                 Resolved dependency versions
  load_data.py            Download, prepare, validate, explicit load
  snowflake_data.py       Configured connection, setup, merge, cleanup
  score.py                Raw-output evaluation
  judge.py                Bounded full-split judge, raw rows, separate summary
  sql/00_setup.sql        Two use-case tables
  sql/99_cleanup.sql      Optional owned-table teardown
  tests/                  Offline fixture tests
  .venv/                  Local uv environment, ignored
  data/                   Source and prepared records, ignored
  outputs/                Existing scored predictions and metrics, ignored; preserve them
```

## Local quick start

From the project root:

```bash
make -C use-cases/cuad help
make -C use-cases/cuad env
make -C use-cases/cuad test
make -C use-cases/cuad prepare
make -C use-cases/cuad validate
```

`env` installs/synchronizes dependencies explicitly; `test` uses the existing
`.venv/bin/python` directly, with no package synchronization or network dependency.
`prepare` fetches an immutable upstream archive with a pinned SHA-256. No remote
Python is executed. Only named JSON members are read, not extracted. All paths
are relative to this folder, not the terminal's working directory. Existing
prepared files are regenerated deterministically; a corrupted cached archive
fails rather than being silently trusted or replaced.

Defaults: Governing Law, Anti-Assignment, and Termination For Convenience;
seed 42; 20 documents per split; full contracts up to 12,000 characters.
The original test partition remains test. Validation is derived from original
training documents before sampling. Exact duplicate text is kept together;
original cross-test duplicates fail validation. Near-duplicate/template leakage
still needs manual review. Selection never uses answer locations or model scores.

The default excludes long contracts instead of adding chunking in v1. The cap
is in characters, **not tokens**; training must verify tokenizer lengths, chat
template, EOS, and target masking. This short-contract subset is not the full
CUAD benchmark. Negative questions are retained and no missing answer is filled
with an invented label. For a larger local preparation:

```bash
uv run --frozen --project use-cases/cuad python use-cases/cuad/load_data.py prepare \
  --limit-per-split 0 --max-context-chars 24000
```

The verified default yields 56 contracts / 168 examples: 60 train, 48 validation,
and 60 test. Only 12 test questions have positive answers; always returning an
empty list would get 80% answer-set correctness while finding no evidence.
Treat this as a smoke dataset and read positive-span recall/category slices,
not aggregate correctness alone. Expand and review the sample before claiming
fine-tuning quality.

Both training notebooks default to `prepared-30k`: every eligible contract up to
30,000 characters (423 train, 108 validation and 183 test questions; fingerprint
`8aa83a57...`). Create it once:

```bash
uv run --frozen --project use-cases/cuad python use-cases/cuad/load_data.py prepare \
  --limit-per-split 0 --max-context-chars 30000 --output-dir use-cases/cuad/data/prepared-30k
```

Prepared outputs: `documents.jsonl`, `examples.jsonl`, and `manifest.json` in
`data/prepared/`. The manifest includes recipe settings, source attribution,
checksum, selection exclusions, split/category counts, and a content fingerprint.
Both training backends should consume this same fingerprint and examples.

## Snowflake setup and load (explicit, not run by local preparation)

First confirm an **existing** development database/schema, warehouse, and
least-privilege role. This starter does not create or choose them. Configure a
named Snowflake Python connector connection in `~/.snowflake/connections.toml`
(or its supported environment-specific configuration location). Keep secrets
there or in approved authentication mechanisms, never in the repository.

Set `SNOWFLAKE_CONNECTION_NAME`, `SNOWFLAKE_DATABASE`, `SNOWFLAKE_SCHEMA`,
`SNOWFLAKE_ROLE`, and `SNOWFLAKE_WAREHOUSE` to the confirmed values, then:

```bash
make -C use-cases/cuad setup
make -C use-cases/cuad load
```

Simple unquoted identifiers only are supported; unusual quoted names are rejected
rather than interpolated. SQL files have a `{{namespace}}` token rendered by the
runner after validation; do not execute them verbatim. No GPU, stage, endpoint,
or account-wide grant is required by this loader. The role needs database/schema
USAGE, warehouse USAGE, CREATE TABLE for setup, and SELECT/INSERT/UPDATE for loads.
Cleanup requires ownership of these two tables.

Tables:
- `CUAD_DOCUMENTS`: fingerprint, document ID, split, and full source record VARIANT.
- `CUAD_EXAMPLES`: fingerprint, example/document IDs, split, category, prompt,
  completion, and full annotated record VARIANT.

Setup refuses pre-existing tables without the expected ownership comment/schema.
Loads validate local data first, use parameter-bound JSON batches, and MERGE on
fingerprint + stable ID. Both table writes commit together after count checks;
errors roll back. Different fingerprints remain separate versions. Rerunning the
same version is idempotent **with a single writer**; standard-table uniqueness
is not enforced, so do not run concurrent loaders. Filter by fingerprint and
split downstream, not just by table name.

Live Snowflake permissions, compilation, and write behavior are unverified until
setup/load are run against the user's confirmed destination. Local tests do not
prove account readiness. Cleanup is destructive across all versions:

```bash
make -C use-cases/cuad cleanup CONFIRM=yes
```

Only marked tables are eligible. Preserve needed data and artifacts first. The
command never drops the database/schema/warehouse or modifies training pools.

## Predictions and evaluation

### The task and when scoring runs

The target is **reproduce the annotated passages**, not paraphrase them or return
loosely sufficient evidence. Exact passage-set matching is therefore the primary
measure of this task. JSON key order, whitespace outside strings, and passage-list
order do not affect matching. Text inside each passage and its boundaries do.
Returning extra source text or only part of an annotation is not an exact match.

Data validation and model evaluation are separate checkpoints. Model evaluation
has **two required workflows**: deterministic exact scoring and LLM-as-a-judge
evaluation. Both consume the saved raw predictions and publish separate results.
The intended notebook sequence is:

```text
Prepare/process data -> validate the dataset and freeze the splits
                    -> untuned inference -> save outputs -> exact scoring + LLM judge
                    -> train using train data; select using validation
                    -> tuned inference -> save outputs -> exact scoring + LLM judge
                    -> compare both reports for baseline/tuned on the same test examples
```

Data processing alone cannot produce a model-quality score. `load_data.py validate`
checks data correctness after preparation. `score.py` checks exact reproduction
after inference; the separate judge workflow assesses evidence quality. The
backend notebooks can orchestrate both through the Python/CLI interfaces below.
No notebook is implemented or modified by this use-case folder. Inference outputs
must exist before either evaluator runs; neither evaluator initiates training.

The evaluated model receives only the prompt/source/question, **never the expected
completion**. Gold completions are training targets for train examples, and answer
keys for validation/test scoring. Scoring gold outputs against themselves is only
a scorer self-check. Match generation settings, output constraints, dataset
fingerprint, and evaluation examples when comparing baseline and tuned models.
Use low-randomness decoding where supported, but do not assume perfect repeatability.

Write one prediction per evaluation example as JSONL:

```json
{"example_id":"ID_FROM_EXAMPLES","prediction":"{\"category\":\"Governing Law\",\"spans\":[]}"}
```

`prediction` is the **raw model response string**, not a parsed/repaired answer.
Do not strip fences or explanations to improve scores. IDs must belong to the
declared split; duplicates/extra IDs fail. Missing outputs stay in the denominator.

From the project folder:

```bash
make -C use-cases/cuad score \
  PREDICTIONS=/absolute/path/to/predictions.jsonl \
  OUTPUT_DIR=/absolute/path/to/fresh-exact-report SPLIT=test
```

The Make wrapper defaults to validation (`SPLIT=validation`); direct `score.py`
defaults to test. Always declare the split and a separate output directory.
Use validation for choices; do not tune on test. Store baseline and tuned
outputs/reports separately.
This command runs exact scoring only, not the full two-workflow evaluation.

Metrics: strict schema-valid rate; exact answer-set rate; micro exact-string span
precision/recall/F1; correct no-answer rate; unsupported span count; and all-selected-
categories-correct document rate. Category slices and raw scored predictions are
saved. Undefined ratios are `null`, not artificial perfect scores. Invalid and
missing outputs are incorrect; span recall counts their positive labels as misses.
Span precision alone does not penalize nonoutputs, so always read validity and
answer-set correctness alongside it. A source-supported but irrelevant passage
is a false positive even though it is not an unsupported span.

Input bytes are read once for both scoring and checksum. Reports link metrics
to scored-row evidence with a second checksum; verify that checksum if a report
write was interrupted. Duplicate JSON keys are rejected, not silently repaired.

This is a transparent **starter exact-span scorer**, not the original CUAD
benchmark evaluator, a semantic judge, or a business-value measurement. Wording
and boundary differences count as wrong. Test scorer fixtures before training;
review errors with a human and measure actual review/cost outcomes later.

### Required LLM-as-a-judge evaluation workflow

`judge.py` is the required second report, separate from exact scoring; never blend scores.
It validates the prepared bundle and judges every sorted ID in the declared validation/test
split, identically for baseline and tuned. Empty or >100-example splits fail upfront; no sampling.
Use unchanged prepared data, the same split/model/token setting, and separate fresh output directories.
No judge model is selected. Import/default CLI validates and logs only, with no files or calls.

```bash
CUAD=use-cases/cuad  # from the project folder
"$CUAD/.venv/bin/python" "$CUAD/judge.py" --prepared-dir "$CUAD/data/prepared" \
  --split validation --predictions /absolute/path/baseline-predictions.jsonl \
  --output-dir /absolute/new/baseline-judge
# Only after explicitly choosing an accessible model and approving charges:
"$CUAD/.venv/bin/python" "$CUAD/judge.py" --prepared-dir "$CUAD/data/prepared" \
  --split validation --predictions /absolute/path/baseline-predictions.jsonl \
  --output-dir /absolute/new/baseline-judge --execute --model "$JUDGE_MODEL" --max-tokens 512
```

Repeat for tuned predictions with a different fresh output directory; use test only after selection.
`make judge PREDICTIONS=... OUTPUT_DIR=... SPLIT=validation` plans; add `EXECUTE=yes MODEL=...` to execute.
The Python API is `run_judge(prepared_dir, predictions_path, output_dir, *, split, model=None, max_tokens=512, execute=False, call=None)`.
`call=` injects an offline test function returning raw_response/query_id; it runs only with `execute=True`.
Live execution lazily uses `snowflake_data.connection()` and the five environment settings above.
Model/prompt/parameters/schema
are parameter-bound in AI_COMPLETE; temperature is 0, max_tokens is 1..1024. No live SQL/model check was run.
The 40000-character prompt-plus-schema limit fails upfront without truncating source or raw output.
The fixed `cuad-evidence-v2` rubric has five fields: source_supported, relevance_coverage,
no_answer_appropriate, boundary (enums), and reason (human-review explanation); no scalar acceptance score.
Source/question/gold/raw candidate are JSON-quoted untrusted data; metadata is excluded. This is not proof of injection resistance.
Strict candidate parsing preserves malformed/missing outputs: unassessable judgments, never repaired answers.
Executed directories contain only `judgments.jsonl` (full raw candidate/response, query ID, usage,
sanitized unavailable errors, human-review flag) and `report.json` (counts, model/rubric, fingerprint, input hash, IDs, cost=null).
Success counts valid judgments, not correct extractions. This direct API replaces the old finalization/reference interface.
Failures persist as unavailable with no retry and exit 2; interrupted runs may have partial rows and no summary.
Null cost means unmeasured, not free. Keep original prepared data and raw predictions for human review.
Before relying on this uncalibrated rubric, independently review a representative validation sample
including positives/no-answer cases, compare judgments and discuss disagreements. This is a human workflow, not a code gate.

## Source and rights

[CUAD v1](https://zenodo.org/records/4595826), The Atticus Project (2021),
510 contracts, 41 categories, more than 13,000 annotations.
Pinned repository revision: `67faa0e6023b04fcaae6cc09497ab00e5d63a2a2`.
Archive SHA-256: `f8161d18bea4e9c05e78fa6dda61c19c846fb8087ea969c172753bc2f45b999a`.

[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) requires attribution,
a license link, and a notice of changes. Those are retained in the manifest.
The [official dataset documentation](https://huggingface.co/datasets/theatticusproject/cuad-qa)
disclaims warranties about underlying contracts' license status. Review intended
use before loading. No confidential project data is sent to a public service.
Public-data contamination and distribution limits prevent customer-quality claims.