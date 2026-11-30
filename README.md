# AI Fine-Tune Shop

Two ways to fine-tune an open LLM inside Snowflake, on the same task, with the same data,
prompts and scorer, so the results compare directly.

| | Cortex Training | Custom Training |
| --- | --- | --- |
| Who runs training | Snowflake (managed service) | Our code (`custom-training/jobs/train.py`) |
| How it is submitted | `cortex_training` SDK calls | Snowflake ML Jobs on our own compute pool |
| GPUs | H200 / B200 / B300, 1 to 8, no pool to manage | Whatever pool we create (here 1 x A10G) |
| Method | LoRA rank 32 on the full-precision model | QLoRA: 4-bit base model, LoRA rank 16 |
| Billing | AI credits per GPU-hour | Compute credits while the pool runs |
| Best for | Fast results with no infrastructure | Full control over code, packages and hardware |

## The task

[CUAD](https://zenodo.org/records/4595826) contract review: given a contract and a question
(Governing Law, Anti-Assignment, Termination For Convenience), return the exact passages
that answer it, or an empty list when there are none. Scoring is exact: a question counts
only when the returned passages match the answer key.

## Results (108 validation questions)

| Trial | Track | Model | Before training | After training |
| --- | --- | --- | --- | --- |
| 3 | Cortex | Qwen3 0.6B | 0 | 82 |
| 4 | Cortex | Qwen3 1.7B | 57 | 82 |
| 5 | Cortex | Qwen3 0.6B, balanced data | 0 | 77 |
| 6 | Cortex | Qwen3 8B | 42 | 84 |
| 7 | Custom | Qwen3 4B Instruct, QLoRA | 70 | 86 |

Settings were chosen on validation only; the test split has not been used. Full numbers
are in `presentation/data/trials.json`.

## Folders

```text
cortex-training/   managed track: run.py (train, predict), notebook, setup SQL, tests
custom-training/   our own track: jobs/train.py (QLoRA), run_job.py, stage_model.py, notebook, setup SQL, tests
use-cases/cuad/    data preparation, exact scorer, AI judge, tests (shared by both tracks)
presentation/      Next.js app that walks through both designs with interactive flows
```

## Run it

1. Prepare the data: see `use-cases/cuad/README.md` (`make -C use-cases/cuad env prepare`, then the `prepared-30k` command).
2. Pick a track and follow its README: `cortex-training/README.md` or `custom-training/README.md`.
3. Each track's notebook runs one trial: local checks, answers before training, train,
   answers after training, score.

Set `SNOWFLAKE_CONNECTION_NAME` to your Snowflake CLI connection. Nothing in this repo holds
account names or credentials.

## Presentation

```bash
cd presentation
npm install
npm run dev
```

Open http://localhost:3000. Click any box in a flow for what it does, why, the key facts and the code.

## Data and license

CUAD v1 by The Atticus Project, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The data is downloaded and prepared locally; it is not stored in this repo. This is a
teaching example, not legal advice.
