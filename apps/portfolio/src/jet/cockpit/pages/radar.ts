import type { Painter } from "@/consoles";
import { isCalm } from "@/scene/isCalm";
import {
  type Area,
  onBearingScope,
  pickNearest,
  type Point,
  recording,
  selectTrack,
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

const xAt = (bearingDegrees: number): number =>
  SCOPE.x + (SCOPE.width * (bearingDegrees / radarReach() + 1)) / 2;

const yAt = (share: number): number => SCOPE.y + SCOPE.height * (1 - share);

export const paintGrid = (painter: Painter): void => {
  const { scaleMeters } = useSensors.getState();
  const right = SCOPE.x + SCOPE.width;
  const small = { ...LABEL, size: 9, tracking: 0 } as const;

  for (let line = 1; line < RANGE_LINES; line += 1) {
    const share = line / RANGE_LINES;

    painter.stroke([SCOPE.x, yAt(share), right, yAt(share)], "line", 0.7);
    painter.text(
      inKilometers(scaleMeters * share),
      SCOPE.x + 4,
      yAt(share) - 6,
      small,
    );
  }
  const reachDegrees = radarReach();
  const last =
    Math.floor(reachDegrees / BEARING_STEP_DEGREES) * BEARING_STEP_DEGREES;

  for (let bearing = -last; bearing <= last; bearing += BEARING_STEP_DEGREES) {
    const x = xAt(bearing);
    const bottom = SCOPE.y + SCOPE.height;

    if (Math.abs(bearing) < reachDegrees) {
      painter.stroke([x, SCOPE.y, x, bottom], "line", 0.7);
    }
    painter.stroke([x, bottom, x, bottom + 4], "dim");
    painter.text(
      bearing === 0 ? "0" : `${Math.abs(bearing)}${bearing < 0 ? "L" : "R"}`,
      x,
      bottom + 10,
      { ...small, align: "center" },
    );
  }
  painter.outline(SCOPE, "dim");
};

/** The beam, and what it leaves behind it as it goes. */
const paintSweep = (painter: Painter): void => {
  const { seconds } = recording;
  const locked = lockedTrack();
  const share = locked
    ? (locked.bearingDegrees / radarReach() + 1) / 2
    : sweepShare(seconds, SWEEP_SECONDS);
  const x = SCOPE.x + SCOPE.width * share;
  const bottom = SCOPE.y + SCOPE.height;

  // A radar that stays on one track looks one way
  if (!locked) {
    const isGoingRight = (seconds / SWEEP_SECONDS) % 1 < 0.5;
    const from = isGoingRight
      ? Math.max(x - SWEEP_TAIL, SCOPE.x)
      : Math.min(x + SWEEP_TAIL, SCOPE.x + SCOPE.width);
    const { context } = painter;
    const fade = context.createLinearGradient(from, 0, x, 0);

    fade.addColorStop(0, "rgba(241, 243, 245, 0)");
    fade.addColorStop(1, "rgba(241, 243, 245, 0.13)");
    context.fillStyle = fade;
    context.fillRect(from, SCOPE.y, x - from, SCOPE.height);
  }
  painter.stroke([x, SCOPE.y, x, bottom], locked ? "dim" : "body", 0.8);
  painter.stroke([x - 4, bottom + 5, x, bottom, x + 4, bottom + 5], "bright");
};

type Mark = { track: Track; at: Point };

const marks = (): readonly Mark[] => {
  const { scaleMeters } = useSensors.getState();

  return tracksOf("radar").flatMap((track) => {
    const at = onBearingScope(track, SCOPE, {
      reachDegrees: radarReach(),
      scaleMeters,
    });

    return at ? [{ track, at }] : [];
  });
};

/** On a bearing scope the way it goes is told from the line of sight. */
const wayOnScope = ({ headingDegrees, bearingDegrees }: Track): number =>
  headingDegrees - bearingDegrees;

const paintMarks = (painter: Painter): void => {
  const { selectedId } = useSensors.getState();
  const lockedId = lockedTrack()?.id;

  for (const { track, at } of marks()) {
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
      { picture: SCOPE, reach: NAME_REACH, size: 9, shade: "body" },
    );
  }
  painter.press("scope", SCOPE, (press) => {
    const mark = press && pickNearest(marks(), press, PICK_REACH);

    if (mark) selectTrack(mark.track.id);
  });
};

/** Where the steerpoint is on the scope. */
export const paintGoal = (painter: Painter): void => {
  const { steerpoint, scaleMeters } = useSensors.getState();

  if (!steerpoint) return;

  // The scope counts from the nose, and not round to it
  const bearingDegrees = ((steerpoint.bearingDegrees + 180) % 360) - 180;
  const at = onBearingScope({ ...steerpoint, bearingDegrees }, SCOPE, {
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
const paintRange = (painter: Painter): void => {
  const { scaleMeters } = useSensors.getState();
  const rangeMeters = flyingSeat()?.readRadarRange() ?? 0;

  if (rangeMeters <= 0 || rangeMeters >= scaleMeters) return;

  const y = yAt(rangeMeters / scaleMeters);

  line(painter, { shade: "body", dashes: [5, 4] }, (path) => {
    path.moveTo(SCOPE.x, y);
    path.lineTo(SCOPE.x + SCOPE.width, y);
  });
};

/** Nothing on the scope: silent for now, or broken for good. */
const paintDark = (painter: Painter): void => {
  const isBroken = flyingSeat()?.readRadar() === "broken";

  painter.text(
    isBroken ? "FAIL" : "STANDBY",
    SCOPE.x + SCOPE.width / 2,
    SCOPE.y + 60,
    {
      size: 20,
      isMono: true,
      align: "center",
      shade: isBroken ? "threat" : "dim",
      tracking: 3,
    },
  );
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
    paintGrid(painter);
    if (isRadarOn()) {
      paintRange(painter);
      if (!isCalm()) paintSweep(painter);
      paintElevation(painter);
      paintGoal(painter);
      paintMarks(painter);
      paintRowFrames(painter, tracksOf("radar"), ROWS);
    } else paintDark(painter);
    paintDetails(painter);
  },
};
