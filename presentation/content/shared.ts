import type { FlowStep } from "@/content/types";

// The parts both tracks share: same records, same questions, same scorer.
export function recordsStep(col: number): FlowStep {
  return {
    id: "records", label: "Training records", sub: "423 prompt + answer pairs", icon: "records", tone: "shared", col, row: 0,
    what: "Prompt and answer pairs built from real contracts (CUAD). Each prompt holds a contract and one question; the answer is the exact passages, or an empty list.",
    why: "Both tracks train on the same records, so a difference in score comes from the training setup, not the data.",
    facts: [["Train", "423 records from 141 contracts"], ["Validation", "108 questions from 36 contracts"], ["Questions", "Governing Law, Anti-Assignment, Termination For Convenience"], ["Contract size", "up to 30,000 characters"]],
    code: "make -C use-cases/cuad prepare   # then the prepared-30k recipe in the README",
  };
}

export function localChecksStep(col: number, track: string): FlowStep {
  return {
    id: "tokens", label: "Local checks", sub: "tokenize, mask, measure", icon: "tokens", tone: "neutral", col, row: 0,
    what: "Before any GPU starts, the notebook turns every record into tokens with the model's own tokenizer and checks that it fits.",
    why: "Training learns only the answer tokens. Getting the mask or the length wrong would waste a paid GPU run, so it is checked on your machine first.",
    facts: [["Learns", "the answer tokens plus the end token"], ["Limit", "8,192 tokens; nothing is cut short"], ["Chat format", "Qwen, non-thinking"], ["Where", `step 1 of the ${track} notebook`]],
  };
}

export function scoreStep(col: number, before: number, after: number, label: string): FlowStep {
  return {
    id: "score", label: "Exact score", sub: "108 validation questions", icon: "score", tone: "shared", col, row: 0,
    what: "The same scorer for both tracks. A question counts only when the returned passages match the answer key exactly.",
    why: "Exact matching is strict on purpose: the task is to point at the real contract text, not to paraphrase it.",
    facts: [[`${label} before`, `${before} of 108`], [`${label} after`, `${after} of 108`], ["Split", "validation only; test is kept for the end"]],
    code: "make -C use-cases/cuad score PREDICTIONS=... OUTPUT_DIR=... SPLIT=validation",
  };
}

export function judgeStep(col: number): FlowStep {
  return {
    id: "judge", label: "AI judge", sub: "optional second report", icon: "judge", tone: "shared", col, row: 0,
    what: "An optional second report: an LLM in your account grades each answer for evidence quality. It is off until you switch it on.",
    why: "Exact scoring says right or wrong. The judge says why, which helps when reading mistakes. The two are never blended.",
    facts: [["Runs", "AI_COMPLETE with your chosen model"], ["Switch", "EXECUTE_JUDGE = False by default"], ["Rubric", "cuad-evidence-v2, five fields"]],
  };
}

export function notebookStep(track: string, folder: string): FlowStep {
  return {
    id: "notebook", label: "Notebook", sub: "1 settings cell, 5 steps", icon: "notebook", tone: "neutral", col: 0, row: 0,
    what: `One ${track} notebook runs a whole trial: a settings cell, then local checks, answers before training, training, answers after training, and scoring.`,
    why: "A trial changes only the settings cell, so every trial runs the same steps and the results compare.",
    facts: [["File", `${folder}/notebooks/01_train_evaluate.ipynb`], ["Safety", "GPU steps and the judge stay off until switched on"]],
  };
}
