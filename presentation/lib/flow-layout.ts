import type { FlowDesign, FlowLane, FlowLink, FlowStep } from "@/content/types";

export const NODE_W = 240;
export const NODE_H = 96;
const COL_W = 286; // horizontal: distance between steps
const ROW_H = 172; // horizontal: distance between lanes
const STEP_H = 140; // vertical: distance between steps
const LANE_GAP = 60; // vertical: space between lane columns
const LANE_PAD = 26;
const LANE_HEAD = 44; // vertical: room for the lane label above the first step

export type Side = "top" | "right" | "bottom" | "left";
export type Orientation = "horizontal" | "vertical";

export interface PlacedStep { step: FlowStep; x: number; y: number }
export interface PlacedLane { lane: FlowLane; x: number; y: number; width: number; height: number }
export interface PlacedLink { link: FlowLink; id: string; source: Side; target: Side }
export interface FlowLayout {
  orientation: Orientation;
  steps: PlacedStep[];
  lanes: PlacedLane[];
  links: PlacedLink[];
  bounds: { x: number; y: number; width: number; height: number };
}

// Horizontal: lanes are rows and steps run left to right.
// Vertical: lanes are columns and steps run top to bottom, for screens too narrow for the wide view.
// Unused step positions and lanes collapse.
export function layoutAt(design: FlowDesign, orientation: Orientation = "horizontal"): FlowLayout {
  const { steps, links } = design;
  const cols = [...new Set(steps.map((step) => step.col))].sort((a, b) => a - b);
  const rows = [...new Set(steps.map((step) => step.row))].sort((a, b) => a - b);
  const order = (step: FlowStep) => cols.indexOf(step.col); // position along the flow
  const laneOf = (row: number) => rows.indexOf(row); // which lane
  const vertical = orientation === "vertical";
  const laneCol = NODE_W + LANE_PAD * 2 + LANE_GAP;

  const placed: PlacedStep[] = steps.map((step) => vertical
    ? { step, x: laneOf(step.row) * laneCol, y: LANE_HEAD + order(step) * STEP_H }
    : { step, x: order(step) * COL_W, y: laneOf(step.row) * ROW_H + (ROW_H - NODE_H) / 2 });

  const along = vertical ? LANE_HEAD + (cols.length - 1) * STEP_H + NODE_H + LANE_PAD : (cols.length - 1) * COL_W + NODE_W + LANE_PAD * 2;
  const lanes: PlacedLane[] = design.lanes
    .filter((lane) => rows.includes(lane.row))
    .map((lane) => vertical
      ? { lane, x: laneOf(lane.row) * laneCol - LANE_PAD, y: 0, width: NODE_W + LANE_PAD * 2, height: along }
      : { lane, x: -LANE_PAD, y: laneOf(lane.row) * ROW_H + 6, width: along, height: ROW_H - 12 });

  const byId = new Map(steps.map((step) => [step.id, step]));
  const placedLinks: PlacedLink[] = links.map((link) => {
    const from = byId.get(link.from)!;
    const to = byId.get(link.to)!;
    const id = `${link.from}->${link.to}`;
    // "Main" axis = along the flow; "cross" axis = across lanes.
    const [mainFrom, mainTo, crossFrom, crossTo] = vertical
      ? [laneOf(from.row), laneOf(to.row), order(from), order(to)]
      : [order(from), order(to), laneOf(from.row), laneOf(to.row)];
    if (mainFrom === mainTo) {
      return crossTo > crossFrom ? { link, id, source: "bottom", target: "top" } : { link, id, source: "top", target: "bottom" };
    }
    return mainTo > mainFrom ? { link, id, source: "right", target: "left" } : { link, id, source: "left", target: "right" };
  });

  const left = Math.min(...lanes.map((lane) => lane.x));
  const top = Math.min(...lanes.map((lane) => lane.y));
  const right = Math.max(...lanes.map((lane) => lane.x + lane.width));
  const bottom = Math.max(...lanes.map((lane) => lane.y + lane.height));
  return { orientation, steps: placed, lanes, links: placedLinks, bounds: { x: left, y: top, width: right - left, height: bottom - top } };
}
