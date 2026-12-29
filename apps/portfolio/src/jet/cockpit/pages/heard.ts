import type { Painter } from "@/consoles";
import type { Emitter } from "../../sensors";
import { readEmitters } from "../readTracks";
import { around, INNER, OUTER, type Rose, SCOPE } from "./rose";
import { inThreeFigures } from "./sensorParts";

/** What a radar that is heard does, as the list has it. */
const USES: Readonly<Record<Emitter["use"], string>> = {
  search: "F Searching",
  track: "F Tracking",
  launch: "F Guiding missile",
};

/** The louder, the nearer the middle. */
const reachOf = ({ strength }: Emitter, radius: number): number =>
  radius * (OUTER - (OUTER - INNER) * strength);

/**
 * A fighter's radar by its letter, under a hat. One that tracks the jet has a
 * ring, and one that guides a missile to it a colour too.
 */
const paintOne = (
  painter: Painter,
  emitter: Emitter,
  { center, radius }: Rose,
): void => {
  const { x, y } = around(
    emitter.bearingDegrees,
    reachOf(emitter, radius),
    center,
  );
  const shade = emitter.use === "launch" ? "threat" : "bright";

  painter.fillBox({ x: x - 7, y: y - 7, width: 14, height: 14 }, "screen");
  painter.text("F", x, y + 0.5, {
    size: 13,
    isMono: true,
    align: "center",
    shade,
  });
  painter.stroke([x - 6, y - 7, x, y - 11, x + 6, y - 7], shade);
  if (emitter.use !== "search") painter.ring({ x, y }, 13, shade);
};

/** The radars that a jet in the air hears, round it. */
export const paintHeard = (painter: Painter, rose = SCOPE): void => {
  for (const emitter of readEmitters() ?? []) paintOne(painter, emitter, rose);
};

/** The same in words, or null for a jet that is not in the air. */
export const heardLines = (): readonly (readonly [string, string])[] | null =>
  readEmitters()?.map((emitter) => [
    USES[emitter.use],
    `${inThreeFigures(emitter.bearingDegrees)}°`,
  ]) ?? null;
