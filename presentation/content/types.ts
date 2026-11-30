export type Tone = "cortex" | "custom" | "shared" | "neutral";

export type IconName =
  | "notebook" | "records" | "tokens" | "sdk" | "gpu" | "train" | "checkpoint" | "answer" | "score"
  | "judge" | "loop" | "save" | "cancel" | "billing" | "stage" | "pool" | "job" | "upload" | "packages"
  | "adapter" | "report" | "result";

// One box in a flow. `col` is its place along the flow; `row` picks its lane.
export interface FlowStep {
  id: string;
  label: string;
  sub: string;
  icon: IconName;
  tone: Tone;
  col: number;
  row: number;
  what: string;
  why?: string;
  facts?: [string, string][];
  code?: string;
}

export interface FlowLink {
  from: string;
  to: string;
  label?: string;
}

export interface FlowLane {
  row: number;
  label: string;
  tone: Tone;
}

export interface Highlight {
  title: string;
  body: string;
}

export interface FlowDesign {
  id: string;
  title: string;
  summary: string;
  lanes: FlowLane[];
  steps: FlowStep[];
  links: FlowLink[];
  highlights: Highlight[];
}
