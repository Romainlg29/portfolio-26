import type { Painter } from "@/consoles";
import { type Track, traitsOf, useMeasures } from "../../sensors";
import { press as pressControl } from "../actions";
import { throwOut } from "../defenceSwitches";
import { pointOut } from "../pointOut";
import { type Incoming, readIncoming, readTracks } from "../readTracks";
import { flyingSeat } from "../seat";
import type { Box, Page, Tile } from "../tile";
import { isWorking } from "../heldSwitches";
import { isOn, say } from "../useCockpit";
import { LABEL, paintLines } from "./lines";
import { heardLines, paintHeard } from "./heard";
import { around, INNER, OUTER, type Rose, SCOPE } from "./rose";
import { inKilometers, inThreeFigures, paintExercise } from "./sensorParts";

/** Farther than this an emitter is at the edge, and never in the middle. */
const FARTHEST_METERS = 130_000;
const TICK_DEGREES = 30;

const WARNING: Box = { x: 286, y: 46, width: 212, height: 58 };
const EMITTERS = { x: 520, width: 180, spacing: 14.5 } as const;
const LISTED = 4;

/** Those of the exercise, and in a fight the missiles that have a place. */
const emitters = (): readonly Track[] =>
  readTracks().filter(({ kind, allegiance, seenBy }) =>
    flyingSeat()
      ? kind === "missile" && allegiance === "hostile"
      : seenBy.warning === true,
  );

/** The more it could harm, the nearer the middle: and so by how far it is. */
const reachOf = ({ rangeMeters }: Track, radius: number): number =>
  radius *
  (INNER + (OUTER - INNER) * Math.min(rangeMeters / FARTHEST_METERS, 1));

/** What the emitters are laid out on, all round the jet. */
export const paintRose = (
  painter: Painter,
  { center, radius }: Rose = SCOPE,
): void => {
  painter.ring(center, radius, "dim");
  painter.ring(center, radius * 0.6, "line");
  for (let bearing = 0; bearing < 360; bearing += TICK_DEGREES) {
    const isMain = bearing % 90 === 0;
    const from = around(bearing, radius, center);
    const to = around(bearing, radius - (isMain ? 9 : 5), center);

    painter.stroke([from.x, from.y, to.x, to.y], isMain ? "bright" : "body");
  }
  // The jet, in the middle
  painter.stroke([center.x, center.y - 6, center.x, center.y + 6], "body", 1.4);
  painter.stroke(
    [
      center.x - 6,
      center.y + 3,
      center.x,
      center.y - 1,
      center.x + 6,
      center.y + 3,
    ],
    "body",
    1.4,
  );
};

/** An emitter by its letter; in the air it has a hat, and a missile a box. */
const paintEmitter = (
  painter: Painter,
  track: Track,
  { center, radius }: Rose,
): void => {
  const { kind, bearingDegrees } = track;
  const { x, y } = around(bearingDegrees, reachOf(track, radius), center);
  const isMissile = kind === "missile";
  const shade = isMissile ? "threat" : "bright";

  painter.fillBox({ x: x - 7, y: y - 7, width: 14, height: 14 }, "screen");
  painter.text(traitsOf(kind).emitter ?? "U", x, y + 0.5, {
    size: 13,
    isMono: true,
    align: "center",
    shade,
  });
  if (isMissile) {
    painter.outline({ x: x - 8, y: y - 8, width: 16, height: 16 }, shade);
  } else if (kind !== "groundRadar") {
    painter.stroke([x - 6, y - 7, x, y - 11, x + 6, y - 7], shade);
  }
};

/** A line in from the edge, the way a missile comes from. */
const paintMissileLine = (
  painter: Painter,
  { bearingDegrees }: Incoming,
  { center, radius }: Rose,
): void => {
  const from = around(bearingDegrees, radius, center);
  const to = around(bearingDegrees, radius * INNER, center);

  painter.context.setLineDash([4, 3]);
  painter.stroke([from.x, from.y, to.x, to.y], "threat", 1.2);
  painter.context.setLineDash([]);
};

const warningWord = (warning: Incoming | null): string => {
  if (!warning) return "CLEAR";

  return warning.range ? `${Math.ceil(warning.range.seconds)} S` : "INBOUND";
};

/** How far a missile is, or what else there is to tell of it. */
const rangeLine = (warning: Incoming | null): readonly [string, string] => {
  if (warning?.range) {
    return ["Range", `${inKilometers(warning.range.meters)} km`];
  }

  return warning
    ? ["Motor", warning.isBurning === true ? "Burning" : "Burnt out"]
    : ["Range", "–"];
};

/** The one thing on the screens that has a colour, when there is one. */
export const paintWarningBox = (
  painter: Painter,
  warning: Incoming | null,
  box: Box,
  name: string,
): void => {
  const middle = box.x + box.width / 2;

  if (warning) painter.fillBox(box, "threat");
  painter.outline(box, warning ? "threat" : "dim");
  painter.text(name, middle, box.y + box.height * 0.24, {
    ...LABEL,
    align: "center",
    shade: warning ? "screen" : "dim",
  });
  painter.text(warningWord(warning), middle, box.y + box.height * 0.655, {
    size: box.height * 0.415,
    isMono: true,
    align: "center",
    shade: warning ? "screen" : "body",
  });
};

const paintWarning = (painter: Painter, warning: Incoming | null): void => {
  paintWarningBox(painter, warning, WARNING, "MISSILE APPROACH");
  paintLines(
    painter,
    { x: WARNING.x, width: WARNING.width, spacing: 14.5 },
    [
      ["Bearing", warning ? `${inThreeFigures(warning.bearingDegrees)}°` : "–"],
      rangeLine(warning),
      ["Advice", warning ? `Break ${warning.turn}` : "None"],
    ],
    120,
  );
  if (flyingSeat()) return;

  paintExercise(painter, { x: WARNING.x, y: 187 });
  painter.text("EXERCISE, NO REAL THREAT", WARNING.x + 36, 187, {
    ...LABEL,
    size: 9,
    tracking: 0,
  });
};

const MEASURES = [
  { id: "chaff", name: "Chaff" },
  { id: "flares", name: "Flares" },
  { id: "jammer", name: "Jammer" },
] as const;

type Measure = (typeof MEASURES)[number];

/** In the air, only what the jet has: there is no jammer aboard. */
const measuresShown = (): readonly Measure[] =>
  flyingSeat() ? MEASURES.filter(({ id }) => id !== "jammer") : MEASURES;

const readMeasure = ({ id }: Measure): string => {
  const seat = flyingSeat();

  if (seat && id !== "jammer") return `${seat.readArms()[id]}`;
  if (id === "jammer") return isWorking(id) ? "XMIT" : "STBY";

  return `${useMeasures.getState()[id]}`;
};

/** Shows the switch of what is off: the screen throws none. */
const askSwitch = ({ id, name }: Measure): void => {
  say(`${name}: its switch is on the right console`);
  pointOut(id);
};

const press = (measure: Measure) => (): void => {
  if (flyingSeat()) pressControl(measure.id);
  else if (!isOn(measure.id) || measure.id === "jammer") askSwitch(measure);
  else throwOut(measure.id);
};

/** What the jet throws out or puts on to be missed, lit once it is let to. */
export const measureTiles = (
  boxOf: (index: number) => Box = (index) => ({
    x: 520 + index * 62,
    y: 46,
    width: 56,
    height: 44,
  }),
): readonly Tile[] =>
  measuresShown().map((measure, index) => {
    const { id, name } = measure;
    const value = readMeasure(measure);

    return {
      id,
      spoken: `${name}, ${isOn(id) ? "on" : "off"}, ${id === "jammer" ? value.toLowerCase() : `${value} left`}`,
      box: boxOf(index),
      text: name.toUpperCase(),
      value,
      isOn: isOn(id),
      activate: press(measure),
    };
  });

/** Where the jammer sends: at each emitter, short of it. */
const paintJamming = (painter: Painter, { center, radius }: Rose): void => {
  for (const track of emitters()) {
    const reach = reachOf(track, radius) - 10;

    for (const share of [0.45, 0.65, 0.85]) {
      const from = around(track.bearingDegrees - 7, reach * share, center);
      const to = around(track.bearingDegrees + 7, reach * share, center);

      painter.stroke([from.x, from.y, to.x, to.y], "body", 1.2);
    }
  }
};

/** Who is heard, or seen to guide, and from where. */
export const emitterLines = (): readonly (readonly [string, string])[] =>
  heardLines() ??
  emitters()
    .slice(0, LISTED)
    .map(({ kind, bearingDegrees }) => [
      `${traitsOf(kind).emitter} ${traitsOf(kind).name.replace(" aircraft", "")}`,
      `${inThreeFigures(bearingDegrees)}°`,
    ]);

/** All that the warning receiver has round the jet. */
export const paintReceiver = (
  painter: Painter,
  warning: Incoming | null,
  rose: Rose,
): void => {
  paintRose(painter, rose);
  if (isWorking("jammer")) paintJamming(painter, rose);
  if (warning) paintMissileLine(painter, warning, rose);
  paintHeard(painter, rose);
  for (const track of emitters().toReversed()) {
    paintEmitter(painter, track, rose);
  }
};

/** Who looks at the jet, from where, and what it has against them. */
export const defencePage: Page = {
  live: { milliseconds: 250, part: null, wholeEvery: 1 },
  tiles: () => measureTiles(),
  paint: (painter) => {
    const warning = readIncoming();

    painter.text("RWR", 20, 53, { ...LABEL, size: 12, shade: "body" });
    painter.text("360°", 20, 70, LABEL);
    paintReceiver(painter, warning, SCOPE);
    paintWarning(painter, warning);
    painter.text("EMITTERS", EMITTERS.x, 108, LABEL);
    painter.text("BRG", EMITTERS.x + EMITTERS.width, 108, {
      ...LABEL,
      align: "right",
    });
    paintLines(painter, EMITTERS, emitterLines(), 126);
  },
};
