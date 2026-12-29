import type { Painter } from "@/consoles";
import type { Shade } from "@/consoles/theme";
import type { Condition, JetCondition, JetPart } from "../../seat";
import { JET_PARTS, JET_PLAN, PLAN } from "./jetPlan";
import { area, line, type Place } from "./marks";

type Look = { fill: Shade; edge: Shade; dashes: readonly number[] };

const WHOLE: readonly number[] = [];

const LOOKS: Readonly<Record<Condition, Look>> = {
  whole: { fill: "faint", edge: "body", dashes: WHOLE },
  weak: { fill: "dim", edge: "bright", dashes: WHOLE },
  // Only where it was
  lost: { fill: "screen", edge: "threat", dashes: [3, 3] },
  burning: { fill: "threat", edge: "threat", dashes: WHOLE },
};

/** An engine that stands still, with nothing wrong with it. */
const STILL: Look = { fill: "screen", edge: "dim", dashes: [2, 2] };

/**
 * The jet from above, nose up, each of its parts as it is.
 * @param place Its middle, and from nose to tail, in the screen's units
 * @param still What does not run, and is whole
 */
export const paintJetPlan = (
  painter: Painter,
  condition: JetCondition,
  place: Place & { length: number },
  still: readonly JetPart[] = [],
): void => {
  const { x, y, length } = place;
  const scale = length / PLAN.length;

  for (const part of JET_PARTS) {
    const isStill = condition[part] === "whole" && still.includes(part);
    const { fill, edge, dashes } = isStill ? STILL : LOOKS[condition[part]];
    const trace = (path: CanvasRenderingContext2D): void => {
      const [first] = JET_PLAN[part];

      for (const [across, along] of [...JET_PLAN[part], first!]) {
        path.lineTo(x + across * scale, y + (along - PLAN.middle) * scale);
      }
    };

    area(painter, fill, trace);
    line(painter, { shade: edge, thickness: 1.2, dashes }, trace);
  }
};
