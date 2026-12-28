import { MathUtils, Vector3 } from "three";
import type { Room } from "@/jet/cockpit/pages/boardLayout";
import { CONSOLE_WIDTH } from "@/consoles/regions";
import type { Reading } from "../combat/HeadLook";
import { EYE, wholeDegrees } from "../scene/PilotCamera";

/** How the screen lies in the picture, as shares of the picture. */
const WIDE = { across: 0.74, down: 0.56, middle: 0.66 } as const;
/** On a small one there is only the part with the keys, as large as can be. */
const COMPACT = { across: 1, down: 0.97, middle: 0.5 } as const;
const COMPACT_MARGIN = 8;

const RIGHT = new Vector3(1, 0, 0);

/** How the pilot has to look at a screen, for all of its menu to be read. */
export const readingOf = (
  corners: readonly Vector3[],
  aspect: number,
  /** The part of the screen for a small picture, or null for all of it */
  part: Room | null,
): Reading => {
  const { across, down, middle } = part ? COMPACT : WIDE;
  const shown = part ? (part.width + COMPACT_MARGIN * 2) / CONSOLE_WIDTH : 1;
  const away = corners.map((corner) => corner.clone().sub(EYE));
  const center = away
    .reduce((sum, corner) => sum.add(corner), new Vector3())
    .divideScalar(away.length);
  const pitch = Math.atan2(center.y, -center.z);
  let right = 0;
  let up = 0;

  for (const corner of away) {
    const { x, y, z } = corner.applyAxisAngle(RIGHT, -pitch);

    right = Math.max(right, Math.abs(x / z));
    up = Math.max(up, Math.abs(y / z));
  }

  const tangent = Math.max((right * shown) / across / aspect, up / down);
  const degrees = MathUtils.radToDeg(Math.atan(tangent) * 2);

  return {
    yawRadians: 0,
    pitchRadians: pitch + Math.atan((middle * 2 - 1) * tangent),
    zoom: wholeDegrees(aspect) / degrees,
  };
};
