"use client";

import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { X } from "lucide-react";
import { ICONS } from "@/components/flow/icons";
import { Badge } from "@/components/ui/card";
import type { FlowStep } from "@/content/types";

const TONE_LABEL = { cortex: "Cortex Training", custom: "Custom Training", shared: "Shared by both", neutral: "Your notebook" } as const;

// What it is, why it matters, the key facts and the code. A drawer pinned to the window's
// right edge, so it stays in view however far the page is scrolled.
export function DetailPanel({ step, onClose }: { step: FlowStep; onClose: () => void }) {
  const Icon = ICONS[step.icon];
  return createPortal(
    <motion.aside key={step.id} initial={{ opacity: 0, x: 32 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 32 }} transition={{ duration: 0.22 }}
      aria-label={`${step.label} details`}
      className={`tone-${step.tone} fixed inset-x-3 bottom-3 z-50 max-h-[75vh] overflow-y-auto rounded-2xl border border-line bg-surface p-6 text-ink shadow-2xl sm:inset-x-auto sm:bottom-4 sm:right-4 sm:top-4 sm:max-h-none sm:w-[440px]`}>
      <div className="flex items-start gap-3.5">
        <span className="tone-gradient grid size-12 shrink-0 place-items-center rounded-xl text-white"><Icon className="size-6" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <Badge tone={step.tone === "neutral" ? "neutral" : step.tone}>{TONE_LABEL[step.tone]}</Badge>
          <h3 className="mt-1.5 text-xl font-semibold leading-tight">{step.label}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-ink"><X className="size-5" /></button>
      </div>
      <p className="mt-5 text-base leading-relaxed">{step.what}</p>
      {step.why && (
        <p className="tone-soft tone-border mt-4 rounded-xl border px-4 py-3 text-[15px] leading-relaxed"><span className="tone-ink font-semibold">Why: </span>{step.why}</p>
      )}
      {step.facts && (
        <dl className="mt-5 space-y-3">
          {step.facts.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[120px_1fr] gap-3 text-[15px]">
              <dt className="text-muted">{label}</dt>
              <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {step.code && (
        <pre className="mt-5 whitespace-pre-wrap rounded-xl border border-line bg-bg p-4 font-mono text-[13px] leading-relaxed [overflow-wrap:anywhere]"><code>{step.code}</code></pre>
      )}
    </motion.aside>,
    document.body,
  );
}
