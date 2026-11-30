"""
Local side of an ML Job: stage rows, submit one job, show progress, download results.

Table of contents
1. Rows the job may see
2. One job: stage, submit, follow, download

=== 1. Rows the job may see ===
Training rows keep the answer; answering rows are prompt only.
"""
import json
import logging
import re
import tempfile
import time
from pathlib import Path

LOGGER = logging.getLogger("run")  # notebook_display shows "run" progress lines in place
JOB_DIR = Path(__file__).resolve().parent / "jobs"
POOL_GPUS = {"GPU_NV_S": "A10G", "GPU_NV_M": "A10G", "GPU_NV_L": "A100"}
PROGRESS = re.compile(r"(Completed training step \d+/\d+|Answered question \d+/\d+)")


def job_rows(rows, operation):
    keep = ["example_id", "split", "prompt"] + (["completion"] if operation == "train" else [])
    return [{key: row[key] for key in keep} for row in rows]


"""
=== 2. One job: stage, submit, follow, download ===
The job is cancelled if this function stops early (error or interrupt). Base model and
trained adapter stay on the stage; only small result files come back to the output folder.
"""
def run_job(session, rows, operation, output_dir, *, model, split, stage, model_stage, compute_pool,
            instance_family, eai, args, adapter_stage=None):
    from snowflake.ml.jobs import submit_directory
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True)
    prefix = f"{stage}/{output_dir.parent.name}/{output_dir.name}"
    with tempfile.TemporaryDirectory() as scratch:
        source = Path(scratch) / "rows.jsonl"
        source.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in job_rows(rows, operation)), encoding="utf-8")
        uploaded = session.file.put(str(source), prefix + "/input", auto_compress=False, overwrite=False)
        if len(uploaded) != 1 or uploaded[0].status != "UPLOADED":
            raise RuntimeError("Staging the rows failed; use a new output folder")
    job_args = ["--operation", operation, "--model", model, "--split", split,
                "--examples-stage", prefix + "/input/rows.jsonl", "--model-stage", model_stage,
                "--output-stage", prefix + "/output", *args]
    if adapter_stage:
        job_args += ["--adapter-stage", adapter_stage]
    job = submit_directory(str(JOB_DIR), compute_pool, entrypoint="train.py", args=job_args,
                           stage_name=stage + "/payload", external_access_integrations=[eai], session=session)
    seen = None
    try:
        while job.status in ("PENDING", "RUNNING"):
            time.sleep(15)
            if job.status == "RUNNING":
                lines = PROGRESS.findall(job.get_logs(limit=40) or "")
                if lines and lines[-1] != seen:
                    seen = lines[-1]
                    LOGGER.info(seen)
    finally:
        if job.status in ("PENDING", "RUNNING"):
            job.cancel()
    (output_dir / "job.log").write_text(job.get_logs(verbose=True) or "", encoding="utf-8")
    if job.status != "DONE":
        raise RuntimeError(f"ML Job {job.id} ended {job.status}; see {output_dir / 'job.log'}")
    result = job.result()
    for location in result["files"]:
        relative = Path(location.removeprefix(result["stage_path"] + "/"))
        parent = output_dir / relative.parent
        parent.mkdir(parents=True, exist_ok=True)
        session.file.get(location, str(parent))
    remote = json.loads((output_dir / "run.json").read_text(encoding="utf-8"))
    state = {"complete": True, "job_id": job.id, "n_gpus": 1,
             "hardware": f"{POOL_GPUS.get(instance_family, instance_family)} ({compute_pool})",
             **remote, **({"adapter_stage": result["adapter_stage"]} if "adapter_stage" in result else {})}
    (output_dir / "run.json").write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    return output_dir / "run.json"
