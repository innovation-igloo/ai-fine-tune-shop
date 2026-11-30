"use client";

import Link from "next/link";
import { motion } from "motion/react";
import {
  ArrowRight, Ban, Cloud, Database, FileJson, FlaskConical, Gauge, Lock, MessageSquareText, Puzzle, Repeat, Scale, ScrollText,
  ShieldCheck, Sparkles, Target, Timer, Wrench, type LucideIcon,
} from "lucide-react";
import { OverviewTabs } from "@/components/overview-tabs";
import { PageHeader } from "@/components/page-header";
import { Badge, Card } from "@/components/ui/card";
import { CodeBlock } from "@/components/ui/code-block";
import { TRIALS } from "@/content/trials";
import { cn } from "@/lib/utils";

const trial = (number: number) => TRIALS.find((item) => item.number === number)!;
const [t3, t4, t5, t6, t7] = [3, 4, 5, 6, 7].map(trial);

function Section({ title, lead, children }: { title: string; lead?: string; children: React.ReactNode }) {
  return (
    <section className="mt-12 first:mt-0">
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {lead && <p className="mt-1.5 max-w-3xl text-base text-muted">{lead}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Tile({ icon: Icon, tone, title, children }: { icon: LucideIcon; tone: string; title: string; children: React.ReactNode }) {
  return (
    <div className={cn(tone, "flex gap-3.5 rounded-2xl border border-line bg-surface p-4")}>
      <span className="tone-gradient grid size-10 shrink-0 place-items-center rounded-xl text-white"><Icon className="size-5" aria-hidden /></span>
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        <div className="mt-0.5 text-[15px] leading-relaxed text-muted">{children}</div>
      </div>
    </div>
  );
}

const SAME: [LucideIcon, string, string][] = [
  [Database, "Training records", "the same 423 prompt and answer pairs"],
  [MessageSquareText, "Prompts", "the same instructions, contract and question"],
  [Target, "Questions and scorer", "the same 108 validation questions, scored the same strict way"],
  [Gauge, "Answering", "greedy decoding, up to 512 tokens, raw text kept"],
];
const CHANGES: [string, string, string][] = [
  ["Who runs training", "Snowflake", "your train.py"],
  ["GPUs", "H200, no pool", "1 x A10G pool you own"],
  ["Method", "LoRA rank 32", "QLoRA: 4-bit base, rank 16"],
  ["Trained result", "checkpoint in Snowflake", "adapter files on your stage"],
  ["Billing", "AI credits per GPU-hour", "compute credits while the pool runs"],
];
const MEASURED: [LucideIcon, string, string][] = [
  [Target, "Exact matches", "out of 108, before and after training"],
  [ScrollText, "With a passage", "52 questions where the contract has the answer"],
  [Ban, "No passage", "56 questions where the right answer is an empty list"],
  [Timer, "Time and credits", "per trial, from step times and usage"],
];

const RULES: [LucideIcon, string, string][] = [
  [Lock, "Validation picks, test waits", "Settings are chosen on the 108 validation questions. The test split is used once, at the end, with settings frozen."],
  [Repeat, "One notebook per trial", "Every trial runs the same five steps. Only the Trial settings cell changes, so trials compare."],
  [ShieldCheck, "Off until switched on", "GPU steps and the AI judge stay off until you set EXECUTE_REMOTE or EXECUTE_JUDGE to True."],
  [Ban, "No repairs, no trimming", "Answers are scored exactly as the model wrote them. Inputs that do not fit fail loudly instead of being cut."],
  [FlaskConical, "Before and after", "The base model answers the same questions first, so the score shows what training added."],
];

export function TemplateGuide() {
  const findings: { tone: string; icon: LucideIcon; title: string; body: string }[] = [
    { tone: "tone-cortex", icon: Sparkles, title: "Training does the heavy lifting", body: `Qwen3 0.6B went from ${t3.before.exact} to ${t3.after.exact} of 108 after one pass on the training records.` },
    { tone: "tone-cortex", icon: Gauge, title: "A bigger model helped a little", body: `On Cortex Training: 0.6B scored ${t3.after.exact}, 1.7B ${t4.after.exact}, 8B ${t6.after.exact}. Most of the gain came from training, not size.` },
    { tone: "tone-shared", icon: Scale, title: "Balancing the data backfired", body: `Dropping some no-passage records found ${t5.after.passage - t3.after.passage} more passages but missed ${t3.after.noPassage - t5.after.noPassage} more empty answers: ${t5.after.exact} overall.` },
    { tone: "tone-custom", icon: Wrench, title: "Your own code on a small GPU kept up", body: `QLoRA on one A10G scored ${t7.after.exact}, with every no-passage question right (${t7.after.noPassage} of ${t7.after.noPassageQuestions}). It took about 2 h 24 min.` },
    { tone: "tone-neutral", icon: ScrollText, title: "Finding passages is still the hard part", body: `The best passage score is ${Math.max(...TRIALS.map((item) => item.after.passage))} of 52. That is where the next trials should focus.` },
  ];

  return (
    <div className="w-full">
      <OverviewTabs />
      <PageHeader tone="tone-cortex"
        title={<>A template for fine-tuning an LLM <span className="tone-cortex tone-text">in Snowflake</span></>}
        lead="It runs one experiment two ways, so you can see what each design gives you and costs you. Then you can swap in your own task and reuse the whole setup." />

      <Section title="What this template tests">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-3xl bg-[linear-gradient(120deg,var(--cortex-b),var(--cortex-a)_55%,var(--custom-a))] p-7 text-white shadow-lg sm:p-9">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/80">The question</p>
          <p className="mt-2 max-w-4xl text-2xl font-semibold leading-snug sm:text-3xl">
            Should you let Snowflake run fine-tuning for you, or run your own training code on your own GPUs?
          </p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-medium"><Cloud className="size-4" aria-hidden />Cortex Training</span>
            <span className="text-sm text-white/70">or</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-medium"><Wrench className="size-4" aria-hidden />Custom Training (ML Jobs)</span>
          </div>
        </motion.div>

        <div className="mt-5 grid gap-5 xl:grid-cols-3 [&>*]:min-w-0">
          <Card tone="shared" pad="lg">
            <Badge tone="shared">Held the same</Badge>
            <div className="mt-4 space-y-3">{SAME.map(([icon, title, body]) => <Tile key={title} icon={icon} tone="tone-shared" title={title}>{body}</Tile>)}</div>
          </Card>
          <Card pad="lg">
            <Badge>What changes</Badge>
            <table className="mt-4 w-full text-left text-[15px]">
              <thead>
                <tr className="text-sm">
                  <th className="pb-2 font-medium text-muted" />
                  <th className="tone-cortex pb-2"><span className="tone-ink font-semibold">Cortex</span></th>
                  <th className="tone-custom pb-2"><span className="tone-ink font-semibold">Custom</span></th>
                </tr>
              </thead>
              <tbody>
                {CHANGES.map(([part, cortex, custom]) => (
                  <tr key={part} className="border-t border-line align-top">
                    <td className="py-2.5 pr-3 font-medium">{part}</td>
                    <td className="py-2.5 pr-3 text-muted">{cortex}</td>
                    <td className="py-2.5 text-muted">{custom}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card pad="lg">
            <Badge>What we measure</Badge>
            <div className="mt-4 space-y-3">{MEASURED.map(([icon, title, body]) => <Tile key={title} icon={icon} tone="tone-neutral" title={title}>{body}</Tile>)}</div>
          </Card>
        </div>
      </Section>

      <Section title="The test task" lead="Contract review from CUAD: given a contract and a question, return the exact passages that answer it, or an empty list when there are none.">
        <div className="grid items-stretch gap-4 lg:grid-cols-[1fr_auto_1fr] [&>*]:min-w-0">
          <Card pad="lg">
            <Badge>Prompt</Badge>
            <p className="mt-3 text-[15px] leading-relaxed">
              Find the exact passages answering the review question in the supplied contract. Return JSON with the keys
              <code className="mx-1 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[13px]">category</code>and
              <code className="mx-1 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[13px]">spans</code>, or [] if there is no answer.
            </p>
            <div className="mt-3 rounded-xl bg-surface-2 p-3 text-sm text-muted">
              <p><span className="font-semibold text-ink">Category:</span> Governing Law</p>
              <p className="mt-1"><span className="font-semibold text-ink">Contract:</span> the full contract text, up to 30,000 characters</p>
            </div>
          </Card>
          <div className="flex items-center justify-center text-muted"><ArrowRight className="size-7 rotate-90 lg:rotate-0" aria-hidden /></div>
          <Card pad="lg">
            <Badge>Expected answer</Badge>
            <pre className="mt-3 overflow-x-auto rounded-xl bg-bg p-4 font-mono text-[13px] leading-relaxed">{`{"category": "Governing Law",
 "spans": ["<exact sentence copied from the contract>"]}`}</pre>
            <p className="mt-3 text-sm text-muted">Right only if the passages match the answer key exactly. A paraphrase, or an extra or missing sentence, counts as wrong.</p>
          </Card>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[["3", "question types", "Governing Law, Anti-Assignment, Termination For Convenience"], ["423", "training records", "from 141 contracts"], ["108", "validation questions", "from 36 contracts, used to pick settings"], ["183", "test questions", "from 61 contracts, kept for the end"]].map(([value, label, note]) => (
            <div key={label} className="tone-cortex tone-soft tone-border rounded-2xl border p-4">
              <p><span className="tone-ink text-3xl font-bold">{value}</span> <span className="font-medium">{label}</span></p>
              <p className="mt-1 text-sm text-muted">{note}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Rules that keep it fair">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {RULES.map(([icon, title, body]) => <Tile key={title} icon={icon} tone="tone-cortex" title={title}>{body}</Tile>)}
        </div>
      </Section>

      <Section title="What the trials found" lead="Five trials on the validation questions so far. The test split has not been used.">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {findings.map((item, index) => (
            <motion.div key={item.title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }}
              className={cn(item.tone, "tone-soft tone-border rounded-2xl border p-5")}>
              <span className="tone-gradient grid size-10 place-items-center rounded-xl text-white"><item.icon className="size-5" aria-hidden /></span>
              <p className="mt-3 text-lg font-semibold leading-snug">{item.title}</p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{item.body}</p>
            </motion.div>
          ))}
          <Link href="/designs" className="group flex flex-col justify-center rounded-2xl border border-dashed border-line p-5 hover:bg-surface">
            <p className="text-lg font-semibold">See the two designs</p>
            <p className="mt-1.5 text-[15px] text-muted">How each one works, who does what, and the best result from each.</p>
            <ArrowRight className="mt-3 size-5 text-muted transition-transform group-hover:translate-x-1" aria-hidden />
          </Link>
        </div>
      </Section>

      <Section title="Run it yourself" lead="Everything runs from the repo folder with your own Snowflake CLI connection. No account names or credentials live in the repo.">
        <ol className="space-y-4">
          {[
            { title: "Get the code and point it at your account", code: "git clone https://github.com/innovation-igloo/ai-fine-tune-shop.git\ncd ai-fine-tune-shop\nexport SNOWFLAKE_CONNECTION_NAME=<your-connection>" },
            { title: "Prepare the data on your machine", code: "make -C use-cases/cuad env prepare\nuv run --frozen --project use-cases/cuad python use-cases/cuad/load_data.py prepare \\\n  --limit-per-split 0 --max-context-chars 30000 --output-dir use-cases/cuad/data/prepared-30k" },
            { title: "Set up one track (or both)", code: "# Cortex Training: one schema, no GPUs to manage\nmake -C cortex-training env\nsnow sql --connection <your-connection> -f cortex-training/sql/00_setup.sql\n\n# Custom Training: schema, stage, GPU pool and PyPI access, then stage the base model once\nmake -C custom-training env\nsnow sql --connection <your-connection> -f custom-training/sql/00_setup.sql\ncustom-training/.venv/bin/python custom-training/stage_model.py qwen3-4b-instruct-2507" },
            { title: "Run a trial from the notebook", code: "# open <track>/notebooks/01_train_evaluate.ipynb with that track's .venv kernel\n# 1. change the Trial settings cell (TRIAL, MODEL, PASSES, ...)\n# 2. set EXECUTE_REMOTE = True when you are ready to use GPUs\n# 3. run every cell from top to bottom" },
            { title: "Read the scores", code: "<track>/outputs/<TRIAL>-<time>/baseline-exact/metrics.json   # before training\n<track>/outputs/<TRIAL>-<time>/tuned-exact/metrics.json      # after training" },
          ].map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <span className="tone-cortex tone-gradient grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold text-white">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="pt-1.5 text-lg font-semibold">{step.title}</p>
                <CodeBlock code={step.code} />
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-muted">GPU steps cost credits: Cortex Training bills AI credits per GPU-hour while a job runs; Custom Training bills compute credits while the pool runs, including startup and a 5 minute idle wait.</p>
      </Section>

      <Section title="Bring your own task" lead="The training code never looks inside the prompt. Swap the use-case folder and both tracks train on your task with no other changes.">
        <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
          <Card tone="shared" pad="lg">
            <div className="flex items-center gap-2.5"><Puzzle className="tone-ink size-5" aria-hidden /><p className="text-lg font-semibold">Swap: your <code className="font-mono text-base">use-cases/&lt;task&gt;/</code> folder</p></div>
            <ul className="mt-4 space-y-4 text-[15px]">
              <li>
                <p className="font-semibold">Records, one JSON object per line</p>
                <CodeBlock code={'{"example_id": "q-001", "split": "train", "prompt": "...", "completion": "..."}\n{"example_id": "q-201", "split": "validation", "prompt": "...", "completion": "..."}'} />
                <p className="mt-2 text-muted">split is train, validation or test. Only train completions are sent for training; answer jobs get the prompt alone.</p>
              </li>
              <li><p className="font-semibold"><code className="font-mono">load_data.validate_bundle(folder)</code></p><p className="text-muted">Checks a prepared folder and returns its documents, examples and manifest. Both notebooks call it in step 1.</p></li>
              <li><p className="font-semibold"><code className="font-mono">score.py</code></p><p className="text-muted">Your scorer, run as <code className="font-mono text-[13px]">--prepared-dir --predictions --split --output-dir</code>. It writes metrics.json and the scored rows.</p></li>
              <li><p className="font-semibold"><code className="font-mono">judge.run_judge(...)</code> <span className="font-normal text-muted">(optional)</span></p><p className="text-muted">A second, AI-graded report. Off unless EXECUTE_JUDGE is True.</p></li>
            </ul>
          </Card>
          <Card pad="lg">
            <div className="flex items-center gap-2.5"><FileJson className="size-5 text-muted" aria-hidden /><p className="text-lg font-semibold">Keep: everything else</p></div>
            <div className="mt-4 space-y-3">
              <Tile icon={Cloud} tone="tone-cortex" title="cortex-training/run.py">train and predict on prompt and completion text, with answer-only loss</Tile>
              <Tile icon={Wrench} tone="tone-custom" title="custom-training/jobs/train.py">the same contract as a QLoRA job on your pool</Tile>
              <Tile icon={Repeat} tone="tone-neutral" title="Both notebooks">the same five steps; point USE_CASE, TRAIN_DATA and EVAL_DATA at your folder</Tile>
            </div>
            <p className="mt-4 text-sm text-muted">One limit to plan for: every prompt plus its answer must fit 8,192 tokens, and every prompt must leave room for a 512 token answer. Step 1 checks this before any GPU starts.</p>
          </Card>
        </div>
      </Section>
    </div>
  );
}
