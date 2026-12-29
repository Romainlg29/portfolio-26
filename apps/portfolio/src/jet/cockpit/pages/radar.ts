import type { Painter } from "@/consoles";
import { isCalm } from "@/scene/isCalm";
import {
  type Area,
  onBearingScope,
  pickNearest,
  type Point,
  recording,
  sweepShare,
  type Track,
  traitsOf,
  useSensors,
} from "../../sensors";
import { isRadarOn, radarReach } from "../readTracks";
import { flyingSeat } from "../seat";
import type { Box, Page } from "../tile";
import { LABEL, paintLines } from "./lines";
import { line } from "./pictures/marks";
import {
  inKilometers,
  inThreeFigures,
  lockedTrack,
  lockTiles,
  paintExercise,
  paintRowFrames,
  paintScale,
  pickTrack,
  radarTile,
  scaleTiles,
  selectedTrack,
  trackTiles,
  tracksOf,
} from "./sensorParts";
import { paintName, paintSteerpoint, paintTrack } from "./symbols";

export const SCOPE: Area = { x: 100, y: 48, width: 316, height: 132 };
/** What the sweep and the tracks move over. */
const SCOPE_PART: Box = { x: 98, y: 44, width: 338, height: 140 };
const RANGE_LINES = 4;
const BEARING_STEP_DEGREES = 30;
export const SCALE_Y = 92;

const ELEVATION = { x: 424, reachDegrees: 30 } as const;
const ROWS = {
  box: { x: 450, y: 46, width: 122, height: 25 },
  count: 5,
  gap: 5.5,
} as const;
const DETAILS = { x: 592, width: 108, spacing: 14.5 } as const;

/** One way and back, of the beam: quicker than an eye would have it slowed. */
const SWEEP_SECONDS = 3.2;
const SWEEP_TAIL = 26;
/** How near a press must come to a track, in the screen's units. */
const PICK_REACH = 24;
const NAME_REACH = 11;

const xAt = (bearingDegrees: number, { x, width }: Area): number =>
  x + (width * (bearingDegrees / radarReach() + 1)) / 2;

const yAt = (share: number, { y, height }: Area): number =>
  y + height * (1 - share);

/** At an edge, what is written stays over the scope: there are keys beside it. */
const alignOf = (bearingDegrees: number): "left" | "center" | "right" => {
  if (Math.abs(bearingDegrees) < radarReach()) return "center";

  return bearingDegrees < 0 ? "left" : "right";
};

export const paintGrid = (painter: Painter, scope: Area): void => {
  const { scaleMeters } = useSensors.getState();
  const right = scope.x + scope.width;
  const small = { ...LABEL, size: 9, tracking: 0 } as const;

  for (let line = 1; line < RANGE_LINES; line += 1) {
    const share = line / RANGE_LINES;

    painter.stroke(
      [scope.x, yAt(share, scope), right, yAt(share, scope)],
      "line",
      0.7,
    );
    painter.text(
      inKilometers(scaleMeters * share),
      scope.x + 4,
      yAt(share, scope) - 6,
      small,
    );
  }
  const reachDegrees = radarReach();
  const last =
    Math.floor(reachDegrees / BEARING_STEP_DEGREES) * BEARING_STEP_DEGREES;

  for (let bearing = -last; bearing <= last; bearing += BEARING_STEP_DEGREES) {
    const x = xAt(bearing, scope);
    const bottom = scope.y + scope.height;

    if (Math.abs(bearing) < reachDegrees) {
      painter.stroke([x, scope.y, x, bottom], "line", 0.7);
    }
    painter.stroke([x, bottom, x, bottom + 4], "dim");
    painter.text(
      bearing === 0 ? "0" : `${Math.abs(bearing)}${bearing < 0 ? "L" : "R"}`,
      x,
      bottom + 10,
      { ...small, align: alignOf(bearing) },
    );
  }
  painter.outline(scope, "dim");
};

/** The beam, and what it leaves behind it as it goes. */
const paintSweep = (painter: Painter, scope: Area): void => {
  const { seconds } = recording;
  const locked = lockedTrack();
  const share = locked
    ? (locked.bearingDegrees / radarReach() + 1) / 2
    : sweepShare(seconds, SWEEP_SECONDS);
  const x = scope.x + scope.width * share;
  const bottom = scope.y + scope.height;

  // A radar that stays on one track looks one way
  if (!locked) {
    const isGoingRight = (seconds / SWEEP_SECONDS) % 1 < 0.5;
    const from = isGoingRight
      ? Math.max(x - SWEEP_TAIL, scope.x)
      : Math.min(x + SWEEP_TAIL, scope.x + scope.width);
    const { context } = painter;
    const fade = context.createLinearGradient(from, 0, x, 0);

    fade.addColorStop(0, "rgba(241, 243, 245, 0)");
    fade.addColorStop(1, "rgba(241, 243, 245, 0.13)");
    context.fillStyle = fade;
    context.fillRect(from, scope.y, x - from, scope.height);
  }
  painter.stroke([x, scope.y, x, bottom], locked ? "dim" : "body", 0.8);
  painter.stroke([x - 4, bottom + 5, x, bottom, x + 4, bottom + 5], "bright");
};

type Mark = { track: Track; at: Point };

const marks = (scope: Area): readonly Mark[] => {
  const { scaleMeters } = useSensors.getState();

  return tracksOf("radar").flatMap((track) => {
    const at = onBearingScope(track, scope, {
      reachDegrees: radarReach(),
      scaleMeters,
    });

    return at ? [{ track, at }] : [];
  });
};

/** On a bearing scope the way it goes is told from the line of sight. */
const wayOnScope = ({ headingDegrees, bearingDegrees }: Track): number =>
  headingDegrees - bearingDegrees;

const paintMarks = (painter: Painter, scope: Area): void => {
  const { selectedId } = useSensors.getState();
  const lockedId = lockedTrack()?.id;

  for (const { track, at } of marks(scope)) {
    paintTrack(painter, track, at, {
      isSelected: track.id === selectedId,
      isLocked: track.id === lockedId,
      isActive: painter.isActive(`track-${track.id}`),
      headingDegrees: wayOnScope(track),
    });
    paintName(
      painter,
      `${Math.round(track.altitudeMeters / 100)}`,
      { x: at.x, y: at.y + 1 },
      { picture: scope, reach: NAME_REACH, size: 9, shade: "body" },
    );
  }
  painter.press("scope", scope, (press) => {
    const mark = press && pickNearest(marks(scope), press, PICK_REACH);

    if (mark) pickTrack(mark.track.id);
  });
};

/** Where the steerpoint is on the scope. */
export const paintGoal = (painter: Painter, scope: Area): void => {
  const { steerpoint, scaleMeters } = useSensors.getState();

  if (!steerpoint) return;

  // The scope counts from the nose, and not round to it
  const bearingDegrees = ((steerpoint.bearingDegrees + 180) % 360) - 180;
  const at = onBearingScope({ ...steerpoint, bearingDegrees }, scope, {
    reachDegrees: radarReach(),
    scaleMeters,
  });

  if (at) paintSteerpoint(painter, at);
};

/** What the numbers are of: the track picked, or else the one locked. */
export const shownTrack = (): Track | null => selectedTrack() ?? lockedTrack();

/** How high the track shown is, off the nose. */
const paintElevation = (painter: Painter): void => {
  const { x, reachDegrees } = ELEVATION;
  const track = shownTrack();
  const middle = SCOPE.y + SCOPE.height / 2;
  const half = SCOPE.height / 2;

  for (const degrees of [-30, -15, 0, 15, 30]) {
    const y = middle - (degrees / reachDegrees) * half;

    painter.stroke([x, y, x + (degrees === 0 ? 7 : 4), y], "dim");
  }
  painter.stroke([x, SCOPE.y, x, SCOPE.y + SCOPE.height], "line");
  if (track?.seenBy.radar !== true) return;

  const y = middle - (track.elevationDegrees / reachDegrees) * half;

  painter.stroke([x + 10, y - 4, x + 3, y, x + 10, y + 4], "bright", 1.3);
};

const paintDetails = (painter: Painter): void => {
  const track = shownTrack();
  const { x, width } = DETAILS;

  painter.text(track ? `TRK ${track.id}` : "NO TRACK", x, 53, {
    size: 14,
    isMono: true,
    shade: "bright",
  });
  if (!track) return;

  painter.text(traitsOf(track.kind).code, x + width, 53, {
    size: 12,
    isMono: true,
    align: "right",
  });
  paintLines(
    painter,
    DETAILS,
    [
      ["Brg", `${inThreeFigures(track.bearingDegrees)}°`],
      ["Elev", `${track.elevationDegrees.toFixed(1)}°`],
      ["Rng", `${inKilometers(track.rangeMeters)} km`],
      ["Alt", `${Math.round(track.altitudeMeters / 100) * 100} m`],
      ["Hdg", `${inThreeFigures(track.headingDegrees)}°`],
      ["Clsr", `${Math.round(track.closureMetersPerSecond)} m/s`],
    ],
    69,
  );
};

/** Farther than this it sees nothing: less far once its nose has holes. */
const paintRange = (painter: Painter, scope: Area): void => {
  const { scaleMeters } = useSensors.getState();
  const rangeMeters = flyingSeat()?.readRadarRange() ?? 0;

  if (rangeMeters <= 0 || rangeMeters >= scaleMeters) return;

  const y = yAt(rangeMeters / scaleMeters, scope);

  line(painter, { shade: "body", dashes: [5, 4] }, (path) => {
    path.moveTo(scope.x, y);
    path.lineTo(scope.x + scope.width, y);
  });
};

/** Nothing on the scope: silent for now, or broken for good. */
const paintDark = (painter: Painter, scope: Area): void => {
  const isBroken = flyingSeat()?.readRadar() === "broken";

  painter.text(
    isBroken ? "FAIL" : "STANDBY",
    scope.x + scope.width / 2,
    scope.y + scope.height * 0.45,
    {
      size: 20,
      isMono: true,
      align: "center",
      shade: isBroken ? "threat" : "dim",
      tracking: 3,
    },
  );
};

/** All that is on the scope itself, or why there is nothing. */
export const paintScope = (painter: Painter, scope: Area): void => {
  paintGrid(painter, scope);
  if (!isRadarOn()) {
    paintDark(painter, scope);

    return;
  }

  paintRange(painter, scope);
  if (!isCalm()) paintSweep(painter, scope);
  paintGoal(painter, scope);
  paintMarks(painter, scope);
};

/** The radar, bearing across and range up, and what it knows of each track. */
export const radarPage: Page = {
  live: {
    milliseconds: 100,
    part: SCOPE_PART,
    /** The numbers beside it, once a second */
    wholeEvery: 10,
  },
  tiles: () => [
    radarTile(),
    ...scaleTiles(SCALE_Y),
    ...trackTiles(tracksOf("radar"), ROWS),
    ...lockTiles({ x: DETAILS.x, y: 158, width: DETAILS.width, height: 36 }),
  ],
  paint: (painter) => {
    paintScale(painter, SCALE_Y);
    paintExercise(painter, { x: 20, y: 187 });
    paintScope(painter, SCOPE);
    if (isRadarOn()) {
      paintElevation(painter);
      paintRowFrames(painter, tracksOf("radar"), ROWS);
    }
    paintDetails(painter);
  },
};
