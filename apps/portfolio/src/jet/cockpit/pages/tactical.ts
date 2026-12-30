import type { Painter } from "@/consoles";
import { type Blueprint, paintBlueprint } from "../../blueprint";
import {
  type Area,
  FLYING_SENSORS,
  isInside,
  onPlan,
  pickNearest,
  type Point,
  SENSORS,
  type Track,
  useSensors,
} from "../../sensors";
import {
  isRadarOn,
  radarReach,
  readSightings,
  readTracks,
} from "../readTracks";
import { flyingSeat } from "../seat";
import type { Page } from "../tile";
import { LABEL } from "./lines";
import {
  inKilometers,
  lockedTrack,
  paintExercise,
  paintRowFrames,
  paintScale,
  pickTrack,
  radarTile,
  scaleTiles,
  sightingTiles,
  trackTiles,
} from "./sensorParts";
import {
  paintAirfield,
  paintName,
  paintSteerpoint,
  paintTrack,
} from "./symbols";

const PLAN: Area = { x: 100, y: 46, width: 404, height: 148 };
/** Of the picture's height, how far down the jet is: what matters is ahead. */
const JET_SHARE = 0.784;
/** Left clear over the outer ring. */
const TOP_MARGIN = 8;
const RINGS = 4;
const SCALE_Y = 92;
const PICK_REACH = 24;
const NAME_REACH = 11;
const JET_LENGTH = 26;

const ROWS = {
  box: { x: 520, y: 60, width: 118, height: 23 },
  count: 5,
  gap: 4,
} as const;
const COLUMNS_X = 650;
const COLUMN_WIDTH = 15;

const jetOn = ({ x, y, width, height }: Area): Point => ({
  x: x + width / 2,
  y: y + height * JET_SHARE,
});

/** How far up the picture its scale is. */
const reachOf = ({ height }: Area): number => height * JET_SHARE - TOP_MARGIN;

const unitsPerMeter = (plan: Area): number =>
  reachOf(plan) / useSensors.getState().scaleMeters;

/** The jet, where there is no plan of it to draw. */
const paintJetMark = (painter: Painter, { x, y }: Point): void => {
  painter.stroke([x, y - 10, x, y + 9], "bright", 1.8);
  painter.stroke([x - 9, y + 3, x, y - 2, x + 9, y + 3], "bright", 1.8);
  painter.stroke([x - 4, y + 9, x, y + 6, x + 4, y + 9], "bright", 1.4);
};

const paintPlan = (
  painter: Painter,
  blueprint: Blueprint | null,
  plan: Area,
): void => {
  const jet = jetOn(plan);
  const { scaleMeters } = useSensors.getState();
  const small = { ...LABEL, size: 9, tracking: 0 } as const;

  for (let ring = 1; ring <= RINGS * 2; ring += 1) {
    const reach = (reachOf(plan) * ring) / RINGS;

    painter.ring(jet, reach, ring % RINGS === 0 ? "dim" : "line");
    if (ring <= RINGS && ring % 2 === 0) {
      painter.text(
        inKilometers((scaleMeters * ring) / RINGS),
        Math.max(jet.x - reach, plan.x) + 4,
        jet.y + 5,
        small,
      );
    }
  }
  // What the radar's face can see
  if (isRadarOn()) {
    for (const bearingDegrees of [-radarReach(), radarReach()]) {
      const from = onPlan({ bearingDegrees, rangeMeters: 18 }, jet, 1);
      const to = onPlan({ bearingDegrees, rangeMeters: 400 }, jet, 1);

      painter.stroke([from.x, from.y, to.x, to.y], "dim", 0.8);
    }
  }
  if (blueprint) paintBlueprint(painter, blueprint, jet, JET_LENGTH);
  else paintJetMark(painter, jet);
};

type Mark = { track: Track; at: Point };

const marks = (plan: Area): readonly Mark[] =>
  readTracks()
    .map((track) => ({
      track,
      at: onPlan(track, jetOn(plan), unitsPerMeter(plan)),
    }))
    .filter(({ at }) => isInside(at, plan));

/** The line from the jet to what its radar is locked on. */
const paintLockLine = (painter: Painter, plan: Area): void => {
  const jet = jetOn(plan);
  const locked = lockedTrack();

  if (!locked) return;

  const { x, y } = onPlan(locked, jet, unitsPerMeter(plan));

  painter.context.setLineDash([3, 3]);
  painter.stroke([jet.x, jet.y - JET_LENGTH / 2, x, y], "body", 0.8);
  painter.context.setLineDash([]);
};

const paintMarks = (painter: Painter, plan: Area): void => {
  const { selectedId } = useSensors.getState();
  const lockedId = lockedTrack()?.id;

  for (const { track, at } of marks(plan)) {
    paintTrack(painter, track, at, {
      isSelected: track.id === selectedId,
      isLocked: track.id === lockedId,
      isActive: painter.isActive(`track-${track.id}`),
      headingDegrees: track.headingDegrees,
    });
    paintName(
      painter,
      track.id,
      { x: at.x, y: at.y + 1 },
      { picture: plan, reach: NAME_REACH, size: 9, shade: "body" },
    );
  }
};

/** Farther than the plan's corners, in its units. */
const BEYOND = 400;

/** A line the way something is that nobody knows the range of. */
const paintSightings = (painter: Painter, plan: Area): void => {
  const jet = jetOn(plan);
  for (const { kind, bearingDegrees, ageSeconds } of readSightings()) {
    const from = onPlan({ bearingDegrees, rangeMeters: 18 }, jet, 1);
    const to = onPlan({ bearingDegrees, rangeMeters: BEYOND }, jet, 1);
    const shade = kind === "missile" ? "threat" : "body";

    painter.context.setLineDash([7, 5]);
    painter.stroke(
      [from.x, from.y, to.x, to.y],
      ageSeconds > 0 ? "dim" : shade,
      1.2,
    );
    painter.context.setLineDash([]);
  }
};

const paintAirfields = (painter: Painter, plan: Area): void => {
  for (const airfield of flyingSeat()?.readAirfields() ?? []) {
    const at = onPlan(airfield, jetOn(plan), unitsPerMeter(plan));

    if (isInside(at, plan)) paintAirfield(painter, airfield, at);
  }
};

const paintGoal = (painter: Painter, plan: Area): void => {
  const { steerpoint } = useSensors.getState();

  if (steerpoint) {
    paintSteerpoint(
      painter,
      onPlan(steerpoint, jetOn(plan), unitsPerMeter(plan)),
    );
  }
};

/** The picture from above, and what a press on it picks. */
export const paintFromAbove = (
  painter: Painter,
  blueprint: Blueprint | null,
  plan: Area,
): void => {
  painter.scrolled(plan, 0, () => {
    paintPlan(painter, blueprint, plan);
    paintAirfields(painter, plan);
    paintLockLine(painter, plan);
    paintGoal(painter, plan);
    paintSightings(painter, plan);
    paintMarks(painter, plan);
  });
  painter.outline(plan, "line");
  painter.press("plan", plan, (press) => {
    const mark = press && pickNearest(marks(plan), press, PICK_REACH);

    if (mark) pickTrack(mark.track.id);
  });
};

/** Which sensor sees each track: a full dot under its letter. */
const paintSources = (
  painter: Painter,
  tracks: readonly Pick<Track, "seenBy">[],
): void => {
  const { box, count, gap } = ROWS;
  const { context } = painter;
  const sensors = flyingSeat() ? FLYING_SENSORS : SENSORS;

  for (const [column, { letter, name }] of sensors.entries()) {
    const x = COLUMNS_X + column * COLUMN_WIDTH;

    painter.text(letter, x, 52, { ...LABEL, tracking: 0, align: "center" });
    for (const [index, { seenBy }] of tracks.slice(0, count).entries()) {
      const y = box.y + index * (box.height + gap) + box.height / 2;

      painter.ring({ x, y }, 3, seenBy[name] === true ? "bright" : "line");
      if (seenBy[name] !== true) continue;

      context.fillStyle = context.strokeStyle;
      context.fill();
    }
  }
};

/** The rows that are left for the tracks, under those of the sightings. */
const rowsAfter = (taken: number) => {
  const { box, count, gap } = ROWS;

  return {
    box: { ...box, y: box.y + taken * (box.height + gap) },
    count: count - taken,
    gap,
  };
};

/** Everything every sensor knows, in one picture, from above. */
export const tacticalPage = (blueprint: Blueprint | null): Page => ({
  live: { milliseconds: 500, part: null, wholeEvery: 1 },
  tiles: () => {
    const sightings = readSightings().slice(0, ROWS.count);

    return [
      radarTile(),
      ...scaleTiles(SCALE_Y),
      ...sightingTiles(sightings, ROWS),
      ...trackTiles(readTracks(), rowsAfter(sightings.length)),
    ];
  },
  paint: (painter) => {
    const rows = [...readSightings(), ...readTracks()];

    paintScale(painter, SCALE_Y);
    paintExercise(painter, { x: 20, y: 187 });
    paintFromAbove(painter, blueprint, PLAN);
    painter.text("TRACKS", ROWS.box.x, 52, LABEL);
    paintRowFrames(painter, rows, ROWS);
    paintSources(painter, rows);
  },
});
