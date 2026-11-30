import { bestTrial, formatMinutes } from "@/content/trials";
import type { FlowDesign } from "@/content/types";

const cortex = bestTrial("cortex");
const custom = bestTrial("custom");

// One shared start, two different middles, one shared finish.
export const overview: FlowDesign = {
  id: "overview",
  title: "Two designs, one experiment",
  summary: "Same data, same prompts, same scorer. Only the middle changes: who runs training, and where.",
  lanes: [
    { row: 0, label: "Cortex Training: Snowflake runs it", tone: "cortex" },
    { row: 1, label: "Shared by both", tone: "shared" },
    { row: 2, label: "Custom Training: your code runs it", tone: "custom" },
  ],
  steps: [
    {
      id: "data", label: "Same training data", sub: "423 contract questions", icon: "records", tone: "shared", col: 0, row: 1,
      what: "Both designs train on the same 423 prompt and answer pairs, built from real contracts.",
      why: "Keeping the data identical means a difference in score comes from the design, not the data.",
      facts: [["Task", "find the exact passages that answer a contract question"], ["Questions", "Governing Law, Anti-Assignment, Termination For Convenience"]],
    },
    {
      id: "c-start", label: "SDK call", sub: "describe the job", icon: "sdk", tone: "cortex", col: 1, row: 0,
      what: "The notebook calls the cortex_training SDK with the records and a GPU type. No pool, no container.",
    },
    {
      id: "c-train", label: "Managed training", sub: "Snowflake's GPUs and loop", icon: "train", tone: "cortex", col: 2, row: 0,
      what: "Snowflake runs the training loop on its own GPUs and trains a LoRA add-on.",
      why: "Fastest path: no training code, packages or hardware to manage.",
      facts: [["GPU", "H200, B200 or B300, chosen per job"], ["Method", "LoRA rank 32"]],
    },
    {
      id: "c-model", label: "Checkpoint", sub: "stays inside Snowflake", icon: "checkpoint", tone: "cortex", col: 3, row: 0,
      what: "The tuned model is a checkpoint inside Snowflake, used by later managed jobs.",
    },
    {
      id: "u-start", label: "ML Job", sub: "your code, your pool", icon: "job", tone: "custom", col: 1, row: 2,
      what: "The notebook submits your jobs/ folder with Snowflake ML Jobs to a compute pool you own.",
    },
    {
      id: "u-train", label: "Your training code", sub: "QLoRA on your GPU", icon: "train", tone: "custom", col: 2, row: 2,
      what: "Your own train.py loads the base model in 4 bits and trains a LoRA add-on (QLoRA).",
      why: "Full control: any model you can stage, any method, any package, any GPU pool.",
      facts: [["GPU", "your pool (here 1 x A10G, 24 GB)"], ["Method", "QLoRA: 4-bit base, LoRA rank 16"]],
    },
    {
      id: "u-model", label: "Adapter files", sub: "on your stage", icon: "adapter", tone: "custom", col: 3, row: 2,
      what: "The tuned add-on is two files on your stage that you own and can move anywhere.",
    },
    {
      id: "score", label: "Same exact scorer", sub: "108 validation questions", icon: "score", tone: "shared", col: 4, row: 1,
      what: "Both designs answer the same 108 validation questions and are scored the same strict way.",
      facts: [["Counts as right", "the returned passages match the answer key exactly"]],
    },
    {
      id: "c-result", label: `${cortex.after.exact} / 108`, sub: `best Cortex: ${cortex.label}`, icon: "result", tone: "cortex", col: 5, row: 0,
      what: `The best Cortex Training trial (trial ${cortex.number}, ${cortex.label}) got ${cortex.after.exact} of 108 right after training, up from ${cortex.before.exact}.`,
      facts: [["Time", formatMinutes(cortex.minutes)], ["Cost", `about ${cortex.credits} ${cortex.creditType}`]],
    },
    {
      id: "u-result", label: `${custom.after.exact} / 108`, sub: `best Custom: ${custom.label}`, icon: "result", tone: "custom", col: 5, row: 2,
      what: `The best Custom Training trial (trial ${custom.number}, ${custom.label}) got ${custom.after.exact} of 108 right after training, up from ${custom.before.exact}.`,
      facts: [["Time", formatMinutes(custom.minutes)], ["Cost", `${custom.credits} ${custom.creditType}`]],
    },
  ],
  links: [
    { from: "data", to: "c-start" },
    { from: "c-start", to: "c-train" },
    { from: "c-train", to: "c-model" },
    { from: "c-model", to: "score" },
    { from: "data", to: "u-start" },
    { from: "u-start", to: "u-train" },
    { from: "u-train", to: "u-model" },
    { from: "u-model", to: "score" },
    { from: "score", to: "c-result" },
    { from: "score", to: "u-result" },
  ],
  highlights: [],
};
