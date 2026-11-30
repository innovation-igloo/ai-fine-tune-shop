"use client";

import { Fragment } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { ICONS } from "@/components/flow/icons";
import type { FlowStep } from "@/content/types";
import { NODE_H, NODE_W } from "@/lib/flow-layout";
import { cn } from "@/lib/utils";

export type StepNodeType = Node<{ step: FlowStep; active: boolean; dimmed: boolean }, "step">;
export type LaneNodeType = Node<{ label: string; tone: string; width: number; height: number }, "lane">;

const SIDES = [
  ["top", Position.Top],
  ["right", Position.Right],
  ["bottom", Position.Bottom],
  ["left", Position.Left],
] as const;

export function StepNode({ data }: NodeProps<StepNodeType>) {
  const { step, active, dimmed } = data;
  const Icon = ICONS[step.icon];
  return (
    <div style={{ width: NODE_W, height: NODE_H }}
      className={cn(`tone-${step.tone} group flex items-center gap-3.5 rounded-2xl border bg-surface px-4 transition-all duration-200`,
        active ? "tone-border tone-glow -translate-y-0.5" : "border-line hover:tone-border hover:-translate-y-0.5 hover:shadow-lg",
        dimmed && "opacity-45")}>
      {SIDES.map(([id, position]) => (
        <Fragment key={id}>
          <Handle type="source" id={`s-${id}`} position={position} isConnectable={false} />
          <Handle type="target" id={`t-${id}`} position={position} isConnectable={false} />
        </Fragment>
      ))}
      <span className="tone-gradient grid size-12 shrink-0 place-items-center rounded-xl text-white shadow-md">
        <Icon className="size-6" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="line-clamp-2 block text-[16px] font-semibold leading-tight text-ink">{step.label}</span>
        <span className="mt-1 line-clamp-2 block text-[13.5px] leading-snug text-muted">{step.sub}</span>
      </span>
    </div>
  );
}

export function LaneNode({ data }: NodeProps<LaneNodeType>) {
  return (
    <div style={{ width: data.width, height: data.height }}
      className={cn(`tone-${data.tone} relative rounded-3xl border border-dashed`, data.tone === "neutral" ? "border-line bg-surface-2/40" : "tone-border tone-soft opacity-80")}>
      <span className="tone-ink absolute left-5 right-5 top-2.5 text-[12px] font-bold uppercase leading-tight tracking-[0.16em]">{data.label}</span>
    </div>
  );
}
