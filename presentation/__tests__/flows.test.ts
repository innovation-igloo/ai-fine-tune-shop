import { describe, expect, it } from "vitest";
import { ICONS } from "@/components/flow/icons";
import { cortexTraining } from "@/content/cortex-training";
import { customTraining } from "@/content/custom-training";
import { overview } from "@/content/overview-flow";
import { TRIALS } from "@/content/trials";
import { layoutAt } from "@/lib/flow-layout";

const DESIGNS = [overview, cortexTraining, customTraining];
const ORIENTATIONS = ["horizontal", "vertical"] as const;

describe.each(DESIGNS)("$id flow", (design) => {
  it("has unique step ids, known icons and a lane for every row", () => {
    const ids = design.steps.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const step of design.steps) {
      expect(ICONS[step.icon], step.id).toBeDefined();
      expect(design.lanes.some((lane) => lane.row === step.row), step.id).toBe(true);
    }
  });

  it("joins every arrow to real steps, with no duplicates, and connects everything", () => {
    const ids = new Set(design.steps.map((step) => step.id));
    const arrows = design.links.map((link) => `${link.from}->${link.to}`);
    expect(new Set(arrows).size).toBe(arrows.length);
    for (const link of design.links) {
      expect(ids.has(link.from), link.from).toBe(true);
      expect(ids.has(link.to), link.to).toBe(true);
    }
    const neighbours = new Map([...ids].map((id) => [id, new Set<string>()]));
    for (const link of design.links) {
      neighbours.get(link.from)!.add(link.to);
      neighbours.get(link.to)!.add(link.from);
    }
    const seen = new Set([design.steps[0].id]);
    const queue = [design.steps[0].id];
    while (queue.length) for (const next of neighbours.get(queue.shift()!)!) if (!seen.has(next)) { seen.add(next); queue.push(next); }
    expect([...ids].filter((id) => !seen.has(id))).toEqual([]);
  });

  it.each(ORIENTATIONS)("%s layout: no two boxes share a position and each sits in its lane", (orientation) => {
    const layout = layoutAt(design, orientation);
    const spots = layout.steps.map(({ x, y }) => `${x},${y}`);
    expect(new Set(spots).size).toBe(spots.length);
    for (const { step, x, y } of layout.steps) {
      const lane = layout.lanes.find((item) => item.lane.row === step.row)!;
      expect(x >= lane.x && y >= lane.y && x <= lane.x + lane.width && y <= lane.y + lane.height, step.id).toBe(true);
    }
  });
});

describe("trial data", () => {
  it("adds up and covers both tracks", () => {
    expect(TRIALS.map((trial) => trial.after.exact)).toEqual([82, 82, 77, 84, 86]);
    for (const trial of TRIALS) {
      for (const scores of [trial.before, trial.after]) {
        expect(scores.questions).toBe(108);
        expect(scores.passage + scores.noPassage).toBe(scores.exact);
        expect(scores.passageQuestions + scores.noPassageQuestions).toBe(108);
      }
    }
    expect(new Set(TRIALS.map((trial) => trial.track))).toEqual(new Set(["cortex", "custom"]));
  });
});
