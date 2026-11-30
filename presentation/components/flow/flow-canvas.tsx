"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Maximize2, Minimize2, MousePointerClick, MoveHorizontal } from "lucide-react";
import {
  Background, BackgroundVariant, Controls, MarkerType, ReactFlow, ReactFlowProvider, useReactFlow,
  type Edge, type NodeMouseHandler, type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { DetailPanel } from "@/components/flow/detail-panel";
import { LaneNode, StepNode, type LaneNodeType, type StepNodeType } from "@/components/flow/nodes";
import type { FlowDesign } from "@/content/types";
import { layoutAt, type FlowLayout } from "@/lib/flow-layout";
import { cn } from "@/lib/utils";

const NODE_TYPES: NodeTypes = { step: StepNode, lane: LaneNode };
const PAD = 18;
const TOP = 64; // room for the hint and full-screen button above the flow
const BOTTOM = 56; // room for the zoom buttons below the flow
const READABLE_ZOOM = 0.85; // never shrink text below this; switch to the vertical layout instead

type View = { layout: FlowLayout; x: number; y: number; zoom: number; height: number; overflowX: boolean; overflowY: boolean };

// Wide screens: lanes as rows, steps left to right. If that would not fit at a readable size,
// lanes become columns and steps run top to bottom, and the page scrolls instead.
function viewFor(design: FlowDesign, width: number, fullHeight?: number): View {
  const room = width - PAD * 2;
  const wide = layoutAt(design, "horizontal");
  const layout = wide.bounds.width * READABLE_ZOOM <= room ? wide : layoutAt(design, "vertical");
  const box = layout.bounds;
  let zoom = room / box.width;
  if (fullHeight) zoom = Math.min(zoom, (fullHeight - TOP - BOTTOM) / box.height);
  zoom = Math.min(fullHeight ? 1.3 : 1.15, Math.max(READABLE_ZOOM, zoom));
  const overflowX = box.width * zoom > room;
  const overflowY = fullHeight !== undefined && box.height * zoom > fullHeight - TOP - BOTTOM;
  const left = overflowX ? PAD : (width - box.width * zoom) / 2;
  const top = fullHeight && !overflowY ? Math.max(TOP, (fullHeight - box.height * zoom) / 2) : TOP;
  return { layout, x: left - box.x * zoom, y: top - box.y * zoom, zoom, height: TOP + box.height * zoom + BOTTOM, overflowX, overflowY };
}

function Canvas({ view, full }: { view: View; full: boolean }) {
  const { layout } = view;
  const { setViewport } = useReactFlow();
  const [selected, setSelected] = useState<string | null>(null);
  const selectedStep = layout.steps.find(({ step }) => step.id === selected)?.step;

  // Move the camera whenever the canvas size changes.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setViewport({ x: view.x, y: view.y, zoom: view.zoom }, { duration: 400 }));
    return () => cancelAnimationFrame(frame);
  }, [view.x, view.y, view.zoom, setViewport]);

  useEffect(() => {
    const close = (event: KeyboardEvent) => event.key === "Escape" && setSelected(null);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);

  const nodes = useMemo(() => {
    const lanes: LaneNodeType[] = layout.lanes.map(({ lane, x, y, width, height }) => ({
      id: `lane-${lane.row}`, type: "lane", position: { x, y }, width, height, zIndex: -1,
      draggable: false, selectable: false, focusable: false, data: { label: lane.label, tone: lane.tone, width, height },
    }));
    const steps: StepNodeType[] = layout.steps.map(({ step, x, y }) => ({
      id: step.id, type: "step", position: { x, y }, draggable: false, ariaLabel: `${step.label}: ${step.sub}`,
      data: { step, active: step.id === selected, dimmed: selected !== null && step.id !== selected },
    }));
    return [...lanes, ...steps];
  }, [layout, selected]);

  const edges = useMemo<Edge[]>(() => {
    const toneOf = new Map(layout.steps.map(({ step }) => [step.id, step.tone]));
    return layout.links.map(({ link, id, source, target }) => {
      const tone = toneOf.get(link.to) === "neutral" ? toneOf.get(link.from) : toneOf.get(link.to);
      const color = `var(--${tone === "neutral" ? "neutral" : tone}-a)`;
      const touched = selected !== null && (link.from === selected || link.to === selected);
      return {
        id, source: link.from, target: link.to, sourceHandle: `s-${source}`, targetHandle: `t-${target}`,
        type: "smoothstep", animated: true, label: link.label,
        style: { stroke: color, strokeWidth: touched ? 3.5 : 2.5, opacity: selected === null || touched ? 0.95 : 0.25 },
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 20, height: 20 },
        labelStyle: { fill: "var(--text)", fontSize: 14, fontWeight: 600 },
        labelBgStyle: { fill: "var(--surface)" }, labelBgPadding: [8, 4] as [number, number], labelBgBorderRadius: 8,
      };
    });
  }, [layout, selected]);

  const onNodeClick: NodeMouseHandler = (_, node) => node.type === "step" && setSelected((current) => (current === node.id ? null : node.id));

  return (
    <>
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={NODE_TYPES} onNodeClick={onNodeClick} onPaneClick={() => setSelected(null)}
        defaultViewport={{ x: view.x, y: view.y, zoom: view.zoom }} minZoom={0.25} maxZoom={1.6}
        nodesDraggable={false} nodesConnectable={false} zoomOnScroll={false} preventScrolling={full} panOnScroll={full}>
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} color="var(--border)" />
        <Controls showInteractive={false} position="bottom-left" orientation="horizontal" />
      </ReactFlow>
      <AnimatePresence mode="wait">
        {selectedStep && <DetailPanel key={selectedStep.id} step={selectedStep} onClose={() => setSelected(null)} />}
      </AnimatePresence>
      {!selectedStep && (
        <span className="pointer-events-none absolute right-16 top-4 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/90 px-3 py-1.5 text-sm text-muted backdrop-blur">
          <MousePointerClick className="size-4" aria-hidden /> Click a box for details
        </span>
      )}
      {!selectedStep && (view.overflowX || view.overflowY) && (
        <span className="pointer-events-none absolute bottom-4 right-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--cortex-b)] px-3 py-1.5 text-sm font-medium text-white shadow">
          <MoveHorizontal className="size-4" aria-hidden /> {view.overflowY ? "Scroll or drag to see more" : "Drag to see more"}
        </span>
      )}
    </>
  );
}

// Outside full screen the height follows the flow, so the page scrolls instead of the canvas.
// Full screen fills everything right of the nav rail.
export function FlowCanvas({ design, className }: { design: FlowDesign; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1100, height: 600 });
  const [full, setFull] = useState(false);
  const view = useMemo(() => viewFor(design, size.width, full ? size.height : undefined), [design, size, full]);

  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!full) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setFull(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [full]);

  return (
    <div ref={box} style={full ? undefined : { height: view.height }}
      className={cn("overflow-hidden border border-line bg-surface/70 shadow-sm backdrop-blur",
        full ? "fixed inset-y-3 left-[84px] right-3 z-40 rounded-3xl bg-surface shadow-2xl sm:left-[100px]" : "relative rounded-3xl transition-[height] duration-300", className)}>
      <ReactFlowProvider>
        <Canvas view={view} full={full} />
      </ReactFlowProvider>
      <button type="button" onClick={() => setFull((value) => !value)} aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen (Esc)" : "Full screen"}
        className="absolute right-4 top-4 z-20 grid size-9 place-items-center rounded-full border border-line bg-surface/90 text-muted shadow-sm backdrop-blur hover:text-ink">
        {full ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
      </button>
    </div>
  );
}
