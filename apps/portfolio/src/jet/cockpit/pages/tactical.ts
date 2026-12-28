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
  selectTrack,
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
  radarTile,
  scaleTiles,
  sightingTiles,
  trackTiles,
} from "./sensorParts";
import { paintName, paintSteerpoint, paintTrack } from "./symbols";

const PLAN: Area = { x: 100, y: 46, width: 404, height: 148 };
/** Low in the picture: what matters is ahead. */
const JET: Point = { x: PLAN.x + PLAN.width / 2, y: PLAN.y + 116 };
/** How far up the picture its scale is. */
const REACH = 108;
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

const unitsPerMeter = (): number => REACH / useSensors.getState().scaleMeters;

/** The jet, where there is no plan of it to draw. */
const paintJetMark = (painter: Painter): void => {
  const { x, y } = JET;

  painter.stroke([x, y - 10, x, y + 9], "bright", 1.8);
  painter.stroke([x - 9, y + 3, x, y - 2, x + 9, y + 3], "bright", 1.8);
  painter.stroke([x - 4, y + 9, x, y + 6, x + 4, y + 9], "bright", 1.4);
};

const paintPlan = (painter: Painter, blueprint: Blueprint | null): void => {
  const { scaleMeters } = useSensors.getState();
  const small = { ...LABEL, size: 9, tracking: 0 } as const;

  for (let ring = 1; ring <= RINGS * 2; ring += 1) {
    const reach = (REACH * ring) / RINGS;

    painter.ring(JET, reach, ring % RINGS === 0 ? "dim" : "line");
    if (ring <= RINGS && ring % 2 === 0) {
      painter.text(
        inKilometers((scaleMeters * ring) / RINGS),
        JET.x - reach + 4,
        JET.y + 5,
        small,
      );
    }
  }
  // What the radar's face can see
  if (isRadarOn()) {
    for (const bearingDegrees of [-radarReach(), radarReach()]) {
      const from = onPlan({ bearingDegrees, rangeMeters: 18 }, JET, 1);
      const to = onPlan({ bearingDegrees, rangeMeters: 400 }, JET, 1);

      painter.stroke([from.x, from.y, to.x, to.y], "dim", 0.8);
    }
  }
  if (blueprint) paintBlueprint(painter, blueprint, JET, JET_LENGTH);
  else paintJetMark(painter);
};

type Mark = { track: Track; at: Point };

const marks = (): readonly Mark[] =>
  readTracks()
    .map((track) => ({ track, at: onPlan(track, JET, unitsPerMeter()) }))
    .filter(({ at }) => isInside(at, PLAN));

/** The line from the jet to what its radar is locked on. */
const paintLockLine = (painter: Painter): void => {
  const locked = lockedTrack();

  if (!locked) return;

  const { x, y } = onPlan(locked, JET, unitsPerMeter());

  painter.context.setLineDash([3, 3]);
  painter.stroke([JET.x, JET.y - JET_LENGTH / 2, x, y], "body", 0.8);
  painter.context.setLineDash([]);
};

const paintMarks = (painter: Painter): void => {
  const { selectedId } = useSensors.getState();
  const lockedId = lockedTrack()?.id;

  for (const { track, at } of marks()) {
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
      { picture: PLAN, reach: NAME_REACH, size: 9, shade: "body" },
    );
  }
};

/** Farther than the plan's corners, in its units. */
const BEYOND = 400;

/** A line the way something is that nobody knows the range of. */
const paintSightings = (painter: Painter): void => {
  for (const { kind, bearingDegrees, ageSeconds } of readSightings()) {
    const from = onPlan({ bearingDegrees, rangeMeters: 18 }, JET, 1);
    const to = onPlan({ bearingDegrees, rangeMeters: BEYOND }, JET, 1);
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

const paintGoal = (painter: Painter): void => {
  const { steerpoint } = useSensors.getState();

  if (steerpoint) {
    paintSteerpoint(painter, onPlan(steerpoint, JET, unitsPerMeter()));
  }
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
    painter.scrolled(PLAN, 0, () => {
      paintPlan(painter, blueprint);
      paintLockLine(painter);
      paintGoal(painter);
      paintSightings(painter);
      paintMarks(painter);
    });
    painter.outline(PLAN, "line");
    painter.press("plan", PLAN, (press) => {
      const mark = press && pickNearest(marks(), press, PICK_REACH);

      if (mark) selectTrack(mark.track.id);
    });
    painter.text("TRACKS", ROWS.box.x, 52, LABEL);
    paintRowFrames(painter, rows, ROWS);
    paintSources(painter, rows);
  },
});
