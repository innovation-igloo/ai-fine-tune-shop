import { bestTrial, formatMinutes, formatRate } from "@/content/trials";
import { judgeStep, localChecksStep, notebookStep, recordsStep, scoreStep } from "@/content/shared";
import type { FlowDesign } from "@/content/types";

const best = bestTrial("custom");

export const customTraining: FlowDesign = {
  id: "custom-training",
  title: "Custom Training",
  summary: "You write the training code and own the GPU pool. Snowflake ML Jobs runs your code inside your account.",
  lanes: [
    { row: 0, label: "In your notebook", tone: "neutral" },
    { row: 1, label: "On your compute pool (ML Jobs)", tone: "custom" },
    { row: 2, label: "In your account: stage, pool, network", tone: "custom" },
  ],
  steps: [
    notebookStep("Custom Training", "custom-training"),
    recordsStep(1),
    localChecksStep(2, "Custom Training"),
    {
      id: "submit", label: "Submit a job", sub: "ML Jobs submit_directory", icon: "job", tone: "custom", col: 3, row: 0,
      what: "ML Jobs uploads your jobs/ folder and runs train.py on your compute pool, one job per step: before, train, after.",
      why: "You decide the code, packages and GPU. Snowflake handles the container, the upload and the logs.",
      facts: [["Entry point", "jobs/train.py (train or predict)"], ["Installs", "jobs/requirements.txt on top of the GPU image"], ["Rows staged", "train rows only with answers; answer rows never include them"]],
      code: 'job = submit_directory("jobs/", compute_pool, entrypoint="train.py", args=job_args,\n                       stage_name=stage + "/payload", external_access_integrations=[eai])',
    },
    {
      id: "baseline", label: "Answers before training", sub: "base model, same questions", icon: "answer", tone: "custom", col: 3, row: 1,
      what: "A job loads the base model from your stage and answers the 108 validation questions first.",
      why: "A before score shows what training actually added.",
      facts: [[`Trial ${best.number} (${best.label})`, `${best.before.exact} of 108 before training`]],
    },
    {
      id: "train", label: "Your train.py", sub: "QLoRA: 4-bit base + LoRA", icon: "train", tone: "custom", col: 4, row: 1,
      what: "Your own training code loads the base model in 4 bits and trains a small LoRA add-on on top (QLoRA).",
      why: "Loading in 4 bits lets a 4B model train on one 24 GB A10G, a much smaller GPU than the managed service uses.",
      facts: [["Method", "NF4 base, double quantization, BF16 compute"], ["LoRA", "rank 16, alpha 32, all projections"], ["Schedule", `AdamW ${formatRate(best.learningRate)}, 6% warmup, then linear decay`], ["Batches", `${best.batchSize} records per step, ${best.passes} passes, ${best.steps} steps`], ["Peak GPU memory", "9.15 GB of 24 GB"]],
      code: 'BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",\n                   bnb_4bit_use_double_quant=True, bnb_4bit_compute_dtype=torch.bfloat16)',
    },
    {
      id: "adapter", label: "LoRA adapter", sub: "two small files you own", icon: "adapter", tone: "custom", col: 5, row: 1,
      what: "The trained add-on is two files: adapter_config.json and adapter_model.safetensors. They are yours to keep, move or serve.",
      facts: [["Saved to", "your stage, under the trial's train/output/adapter folder"]],
    },
    {
      id: "answers", label: "Answers after training", sub: "base model + adapter", icon: "answer", tone: "custom", col: 6, row: 1,
      what: "A new job loads the base model plus the adapter and answers the same 108 questions.",
      facts: [["Decoding", "greedy, up to 512 tokens"], ["Saved", "the raw text exactly as returned; failures recorded as null"]],
      code: "train.py --operation predict --split validation --adapter-stage @.../train/output/adapter",
    },
    scoreStep(7, best.before.exact, best.after.exact, `Trial ${best.number}`),
    judgeStep(8),
    {
      id: "hf", label: "Hugging Face, once", sub: "pinned model revision", icon: "upload", tone: "neutral", col: 1, row: 2,
      what: "stage_model.py downloads a pinned model revision once, on your machine, and uploads it to your stage.",
      why: "Jobs never call Hugging Face, so a run never depends on outside file hosts.",
      facts: [["Model", "Qwen/Qwen3-4B-Instruct-2507 @ cdbee75f"], ["Size", "about 8 GB"]],
      code: "custom-training/.venv/bin/python custom-training/stage_model.py qwen3-4b-instruct-2507",
    },
    {
      id: "model-stage", label: "Base model on stage", sub: "loaded by every job", icon: "stage", tone: "custom", col: 2, row: 2,
      what: "The base model lives on your internal stage. Every job copies it from there to the GPU machine.",
      facts: [["Path", "@CUSTOM_TRAINING_STAGE/models/<model>/<revision>"]],
    },
    {
      id: "pool", label: "Your GPU pool", sub: "1 x A10G, 24 GB", icon: "pool", tone: "custom", col: 3, row: 2,
      what: "A compute pool you create and own. It starts on the first job and suspends after 5 idle minutes.",
      facts: [["Pool", best.compute], ["Setup", "custom-training/sql/00_setup.sql"]],
    },
    {
      id: "pypi", label: "PyPI access", sub: "pinned packages only", icon: "packages", tone: "custom", col: 4, row: 2,
      what: "An external access integration lets jobs install the pinned packages from PyPI, and reach nothing else.",
      why: "torch is never pinned: pinning it would replace the GPU image's own CUDA build.",
      facts: [["Packages", "transformers 4.57.1, peft 0.17.1, bitsandbytes 0.50.2, accelerate 1.10.1"]],
    },
    {
      id: "outputs", label: "Outputs on stage", sub: "adapter, answers, logs", icon: "report", tone: "custom", col: 5, row: 2,
      what: "Each job writes to a fresh stage folder; the notebook downloads the small files and the full job log.",
      facts: [["Train", "adapter/, run.json"], ["Answer", "predictions.jsonl, failures.jsonl, run.json"], ["Every job", "job.log"]],
    },
    {
      id: "billing", label: "Compute credits", sub: "while the pool runs", icon: "billing", tone: "custom", col: 6, row: 2,
      what: "Billed in compute credits while the pool runs, including startup and the 5 minute idle wait.",
      facts: [["Rate", "0.57 credits per GPU_NV_S hour"], [`Trial ${best.number}`, `${best.credits} credits metered, ${formatMinutes(best.minutes)}`]],
    },
  ],
  links: [
    { from: "train", to: "adapter" },
    { from: "adapter", to: "answers" },
    { from: "answers", to: "score" },
    { from: "notebook", to: "records" },
    { from: "records", to: "tokens" },
    { from: "tokens", to: "submit" },
    { from: "submit", to: "baseline", label: "1. before" },
    { from: "baseline", to: "train", label: "2. train" },
    { from: "hf", to: "model-stage" },
    { from: "model-stage", to: "baseline", label: "loads" },
    { from: "adapter", to: "outputs", label: "saved" },
    { from: "pool", to: "baseline", label: "runs on" },
    { from: "pypi", to: "train" },
    { from: "answers", to: "billing", label: "suspends" },
    { from: "score", to: "judge" },
  ],
  highlights: [
    { title: "Your code, your GPUs", body: "You write train.py and pick the GPU. Snowflake ML Jobs runs it inside your account and hands back the files." },
    { title: "Everything stays in your account", body: "The base model, the training data, the adapter and the logs all sit on your own stage. Jobs never reach out to Hugging Face." },
    { title: `Small GPU, more time: ${formatMinutes(best.minutes)}`, body: `4-bit loading let a 4B model train on one A10G (peak 9.15 GB). It took longer than the managed H200, for ${best.credits} metered compute credits.` },
  ],
};
