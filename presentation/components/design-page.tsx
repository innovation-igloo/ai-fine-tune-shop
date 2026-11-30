"use client";

import { motion } from "motion/react";
import { PageHeader } from "@/components/page-header";
import { FlowCanvas } from "@/components/flow/flow-canvas";
import { Card } from "@/components/ui/card";
import type { FlowDesign } from "@/content/types";

export function DesignPage({ design, eyebrow, tone }: { design: FlowDesign; eyebrow: string; tone: "cortex" | "custom" }) {
  return (
    <div className="w-full">
      <PageHeader eyebrow={eyebrow} tone={`tone-${tone}`} title={<span className={`tone-${tone} tone-text`}>{design.title}</span>} lead={design.summary} />
      <FlowCanvas design={design} />
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {design.highlights.map((item, index) => (
          <motion.div key={item.title} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.06 }}>
            <Card tone={tone} className="tone-soft h-full">
              <h3 className="font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{item.body}</p>
            </Card>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
