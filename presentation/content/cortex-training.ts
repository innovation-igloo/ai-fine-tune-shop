import { bestTrial, formatMinutes, formatRate } from "@/content/trials";
import { judgeStep, localChecksStep, notebookStep, recordsStep, scoreStep } from "@/content/shared";
import type { FlowDesign } from "@/content/types";

const best = bestTrial("cortex");

export const cortexTraining: FlowDesign = {
  id: "cortex-training",
  title: "Cortex Training",
  summary: "You send training records and a few settings. Snowflake runs the GPUs, the training loop and the checkpoints.",
  lanes: [
    { row: 0, label: "In your notebook", tone: "neutral" },
    { row: 1, label: "Inside Cortex Training (managed)", tone: "cortex" },
    { row: 2, label: "What Snowflake handles for you", tone: "cortex" },
  ],
  steps: [
    notebookStep("Cortex Training", "cortex-training"),
    recordsStep(1),
    localChecksStep(2, "Cortex Training"),
    {
      id: "sdk", label: "SDK call", sub: "pick a GPU type and count", icon: "sdk", tone: "cortex", col: 3, row: 0,
      what: "Python calls to the cortex_training SDK start a managed job. You choose a GPU type and how many, never a compute pool.",
      why: "The SDK reuses your Snowflake CLI connection, so there are no extra keys or services to set up.",
      facts: [["Client", "CortexTrainingClient.from_configs(connection=...)"], ["GPUs", "H200, B200 or B300; 1 to 8"], ["Setup", "one schema; each job logs an ML Experiment there"]],
      code: 'job_id = client.create_job(sub_jobs=[sub_job], hardware="H200", ...)\nclient.wait_for_job(job_id)',
    },
    {
      id: "baseline", label: "Answers before training", sub: "base model, same questions", icon: "answer", tone: "cortex", col: 3, row: 1,
      what: "The untrained base model answers the 108 validation questions first.",
      why: "A before score shows what training actually added.",
      facts: [[`Trial ${best.number} (${best.label})`, `${best.before.exact} of 108 before training`]],
    },
    {
      id: "train", label: "Snowflake trains", sub: "LoRA add-on, rank 32", icon: "train", tone: "cortex", col: 4, row: 1,
      what: "Snowflake runs the training on its own GPUs and trains a small LoRA add-on on top of the model.",
      why: "No training code, packages or GPUs to manage. You only describe the job.",
      facts: [["Method", "LoRA rank 32, alpha 32, all attention and MLP projections"], [`Trial ${best.number}`, `${best.label}, ${best.steps} steps, ${best.batchSize} record per step`], ["Learning rate", formatRate(best.learningRate)]],
    },
    {
      id: "checkpoint", label: "Tuned checkpoint", sub: "stays inside Snowflake", icon: "checkpoint", tone: "cortex", col: 5, row: 1,
      what: "The trained add-on is saved as a checkpoint inside Snowflake. You never download or move weights.",
      facts: [["Name", "training"], ["Type", "weights-only"]],
    },
    {
      id: "answers", label: "Answers after training", sub: "checkpoint + LoRA", icon: "answer", tone: "cortex", col: 6, row: 1,
      what: "A new managed job loads the checkpoint and answers the same 108 questions.",
      facts: [["Decoding", "greedy, up to 512 tokens"], ["Saved", "the raw text exactly as returned; nothing repaired"]],
      code: 'client.generate(job_id, prompts=[tokens], sampling_params=decoding)',
    },
    scoreStep(7, best.before.exact, best.after.exact, `Trial ${best.number}`),
    judgeStep(8),
    {
      id: "gpus", label: "Managed GPUs", sub: "no pool to create", icon: "gpu", tone: "cortex", col: 3, row: 2,
      what: "Snowflake places each job on its own GPUs. There is no pool to create, size, resume or suspend.",
      facts: [[`Trial ${best.number}`, best.compute]],
    },
    {
      id: "loop", label: "Training loop", sub: "forward_backward, then step", icon: "loop", tone: "cortex", col: 4, row: 2,
      what: "For each batch the notebook sends the tokens with forward_backward, then calls step with the learning rate. Snowflake does the math.",
      why: "Labels are sent unshifted; the service shifts them. The prompt is masked so only the answer is learned.",
      code: "client.poll_request(job_id, client.forward_backward(job_id, data=payload))\nclient.poll_request(job_id, client.step(job_id, learning_rate=learning_rate))",
    },
    {
      id: "save", label: "Save checkpoint", sub: "weights-only, named training", icon: "save", tone: "cortex", col: 5, row: 2,
      what: "After the last step the job saves a weights-only checkpoint, then checks it is listed before reporting success.",
      code: 'client.save(job_id, checkpoint_id="training", checkpoint_type="weights-only")\nclient.list_checkpoints(job_id)',
    },
    {
      id: "cancel", label: "Cancel when done", sub: "even on error", icon: "cancel", tone: "cortex", col: 6, row: 2,
      what: "Every job is cancelled when its call finishes, in a finally block, so nothing keeps running.",
      code: "finally:\n    client.cancel_job(job_id)",
    },
    {
      id: "billing", label: "AI credits", sub: "per GPU-hour", icon: "billing", tone: "cortex", col: 7, row: 2,
      what: "Billed in AI credits per GPU-hour while a job runs.",
      facts: [["Rate", "4.80 AI credits per H200 hour"], [`Trial ${best.number}`, `about ${best.credits} AI credits, ${formatMinutes(best.minutes)} (estimate from step times)`]],
    },
  ],
  links: [
    { from: "train", to: "checkpoint" },
    { from: "checkpoint", to: "answers" },
    { from: "answers", to: "score" },
    { from: "notebook", to: "records" },
    { from: "records", to: "tokens" },
    { from: "tokens", to: "sdk" },
    { from: "sdk", to: "baseline", label: "1. before" },
    { from: "baseline", to: "train", label: "2. train" },
    { from: "gpus", to: "baseline", label: "runs on" },
    { from: "train", to: "loop" },
    { from: "loop", to: "save" },
    { from: "save", to: "checkpoint" },
    { from: "answers", to: "cancel" },
    { from: "cancel", to: "billing", label: "stops" },
    { from: "score", to: "judge" },
  ],
  highlights: [
    { title: "You bring data, Snowflake brings the GPUs", body: "No training code and no compute pool. You describe the job; Snowflake runs it and keeps the result." },
    { title: "Your machine still does the careful part", body: "Tokenizing, masking and length checks happen in the notebook, because Snowflake trains on exactly the tokens you send." },
    { title: `Fast on big GPUs: ${formatMinutes(best.minutes)}`, body: `Trial ${best.number} (${best.label}) trained and answered on ${best.compute} for about ${best.credits} AI credits. Jobs are cancelled the moment they finish.` },
  ],
};
