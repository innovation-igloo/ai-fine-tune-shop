"""
Notebook display helpers: readable tables and one updating progress line instead of raw logs.

Table of contents
1. Logging setup: quiet library chatter, keep warnings, show run.py progress in place.
2. Tables: settings, GPU job summaries, training error, before/after scores.

Importing performs no I/O and changes no logging; call setup_logging() from the notebook.
"""
import glob
import json
import logging
import re
import statistics
import time
import warnings
from pathlib import Path

from IPython.display import Markdown, display

LOGGER = logging.getLogger(__name__)
FORMAT = "%(levelname)s %(name)s: %(message)s"
LABELS = {"baseline": "Before training", "tuned": "After training"}


"""1. run.py logs one line per training step and per answered question; show them as one line."""
class Progress(logging.Handler):
    PATTERN = re.compile(r"(?:Completed training step|Answered question) (\d+)/(\d+)")

    def __init__(self):
        super().__init__(level=logging.INFO)
        self.line = None

    def start(self, label):
        self.label, self.started, self.first = label, time.time(), None
        self.line = display(Markdown(f"**{label}:** waiting for the GPU job to start (usually about 2 minutes)"), display_id=True)

    def emit(self, record):
        match = self.PATTERN.match(record.getMessage())
        if not match or self.line is None:
            return
        done, total = map(int, match.groups())
        now = time.time()
        self.first = self.first or (now, done)
        per_item = (now - self.first[0]) / max(done - self.first[1], 1)
        filled = 20 * done // total
        tail = (f"done in {(now - self.started) / 60:.1f} min" if done == total else
                f"{(now - self.started) / 60:.1f} min so far, about {per_item * (total - done) / 60:.0f} min left")
        self.line.update(Markdown(f"**{self.label}:** `{'█' * filled}{'░' * (20 - filled)}` {done}/{total} · {tail}"))


def setup_logging():
    """Hide INFO chatter from libraries, keep warnings/errors, route run.py progress to one line."""
    warnings.filterwarnings("ignore", message="IProgress not found")  # tqdm notice when transformers loads
    logging.basicConfig(level=logging.WARNING, format=FORMAT, force=True)
    progress, errors = Progress(), logging.StreamHandler()
    errors.setLevel(logging.WARNING)
    errors.setFormatter(logging.Formatter(FORMAT))
    run_log = logging.getLogger("run")
    run_log.setLevel(logging.INFO)
    run_log.handlers, run_log.propagate = [progress, errors], False
    return progress


"""2. Markdown tables, so the notebook theme styles them in light and dark mode."""
def table(header, rows):
    lines = ["| " + " | ".join(header) + " |", "|" + " --- |" * len(header)]
    lines += ["| " + " | ".join(str(cell) for cell in row) + " |" for row in rows]
    display(Markdown("\n".join(lines)))


def training_error(metrics_dir):
    """Rows for the first-step training error and its average in each quarter (lower is better)."""
    files = glob.glob(str(Path(metrics_dir) / "*" / "training.jsonl"))
    if not files:
        return [("Training error", "not downloaded yet")]
    with open(files[0], encoding="utf-8") as stream:
        losses = [row["metrics"]["avg_loss"] for row in map(json.loads, stream) if row.get("op") == "fwd_bwd"]
    n = len(losses)
    quarters = [statistics.mean(losses[i * n // 4:(i + 1) * n // 4]) for i in range(4)] if n >= 4 else []
    return [("Training error, first step", f"{losses[0]:.3f}"),
            ("Training error by quarter", " → ".join(f"{q:.3f}" for q in quarters) or "too few steps")]


def job_summary(label, run_json, started, project, extra=()):
    """One table per GPU step: whether it finished, job, model, GPUs, time and where results went."""
    run_json = Path(run_json)
    state = json.loads(run_json.read_text(encoding="utf-8"))
    table([label, ""], [
        ("Finished", "yes" if state["complete"] else "**no**"),
        ("Job", f"`{state['job_id']}`"),
        ("Model", state["model_name"]),
        ("GPUs", f"{state['n_gpus']} x {state['hardware']}" if "hardware" in state else "not recorded"),
        ("Time", f"{(time.time() - started) / 60:.1f} min"),
        ("Saved to", f"`{run_json.parent.relative_to(project)}`"),
        *extra])


def score_summary(output, names, eval_rows):
    """Before/after tables from score.py's saved files, split into has-answer and no-answer questions."""
    category = {row["example_id"]: row["category"] for row in eval_rows}
    scored, metrics = {}, {}
    for name in names:
        folder = Path(output) / f"{name}-exact"
        with open(folder / "predictions_scored.jsonl", encoding="utf-8") as stream:
            scored[name] = [json.loads(line) for line in stream]
        metrics[name] = json.loads((folder / "metrics.json").read_text(encoding="utf-8"))
    count = lambda rows, keep: f"{sum(r['exact'] for r in rows if keep(r))} / {sum(1 for r in rows if keep(r))}"
    has_answer, no_answer = (lambda r: r["gold_count"]), (lambda r: not r["gold_count"])
    number = lambda value: "-" if value is None else f"{value:.3f}"
    label = lambda name: LABELS.get(name, name)
    table(["Measure", *(label(name) for name in names)], [
        ("Correct format", *(f"{round(metrics[n]['schema_valid_rate'] * metrics[n]['examples'])} / {metrics[n]['examples']}" for n in names)),
        ("**Exact answer**", *(f"**{count(scored[n], lambda r: True)}**" for n in names)),
        ("Has an answer: copied exactly", *(count(scored[n], has_answer) for n in names)),
        ("No answer: correctly returned nothing", *(count(scored[n], no_answer) for n in names)),
        ("Passages returned that are not in the key", *(metrics[n]["false_positive"] for n in names)),
        ("Precision / recall / F1", *(" / ".join(number(metrics[n][key]) for key in
                                                 ("exact_span_precision", "exact_span_recall", "exact_span_f1")) for n in names)),
    ])
    rows = []
    for cat in sorted(set(category.values())):
        mine = {n: [r for r in scored[n] if category[r["example_id"]] == cat] for n in names}
        rows.append((cat, *(count(mine[n], has_answer) for n in names), *(count(mine[n], no_answer) for n in names)))
    table(["Question type", *(f"Has an answer: {label(n).lower()}" for n in names),
           *(f"No answer: {label(n).lower()}" for n in names)], rows)
