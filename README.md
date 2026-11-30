# AI Fine-Tune Shop

A starter template for fine-tuning open large language models (LLMs) inside Snowflake. It runs the same task two different ways, on the same data and with the same scoring rules, so you can compare what each approach gives you and costs you, then swap in your own use case and reuse the whole setup.

## What this template is (in plain English)

Off-the-shelf AI models are generalists. When you need a model to follow a strict output format, extract exact evidence from long documents, or stay reliable on a narrow business task, prompting alone often falls short. **Fine-tuning** teaches a smaller, faster model to do your specific job by showing it a few hundred worked examples.

If you want to fine-tune a model inside Snowflake, you have two main paths:

1. **Cortex Training (managed by Snowflake):** You send your training examples and a few settings. Snowflake manages the GPUs, the training loop, and the saved checkpoints.
2. **Custom Training (your own code on Snowflake GPUs):** You run your own Python training script on a Snowflake GPU compute pool using Snowflake ML Jobs. You control the packages, training method, and hardware.

This template implements both paths side by side on the exact same problem so teams can evaluate the trade-offs directly instead of guessing.

## How the built-in example works

The repo ships with a contract-review task built from the public [CUAD](https://zenodo.org/records/4595826) dataset:

- **Input:** A full contract (up to 30,000 characters) and one review question from three categories: *Governing Law*, *Anti-Assignment*, or *Termination For Convenience*.
- **Expected output:** A strict JSON object listing the exact passages from the contract that answer the question, or an empty list (`[]`) when the contract does not contain an answer:
  ```json
  {"category": "Governing Law", "spans": ["<exact sentence copied from the contract>"]}
  ```
- **Scoring:** An answer counts as right only when the returned passages match the answer key word for word. Paraphrasing, adding extra text, or breaking the JSON format counts as wrong. An optional AI judge (`use-cases/cuad/judge.py`) is also included for a separate, rubric-based quality review.

### Rules that keep the comparison fair

Both tracks follow the same five-step notebook workflow so results are directly comparable:

- **Before and after:** Every trial scores the untuned base model on the same questions first, so you can see exactly how much fine-tuning added.
- **Validation picks, test waits:** Settings are tuned on the 108 validation questions (36 contracts). The 183 test questions (61 contracts) stay untouched until you are ready for a final check.
- **No silent repairs or truncation:** Model outputs are scored exactly as written. Inputs that exceed the token limit fail upfront before any GPU starts.
- **Safety switches off by default:** GPU jobs and AI judge calls stay off until you explicitly set `EXECUTE_REMOTE = True` or `EXECUTE_JUDGE = True` in the notebook.
- **Same data and prompts:** Both tracks consume the same 423 training pairs (141 contracts), prompts, decoding settings (greedy, up to 512 tokens), and scorer.

### What the trials found (108 validation questions)

| Trial | Track | Model | Before training | After training |
| --- | --- | --- | --- | --- |
| 3 | Cortex | Qwen3 0.6B | 0 | 82 |
| 4 | Cortex | Qwen3 1.7B | 57 | 82 |
| 5 | Cortex | Qwen3 0.6B, balanced data | 0 | 77 |
| 6 | Cortex | Qwen3 8B | 42 | 84 |
| 7 | Custom | Qwen3 4B Instruct, QLoRA | 70 | 86 |

Key takeaways from validation (the test split has not been used):

- **Training did the heavy lifting:** Even the smallest model (Qwen3 0.6B) jumped from 0 to 82 out of 108 after a single pass over the 423 training examples.
- **Bigger models helped less than expected:** Across Cortex Training, 0.6B scored 82, 1.7B scored 82, and 8B scored 84. Most of the gain came from fine-tuning, not model size.
- **Your own code on a smaller GPU kept up:** Custom QLoRA on a single A10G scored 86 out of 108, getting every no-passage question right (56 of 56) in about 2 hours 24 minutes.
- **Balancing the dataset backfired:** Dropping no-passage examples found a few more passages but caused more false positives on empty answers (77 overall vs. 82).

Full trial numbers are in `presentation/data/trials.json`.

## Comparing the two tracks

| | Cortex Training | Custom Training |
| --- | --- | --- |
| Who runs training | Snowflake (managed service) | Your code (`custom-training/jobs/train.py`) |
| How it is submitted | `cortex_training` SDK calls | Snowflake ML Jobs on your own compute pool |
| GPUs | H200 / B200 / B300, 1 to 8, no pool to manage | Whatever pool you create (here 1 x A10G) |
| Method | LoRA rank 32 on the full-precision model | QLoRA: 4-bit base model, LoRA rank 16 |
| Trained artifact | Weights-only checkpoint in Snowflake | Adapter files on your Snowflake stage |
| Billing | AI credits per GPU-hour while a job runs | Compute credits while the pool runs (including startup and idle wait) |
| Best for | Fast results with no infrastructure to manage | Full control over training code, packages, and hardware |

## Run the example yourself

Everything runs from the repo folder using your own Snowflake CLI connection. No account names or credentials are stored in this repository.

1. **Clone the repo and point it at your Snowflake connection:**
   ```bash
   git clone https://github.com/innovation-igloo/ai-fine-tune-shop.git
   cd ai-fine-tune-shop
   export SNOWFLAKE_CONNECTION_NAME=<your-connection>
   ```

2. **Download and prepare the dataset locally:**
   ```bash
   make -C use-cases/cuad env prepare
   uv run --frozen --project use-cases/cuad python use-cases/cuad/load_data.py prepare \
     --limit-per-split 0 --max-context-chars 30000 --output-dir use-cases/cuad/data/prepared-30k
   ```
   See `use-cases/cuad/README.md` for dataset details, validation, and optional Snowflake table loading.

3. **Set up one track (or both):**

   *Cortex Training* (schema only, no GPU pool to manage; see `cortex-training/README.md` for tokenizer download and role grants):
   ```bash
   uv sync --frozen --project cortex-training --python 3.11 --extra runtime --extra notebook
   snow sql --connection "$SNOWFLAKE_CONNECTION_NAME" -f cortex-training/sql/00_setup.sql
   ```

   *Custom Training* (schema, stage, GPU pool, and PyPI external access, then stage a base model once; see `custom-training/README.md` for details):
   ```bash
   make -C custom-training env
   snow sql --connection "$SNOWFLAKE_CONNECTION_NAME" -f custom-training/sql/00_setup.sql
   custom-training/.venv/bin/python custom-training/stage_model.py qwen3-4b-instruct-2507
   ```

4. **Run a trial from the notebook:**
   Open `cortex-training/notebooks/01_train_evaluate.ipynb` or `custom-training/notebooks/01_train_evaluate.ipynb` using that track's `.venv` Python kernel:
   - Edit the **Trial settings** cell (`TRIAL`, `MODEL`, `PASSES`, `LEARNING_RATE`, etc.).
   - Run Step 1 first to validate data, settings, and token lengths locally before spending credits.
   - Set `EXECUTE_REMOTE = True` when you are ready to run GPU steps, then run the notebook top to bottom.

5. **Inspect the scores:**
   Each trial writes separate before and after reports:
   - `<track>/outputs/<TRIAL>-<timestamp>/baseline-exact/metrics.json`
   - `<track>/outputs/<TRIAL>-<timestamp>/tuned-exact/metrics.json`

## Use this template for your own use case

The training code never inspects the contents of your prompt or domain logic. To adapt this template to your own task (classification, structured extraction, routing, summarization, or SQL/code generation), replace only the use-case folder and keep both training tracks and notebooks as they are.

### What to create: `use-cases/<your-task>/`

1. **Prepared JSONL records (`examples.jsonl`):** One JSON object per line with four fields:
   ```json
   {"example_id": "q-001", "split": "train", "prompt": "...", "completion": "..."}
   {"example_id": "q-201", "split": "validation", "prompt": "...", "completion": "..."}
   ```
   - `split` must be `train`, `validation`, or `test`.
   - Only `train` completions are sent to training jobs. Prediction jobs receive `prompt` only, never the answer key.
   - Keep `train` for learning, `validation` for picking settings, and `test` for one final check at the end.

2. **Bundle validator (`load_data.py`):** Expose `validate_bundle(folder)` returning your documents, examples, and manifest. Both notebooks call it in Step 1 to catch data issues before any GPU starts.

3. **Deterministic scorer (`score.py`):** Accept `--prepared-dir`, `--predictions`, `--split`, and `--output-dir`, and write `metrics.json` plus per-row scored results. Match the metric to your business goal (exact match, F1, schema validity, accuracy, etc.).

4. **AI judge (`judge.py`, optional):** Expose `run_judge(...)` if you want a second, rubric-based evaluation report via Snowflake Cortex `AI_COMPLETE`. It stays off unless `EXECUTE_JUDGE = True`.

### What you keep unchanged

- `cortex-training/run.py`: trains and predicts on `prompt` and `completion` text with answer-only loss.
- `custom-training/jobs/train.py` and `run_job.py`: runs the same contract as a QLoRA job on your compute pool.
- Both `01_train_evaluate.ipynb` notebooks: point `USE_CASE`, `TRAIN_DATA`, and `EVAL_DATA` in the **Trial settings** cell at your new folder.

### Limits and practical tips

- **Token budget:** Every training record (`prompt` + `completion`) must fit within 8,192 tokens, and every evaluation `prompt` must leave room for a 512-token answer. Step 1 checks these lengths locally before any remote job runs.
- **Start small:** Run offline tests and Step 1 checks first, then run a single pass (`PASSES = 1`) on a small validation set before scaling up.
- **Watch credits:** Cortex Training bills AI credits per GPU-hour while a job runs. Custom Training bills compute credits while the pool is active, including startup and its 5-minute auto-suspend window.

## Interactive presentation

The `presentation/` folder contains a Next.js app that walks through the template, both architectures, and the trial results with interactive diagrams:

```bash
cd presentation
npm install
npm run dev
```

Open `http://localhost:3000`. Click any box in a flow diagram to inspect what it does, why it is designed that way, key facts, and the underlying code.

## Repo layout

```text
cortex-training/   managed track: run.py (train, predict), notebook, setup SQL, tests
custom-training/   self-managed track: jobs/train.py (QLoRA), run_job.py, stage_model.py, notebook, setup SQL, tests
use-cases/cuad/    example use case: data preparation, exact scorer, AI judge, tests (shared by both tracks)
presentation/      Next.js app that walks through both designs and trial results
```

## Data and license

CUAD v1 by The Atticus Project, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The dataset is downloaded and prepared locally; it is not stored in this repository. The built-in contract-review task is a teaching example, not legal advice.
