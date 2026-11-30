"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, Cloud, Database, ListChecks, Target, User, Wrench, type LucideIcon } from "lucide-react";
import { FlowCanvas } from "@/components/flow/flow-canvas";
import { PageHeader } from "@/components/page-header";
import { OverviewTabs } from "@/components/overview-tabs";
import { Badge, Card } from "@/components/ui/card";
import { overview } from "@/content/overview-flow";
import { bestTrial, formatMinutes } from "@/content/trials";
import { cn } from "@/lib/utils";

const cortex = bestTrial("cortex");
const custom = bestTrial("custom");

const TRACKS: {
  tone: "cortex" | "custom"; href: string; icon: LucideIcon; name: string; who: string; line: string;
  points: string[];
}[] = [
  {
    tone: "cortex", href: "/cortex-training", icon: Cloud, name: "Cortex Training", who: "Snowflake runs training",
    line: "Send training records and a few settings. Snowflake runs the GPUs, the training loop and the checkpoints.",
    points: [
      "No training code to write",
      "No compute pool to run",
      "The tuned model stays in Snowflake",
      "Python SDK calls from your notebook",
      "LoRA rank 32 on the full-precision model",
      "H200, B200 or B300 GPUs, picked per job",
    ],
  },
  {
    tone: "custom", href: "/custom-training", icon: Wrench, name: "Custom Training", who: "Your code runs training",
    line: "Your own train.py runs on a GPU pool you own, submitted with Snowflake ML Jobs inside your account.",
    points: [
      "Any model you can put on a stage",
      "Any training method (here QLoRA)",
      "Adapter files you own and can move",
      "ML Jobs submit_directory from your notebook",
      "4-bit base model, LoRA rank 16",
      "One A10G (24 GB) in a pool you create",
    ],
  },
];

const SHARED: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Database, title: "Same training data", body: "423 prompt and answer pairs from real contracts" },
  { icon: ListChecks, title: "Same questions", body: "108 validation questions, test kept for the end" },
  { icon: Target, title: "Same strict scorer", body: "right only when the passages match exactly" },
];

// Who owns each part. "snowflake" or "you" drives the chip color.
const DUTIES: { part: string; cortex: ["snowflake" | "you", string]; custom: ["snowflake" | "you", string] }[] = [
  { part: "GPUs", cortex: ["snowflake", "Snowflake's, chosen per job"], custom: ["you", "a compute pool you create"] },
  { part: "Training code", cortex: ["snowflake", "built into the service"], custom: ["you", "your train.py"] },
  { part: "Packages", cortex: ["snowflake", "nothing to install"], custom: ["you", "requirements.txt from PyPI"] },
  { part: "Base model", cortex: ["snowflake", "picked from the catalog"], custom: ["you", "staged once from Hugging Face"] },
  { part: "Trained result", cortex: ["snowflake", "checkpoint inside Snowflake"], custom: ["you", "adapter files on your stage"] },
  { part: "Data prep and scoring", cortex: ["you", "your notebook"], custom: ["you", "your notebook"] },
];

function Owner({ who, text }: { who: "snowflake" | "you"; text: string }) {
  const Icon = who === "snowflake" ? Cloud : User;
  return (
    <div className="flex items-center gap-2.5">
      <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
        who === "snowflake" ? "bg-[var(--cortex-a)] text-white" : "tone-shared tone-soft tone-ink border tone-border")}>
        <Icon className="size-3.5" aria-hidden />{who === "snowflake" ? "Snowflake" : "You"}
      </span>
      <span className="text-sm text-muted">{text}</span>
    </div>
  );
}

export function Overview() {
  return (
    <div className="w-full">
      <OverviewTabs />
      <PageHeader tone="tone-cortex"
        title={<>Two ways to fine-tune an LLM <span className="tone-cortex tone-text">in Snowflake</span></>}
        lead="Same data, same questions, same scorer. The only difference is who runs training, and where." />

      <div className="grid gap-5 lg:grid-cols-2">
        {TRACKS.map((track, index) => (
          <motion.div key={track.tone} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.08 }}>
            <Link href={track.href} className="group block h-full">
              <Card tone={track.tone} pad="lg" className="relative h-full overflow-hidden transition-transform duration-200 group-hover:-translate-y-1 group-hover:tone-glow">
                <div className="tone-gradient absolute inset-x-0 top-0 h-1.5" />
                <div className="flex items-start gap-4">
                  <span className="tone-gradient grid size-14 shrink-0 place-items-center rounded-2xl text-white shadow-lg"><track.icon className="size-7" aria-hidden /></span>
                  <div className="min-w-0">
                    <Badge tone={track.tone}>{track.who}</Badge>
                    <h2 className="mt-2 text-2xl font-semibold tracking-tight">{track.name}</h2>
                  </div>
                  <ArrowRight className="tone-ink ml-auto size-5 shrink-0 transition-transform group-hover:translate-x-1" aria-hidden />
                </div>
                <p className="mt-4 text-base leading-relaxed text-muted">{track.line}</p>
                <ul className="mt-5 grid gap-2.5">
                  {track.points.map((point) => (
                    <li key={point} className="flex items-center gap-2.5 text-[15px]">
                      <span className="tone-gradient size-2 shrink-0 rounded-full" />{point}
                    </li>
                  ))}
                </ul>
                  <div className="tone-soft tone-border mt-5 flex flex-wrap items-baseline gap-x-6 gap-y-1 rounded-xl border px-4 py-3">
                    <span><span className="tone-ink text-2xl font-bold">{(track.tone === "cortex" ? cortex : custom).after.exact}</span><span className="text-muted"> / 108 right</span></span>
                    <span className="text-sm text-muted">best trial: {(track.tone === "cortex" ? cortex : custom).label}</span>
                  </div>
              </Card>
            </Link>
          </motion.div>
        ))}
      </div>

      <div className="tone-shared mt-5 grid gap-3 sm:grid-cols-3">
        {SHARED.map((item) => (
          <div key={item.title} className="tone-soft tone-border flex items-center gap-3 rounded-2xl border px-4 py-3.5">
            <span className="tone-gradient grid size-10 shrink-0 place-items-center rounded-xl text-white"><item.icon className="size-5" aria-hidden /></span>
            <div className="min-w-0">
              <p className="font-semibold">{item.title}</p>
              <p className="text-sm text-muted">{item.body}</p>
            </div>
          </div>
        ))}
      </div>

      <section className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">How the two designs fit together</h2>
        <p className="mb-4 mt-1 text-muted">Shared start, two different middles, shared finish. Click a box for details.</p>
        <FlowCanvas design={overview} />
      </section>
        <section className="mt-10">
          <h2 className="text-xl font-semibold tracking-tight">Who does what</h2>
          <p className="mb-4 mt-1 text-muted">The more you own, the more you control, and the more you set up.</p>
          <Card pad="md" className="overflow-x-auto p-0">
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="border-b border-line text-sm">
                  <th className="px-5 py-3.5 font-semibold text-muted">Part</th>
                  <th className="tone-cortex px-5 py-3.5"><span className="tone-ink font-semibold">Cortex Training</span></th>
                  <th className="tone-custom px-5 py-3.5"><span className="tone-ink font-semibold">Custom Training</span></th>
                </tr>
              </thead>
              <tbody>
                {DUTIES.map((row) => (
                  <tr key={row.part} className="border-b border-line last:border-0">
                    <td className="px-5 py-3.5 font-medium">{row.part}</td>
                    <td className="px-5 py-3.5"><Owner who={row.cortex[0]} text={row.cortex[1]} /></td>
                    <td className="px-5 py-3.5"><Owner who={row.custom[0]} text={row.custom[1]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
        <section className="mt-10">
          <h2 className="text-xl font-semibold tracking-tight">Best result from each design</h2>
          <p className="mb-4 mt-1 text-muted">Exact matches on the 108 validation questions, before and after training.</p>
          <div className="grid gap-5 lg:grid-cols-2">
            {[cortex, custom].map((trial) => (
              <Card key={trial.id} tone={trial.track} pad="lg">
                <div className="flex items-center justify-between gap-3">
                  <Badge tone={trial.track}>{trial.track === "cortex" ? "Cortex Training" : "Custom Training"}</Badge>
                  <span className="text-sm text-muted">Trial {trial.number}: {trial.label}</span>
                </div>
                <div className="mt-4 flex items-end gap-3">
                  <span className="tone-text text-6xl font-bold tracking-tight">{trial.after.exact}</span>
                  <span className="pb-2 text-lg text-muted">/ 108 right</span>
                  <span className="ml-auto pb-2 text-sm text-muted">before training: {trial.before.exact}</span>
                </div>
                <div className="relative mt-3 h-3 rounded-full bg-surface-2">
                  <motion.div className="tone-gradient absolute inset-y-0 left-0 rounded-full" initial={{ width: 0 }} animate={{ width: `${(trial.after.exact / 108) * 100}%` }} transition={{ duration: 0.8, ease: "easeOut" }} />
                  <span title={`Before training: ${trial.before.exact}`} className="absolute -inset-y-1 w-1 rounded-full bg-[var(--shared-b)] shadow" style={{ left: `calc(${(trial.before.exact / 108) * 100}% - 2px)` }} />
                </div>
                <p className="mt-1.5 text-xs text-muted"><span className="mr-1 inline-block size-2 rounded-full bg-[var(--shared-b)] align-middle" />orange tick = score before training</p>
                <dl className="mt-5 grid grid-cols-3 gap-3 text-sm">
                  <div><dt className="text-muted">With a passage</dt><dd className="mt-0.5 text-base font-semibold">{trial.after.passage} of {trial.after.passageQuestions}</dd></div>
                  <div><dt className="text-muted">No passage</dt><dd className="mt-0.5 text-base font-semibold">{trial.after.noPassage} of {trial.after.noPassageQuestions}</dd></div>
                  <div><dt className="text-muted">Time</dt><dd className="mt-0.5 whitespace-nowrap text-base font-semibold">{formatMinutes(trial.minutes).replace("about ", "~")}</dd></div>
                </dl>
                <p className="mt-4 text-sm text-muted">{trial.compute}. Cost: {trial.track === "cortex" ? "about " : ""}{trial.credits} {trial.creditType}.</p>
              </Card>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted">
            Not a straight race: the two best trials used different models ({cortex.label} against {custom.label}), different settings, and different credit types.
            The Compare page lines up every trial.
          </p>
        </section>

    </div>
  );
}
