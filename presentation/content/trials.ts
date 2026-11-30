import data from "@/data/trials.json";

export type Scores = {
  exact: number; questions: number;
  passage: number; passageQuestions: number;
  noPassage: number; noPassageQuestions: number;
  validFormat: number; keyPassagesFound: number; keyPassages: number;
  passagesNotInKey: number; notInContract: number;
  precision: number; recall: number; f1: number;
  byCategory: Record<string, { passage: number; passageQuestions: number; noPassage: number; noPassageQuestions: number }>;
};

export type Trial = {
  id: string; number: number; track: "cortex" | "custom"; label: string; model: string; method: string;
  trainSelection: string; passes: number; steps: number; learningRate: number; batchSize: number;
  compute: string; minutes: number | null; credits: number | null; creditType: string | null;
  before: Scores; after: Scores;
};

export const TRIALS = data.trials as Trial[];

export function bestTrial(track: Trial["track"]) {
  return TRIALS.filter((trial) => trial.track === track).reduce((best, trial) => (trial.after.exact > best.after.exact ? trial : best));
}

export function formatMinutes(minutes: number | null) {
  if (minutes === null) return "not recorded";
  if (minutes < 60) return `about ${Math.round(minutes)} min`;
  return `about ${Math.floor(minutes / 60)} h ${Math.round(minutes % 60)} min`;
}

export function formatRate(rate: number) {
  return rate.toExponential();
}
