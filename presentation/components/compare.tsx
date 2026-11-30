"use client";

import { motion } from "motion/react";
import { AlertTriangle, Cloud, Wrench } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge, Card } from "@/components/ui/card";
import { formatMinutes, formatRate, TRIALS, type Trial } from "@/content/trials";
import { cn } from "@/lib/utils";

const CATEGORIES = ["Governing Law", "Anti-Assignment", "Termination For Convenience"];
const TRACK_NAME = { cortex: "Cortex Training", custom: "Custom Training" } as const;

// Each row: [topic, Cortex Training, Custom Training].
const SIDE_BY_SIDE: { group: string; rows: [string, string, string][] }[] = [
  { group: "How it runs", rows: [
    ["Who runs training", "Snowflake, as a managed service", "Your train.py, as a Snowflake ML Job"],
    ["How you start it", "cortex_training SDK calls", "submit_directory from the notebook"],
    ["GPUs", "H200, B200 or B300; 1 to 8 per job", "Whatever pool you create (here 1 x A10G, 24 GB)"],
    ["Method", "LoRA rank 32 on the full-precision model", "QLoRA: 4-bit base model, LoRA rank 16"],
  ] },
  { group: "What you manage", rows: [
    ["Setup", "One schema", "Schema, stage, GPU pool and a PyPI integration"],
    ["Packages", "None", "jobs/requirements.txt (never pin torch)"],
    ["Base model", "Picked from the Snowflake catalog", "Any model you can stage (downloaded once)"],
    ["Trained result", "A checkpoint inside Snowflake", "Adapter files on your stage that you own"],
  ] },
  { group: "Cost and speed", rows: [
    ["Billing", "AI credits per GPU-hour while a job runs", "Compute credits while the pool runs, including startup and idle wait"],
    ["Rate", "4.80 AI credits per H200 hour", "0.57 credits per GPU_NV_S hour"],
    ["Best trial time", "about 28 min (Qwen3 8B, 1 x H200)", "about 2 h 24 min (Qwen3 4B, 1 x A10G)"],
  ] },
];

function Bar({ value, total, tone, faded }: { value: number; total: number; tone: Trial["track"]; faded?: boolean }) {
  return (
    <div className="relative h-3.5 flex-1 overflow-hidden rounded-full bg-surface-2">
      <motion.div initial={{ width: 0 }} animate={{ width: `${(value / total) * 100}%` }} transition={{ duration: 0.7, ease: "easeOut" }}
        className={cn(`tone-${tone} tone-gradient absolute inset-y-0 left-0 rounded-full`, faded && "opacity-35")} />
    </div>
  );
}

// Green when most are right, amber in the middle, red when most are wrong.
function heat(value: number, total: number) {
  const share = total ? value / total : 0;
  if (share >= 0.8) return "bg-[#36b37e]/15 text-[#1f7a52] dark:text-[#6fe0ae]";
  if (share >= 0.5) return "bg-[#ffab00]/15 text-[#9a6400] dark:text-[#ffcb66]";
  return "bg-[#de350b]/12 text-[#b42d0b] dark:text-[#ff8f73]";
}

function Section({ title, lead, children }: { title: string; lead?: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {lead && <p className="mt-1.5 max-w-3xl text-base text-muted">{lead}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function Compare() {
  return (
    <div className="w-full">
      <PageHeader tone="tone-cortex"
        title={<>Cortex Training <span className="text-muted">vs</span> <span className="tone-custom tone-text">Custom Training</span></>}
        lead="Every difference between the two designs, then every trial so far on the same 108 validation questions." />

      <Card pad="md" className="overflow-x-auto p-0">
        <table className="w-full min-w-[560px] text-left">
          <thead>
            <tr className="border-b border-line">
              <th className="w-[20%] px-5 py-4" />
              <th className="tone-cortex px-5 py-4"><span className="tone-ink inline-flex items-center gap-2 text-base font-semibold"><Cloud className="size-5" aria-hidden />Cortex Training</span></th>
              <th className="tone-custom px-5 py-4"><span className="tone-ink inline-flex items-center gap-2 text-base font-semibold"><Wrench className="size-5" aria-hidden />Custom Training</span></th>
            </tr>
          </thead>
          {SIDE_BY_SIDE.map(({ group, rows }) => (
            <tbody key={group}>
              <tr><td colSpan={3} className="bg-surface-2 px-5 py-2 text-xs font-bold uppercase tracking-[0.16em] text-muted">{group}</td></tr>
              {rows.map(([topic, cortex, custom]) => (
                <tr key={topic} className="border-t border-line align-top text-[15px]">
                  <td className="px-5 py-3.5 font-medium">{topic}</td>
                  <td className="px-5 py-3.5 text-muted">{cortex}</td>
                  <td className="px-5 py-3.5 text-muted">{custom}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </Card>

      <Section title="Every trial, before and after training" lead="Exact matches out of 108. The faded bar is the untrained base model; the solid bar is after training.">
        <Card pad="lg" className="space-y-5">
          {TRIALS.map((trial) => (
            <div key={trial.id} className="grid gap-3 md:grid-cols-[260px_1fr] md:items-center">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-muted">Trial {trial.number}</span>
                  <Badge tone={trial.track}>{trial.track === "cortex" ? "Cortex" : "Custom"}</Badge>
                </div>
                <p className="mt-0.5 font-semibold">{trial.label}</p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-3"><span className="w-14 text-right text-sm text-muted">before</span><Bar value={trial.before.exact} total={108} tone={trial.track} faded /><span className="w-10 text-sm text-muted">{trial.before.exact}</span></div>
                <div className="flex items-center gap-3"><span className="w-14 text-right text-sm font-medium">after</span><Bar value={trial.after.exact} total={108} tone={trial.track} /><span className={`tone-${trial.track} tone-ink w-10 text-lg font-bold`}>{trial.after.exact}</span></div>
              </div>
            </div>
          ))}
        </Card>
      </Section>

      <Section title="Where the points come from" lead="52 questions have a passage to find; 56 have none, so the right answer is an empty list. Finding passages is the harder half.">
        <div className="grid gap-5 lg:grid-cols-2">
          {([["With a passage", "passage", "passageQuestions"], ["No passage", "noPassage", "noPassageQuestions"]] as const).map(([title, key, totalKey]) => (
            <Card key={key} pad="lg">
              <p className="text-lg font-semibold">{title} <span className="text-base font-normal text-muted">(after training)</span></p>
              <div className="mt-4 space-y-3">
                {TRIALS.map((trial) => (
                  <div key={trial.id} className="flex items-center gap-3">
                    <span className="w-28 shrink-0 truncate text-sm text-muted" title={trial.label}>T{trial.number} {trial.label.replace("Qwen3 ", "")}</span>
                    <Bar value={trial.after[key]} total={trial.after[totalKey]} tone={trial.track} />
                    <span className="w-16 shrink-0 text-right text-sm font-semibold">{trial.after[key]} / {trial.after[totalKey]}</span>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </Section>

      <Section title="By question type" lead="After training. Each cell is right answers out of questions of that kind.">
        <Card pad="md" className="overflow-x-auto p-0">
          <table className="w-full min-w-[820px] text-left text-[15px]">
            <thead>
              <tr className="border-b border-line text-sm text-muted">
                <th rowSpan={2} className="px-5 py-3 font-semibold">Trial</th>
                {CATEGORIES.map((category) => <th key={category} colSpan={2} className="border-l border-line px-4 pt-3 text-center font-semibold text-ink">{category}</th>)}
              </tr>
              <tr className="border-b border-line text-xs text-muted">
                {CATEGORIES.flatMap((category) => [
                  <th key={`${category}-p`} className="border-l border-line px-4 pb-2.5 pt-1 text-center font-medium">passage</th>,
                  <th key={`${category}-n`} className="px-4 pb-2.5 pt-1 text-center font-medium">none</th>,
                ])}
              </tr>
            </thead>
            <tbody>
              {TRIALS.map((trial) => (
                <tr key={trial.id} className="border-t border-line">
                  <td className="whitespace-nowrap px-5 py-3"><span className="font-semibold">T{trial.number}</span> <span className="text-muted">{trial.label}</span></td>
                  {CATEGORIES.flatMap((category) => {
                    const cell = trial.after.byCategory[category];
                    return [
                      <td key={`${category}-p`} className="border-l border-line px-2 py-2 text-center"><span className={cn("inline-block min-w-16 rounded-lg px-2 py-1 font-semibold", heat(cell.passage, cell.passageQuestions))}>{cell.passage}/{cell.passageQuestions}</span></td>,
                      <td key={`${category}-n`} className="px-2 py-2 text-center"><span className={cn("inline-block min-w-16 rounded-lg px-2 py-1 font-semibold", heat(cell.noPassage, cell.noPassageQuestions))}>{cell.noPassage}/{cell.noPassageQuestions}</span></td>,
                    ];
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <p className="mt-3 text-sm text-muted">Termination For Convenience passages are the weak spot for every trial: the best is {Math.max(...TRIALS.map((trial) => trial.after.byCategory["Termination For Convenience"].passage))} of 10.</p>
      </Section>

      <Section title="Every setting and number">
        <Card pad="md" className="overflow-x-auto p-0">
          <table className="w-full min-w-[1100px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-muted">
                {["Trial", "Track", "Model", "Method", "Data", "Passes", "Steps", "Learning rate", "Per step", "Compute", "Time", "Credits", "Valid JSON", "Precision", "Recall", "F1"].map((head) => (
                  <th key={head} className="whitespace-nowrap px-4 py-3 font-semibold">{head}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TRIALS.map((trial) => (
                <tr key={trial.id} className="border-t border-line align-top">
                  <td className="px-4 py-3 font-semibold">T{trial.number}</td>
                  <td className="whitespace-nowrap px-4 py-3"><Badge tone={trial.track}>{TRACK_NAME[trial.track]}</Badge></td>
                  <td className="whitespace-nowrap px-4 py-3">{trial.model}</td>
                  <td className="whitespace-nowrap px-4 py-3">{trial.method}</td>
                  <td className="px-4 py-3">{trial.trainSelection}</td>
                  <td className="px-4 py-3">{trial.passes}</td>
                  <td className="px-4 py-3">{trial.steps}</td>
                  <td className="px-4 py-3">{formatRate(trial.learningRate)}</td>
                  <td className="px-4 py-3">{trial.batchSize}</td>
                  <td className="px-4 py-3">{trial.compute}</td>
                  <td className="whitespace-nowrap px-4 py-3">{trial.minutes === null ? "not recorded" : formatMinutes(trial.minutes).replace("about ", "~")}</td>
                  <td className="px-4 py-3">{trial.credits === null ? "not recorded" : `${trial.credits} ${trial.creditType}`}</td>
                  <td className="px-4 py-3">{trial.after.validFormat}/108</td>
                  <td className="px-4 py-3">{trial.after.precision.toFixed(2)}</td>
                  <td className="px-4 py-3">{trial.after.recall.toFixed(2)}</td>
                  <td className="px-4 py-3 font-semibold">{trial.after.f1.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <p className="mt-3 text-sm text-muted">Precision, recall and F1 count individual passages after training: how many returned passages were in the answer key, and how many key passages were found.</p>
      </Section>

      <Section title="Read these numbers carefully">
        <Card tone="shared" pad="lg" className="tone-soft">
          <ul className="space-y-3 text-[15px]">
            {[
              "It is not a straight race. The best trial in each design used a different model (Qwen3 8B against Qwen3 4B Instruct), a different method and different settings.",
              "The credits are different kinds. Cortex Training bills AI credits; Custom Training bills compute credits for the pool. Compare them only with your own contract rates.",
              "Trial 6 cost is an estimate from notebook step times. Trial 7 is metered from account usage and includes pool startup and idle time. Trials 3 to 5 did not record cost.",
              "All scores are on the 108 validation questions used to pick settings. The 183 test questions are kept for one final run once settings are frozen.",
            ].map((text) => (
              <li key={text} className="flex gap-3"><AlertTriangle className="tone-ink mt-0.5 size-5 shrink-0" aria-hidden /><span>{text}</span></li>
            ))}
          </ul>
        </Card>
      </Section>
    </div>
  );
}
