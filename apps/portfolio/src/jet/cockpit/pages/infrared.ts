import type { Painter } from "@/consoles";
import {
  type Area,
  changeField,
  hangarRangeMeters,
  inPicture,
  isInside,
  isOnWheels,
  lookAhead,
  lookTo,
  type Point,
  selectTrack,
  turnGaze,
  type Track,
  traitsOf,
  useSensors,
} from "../../sensors";
import { useThermal } from "../../sensors/thermal/useThermal";
import type { Page, Tile } from "../tile";
import { isWorking } from "../heldSwitches";
import { paintDrawnHangar } from "./drawnHangar";
import { LABEL } from "./lines";
import {
  inKilometers,
  paintExercise,
  paintRowFrames,
  SIDE,
  trackTiles,
  tracksOf,
} from "./sensorParts";
import { paintSightsTitle, sightTiles } from "./sights";
import { paintCorners, paintName } from "./symbols";

/** Where the camera's picture is on the screen, in its units. */
export const PICTURE: Area = { x: 92, y: 46, width: 330, height: 148 };

const ROWS = {
  box: { x: 566, y: 62, width: 134, height: 28 },
  count: 4,
  gap: 6,
} as const;

const PAD = { x: 438, y: 46, size: 34, gap: 4 } as const;

const fieldTile = (): Tile => {
  const { fieldDegrees } = useSensors.getState().gaze;

  return {
    id: "infrared-field",
    spoken: `Field of view, ${fieldDegrees} degrees`,
    box: { ...SIDE, height: 42 },
    text: "FIELD",
    value: `${fieldDegrees}°`,
    isOn: true,
    activate: changeField,
  };
};

const polarityTile = (): Tile => {
  const { isBlackHot } = useSensors.getState();

  return {
    id: "infrared-polarity",
    spoken: `Heat is shown ${isBlackHot ? "black" : "white"}`,
    box: { ...SIDE, y: 94, height: 42 },
    text: "HOT",
    value: isBlackHot ? "BLACK" : "WHITE",
    isOn: true,
    activate: () => useSensors.setState({ isBlackHot: !isBlackHot }),
  };
};

/** Of its field of view, how far one press turns the camera. */
const STEP_SHARE = 0.2;

const PAD_KEYS = [
  { id: "up", spoken: "Look up", text: "▲", column: 1, row: 0, turn: [0, 1] },
  {
    id: "left",
    spoken: "Look left",
    text: "◀",
    column: 0,
    row: 1,
    turn: [-1, 0],
  },
  {
    id: "right",
    spoken: "Look right",
    text: "▶",
    column: 2,
    row: 1,
    turn: [1, 0],
  },
  {
    id: "down",
    spoken: "Look down",
    text: "▼",
    column: 1,
    row: 2,
    turn: [0, -1],
  },
] as const;

const padBox = (column: number, row: number) => ({
  x: PAD.x + column * (PAD.size + PAD.gap),
  y: PAD.y + row * (PAD.size + PAD.gap),
  width: PAD.size,
  height: PAD.size,
});

const padTiles = (): readonly Tile[] => [
  ...PAD_KEYS.map(({ id, spoken, text, column, row, turn }): Tile => ({
    id: `infrared-${id}`,
    spoken,
    box: padBox(column, row),
    text,
    value: null,
    isOn: false,
    activate: () => {
      const step = useSensors.getState().gaze.fieldDegrees * STEP_SHARE;

      turnGaze(turn[0] * step, turn[1] * step);
    },
  })),
  {
    id: "infrared-ahead",
    spoken: "Look ahead",
    box: padBox(1, 1),
    text: "0",
    value: null,
    isOn: false,
    activate: lookAhead,
  },
];

/** Looks at a track, which is only there in the exercise. */
const lookAt = ({ id, bearingDegrees, elevationDegrees }: Track): void => {
  selectTrack(id);
  lookTo(bearingDegrees, elevationDegrees);
};

const CROSS = { from: 8, to: 26 } as const;

const paintCross = (painter: Painter, { x, y }: Point): void => {
  const { from, to } = CROSS;

  painter.stroke([x - to, y, x - from, y], "bright", 1.2);
  painter.stroke([x + from, y, x + to, y], "bright", 1.2);
  painter.stroke([x, y - to * 0.7, x, y - from], "bright", 1.2);
  painter.stroke([x, y + from, x, y + to * 0.7], "bright", 1.2);
};

/** Where the camera looks, on a scale along an edge. */
const paintGazeScales = (painter: Painter): void => {
  const { bearingDegrees, elevationDegrees } = useSensors.getState().gaze;
  const right = PICTURE.x + PICTURE.width;
  const bottom = PICTURE.y + PICTURE.height;
  const across =
    PICTURE.x + PICTURE.width * (0.5 + (bearingDegrees / 75) * 0.3);
  const up = PICTURE.y + PICTURE.height * (0.5 - (elevationDegrees / 45) * 0.3);

  for (const share of [0.2, 0.35, 0.5, 0.65, 0.8]) {
    const x = PICTURE.x + PICTURE.width * share;
    const y = PICTURE.y + PICTURE.height * share;

    painter.stroke([x, bottom - 6, x, bottom - 2], "body");
    painter.stroke([right - 6, y, right - 2, y], "body");
  }
  painter.stroke(
    [across - 4, bottom - 13, across, bottom - 8, across + 4, bottom - 13],
    "bright",
    1.4,
  );
  painter.stroke(
    [right - 13, up - 4, right - 8, up, right - 13, up + 4],
    "bright",
    1.4,
  );
};

/** Clear of the corners round the track picked. */
const NAME_REACH = 14;

const paintTracks = (painter: Painter): void => {
  const { gaze, selectedId } = useSensors.getState();

  for (const track of tracksOf("infrared")) {
    const at = inPicture(track, gaze, PICTURE);

    if (!at || !isInside(at, PICTURE)) continue;

    painter.outline(
      { x: at.x - 5, y: at.y - 5, width: 10, height: 10 },
      "bright",
    );
    if (track.id === selectedId) paintCorners(painter, at, 10);
    paintName(painter, `${track.id} ${traitsOf(track.kind).code}`, at, {
      picture: PICTURE,
      reach: NAME_REACH,
      size: 10,
      shade: "bright",
    });
  }
};

const paintGazeNumbers = (painter: Painter): void => {
  const { bearingDegrees, elevationDegrees } = useSensors.getState().gaze;
  const side = bearingDegrees < 0 ? "L" : "R";
  const numbers = { size: 12, isMono: true } as const;

  painter.text(
    `AZ ${Math.abs(Math.round(bearingDegrees))}°${side}`,
    PAD.x,
    170,
    numbers,
  );
  painter.text(`EL ${Math.round(elevationDegrees)}°`, PAD.x, 187, numbers);
};

/** As near the cross as a beam has to be to come back off a track. */
const BEAM = 9;

/** What the laser measures: a track of the exercise under the cross, or the hangar. */
const paintLaser = (painter: Painter, middle: Point): void => {
  const { gaze } = useSensors.getState();
  const right = PICTURE.x + PICTURE.width - 16;
  const bottom = PICTURE.y + PICTURE.height - 12;
  const track = tracksOf("infrared").find((each) => {
    const at = inPicture(each, gaze, PICTURE);

    return at !== null && Math.hypot(at.x - middle.x, at.y - middle.y) < BEAM;
  });
  const words = track
    ? `${inKilometers(track.rangeMeters)} KM SIM`
    : `${hangarRangeMeters(gaze).toFixed(1)} M`;

  painter.ring(middle, 4, "bright");
  painter.text(`LASER ${words}`, right, bottom, {
    size: 10,
    isMono: true,
    align: "right",
    shade: "bright",
  });
};

/** The one part of it that would send something out. */
const paintLaserSafe = (painter: Painter): void =>
  painter.text(
    isOnWheels() ? "LASER SAFE: ON WHEELS" : "LASER SAFE",
    PICTURE.x + PICTURE.width - 16,
    PICTURE.y + PICTURE.height - 12,
    { size: 10, isMono: true, align: "right", shade: "bright" },
  );

/** A drag takes the picture along, as a hand would. */
const pan = (across: number, down: number): void => {
  const degrees = useSensors.getState().gaze.fieldDegrees / PICTURE.width;

  turnGaze(-across * degrees, down * degrees);
};

/**
 * The infrared camera on the nose. It only takes heat in, so it is on in the
 * hangar too; the exercise puts its tracks in the sky once in the air.
 */
export const infraredPage: Page = {
  live: {
    milliseconds: 250,
    part: PICTURE,
    wholeEvery: 4,
    // Its picture has a grain, as a real one
    isOnGround: true,
  },
  tiles: () => [
    fieldTile(),
    polarityTile(),
    ...padTiles(),
    ...(isOnWheels()
      ? sightTiles(ROWS.box, ROWS.gap)
      : trackTiles(tracksOf("infrared"), ROWS, lookAt)),
  ],
  paint: (painter) => {
    const isTrue = useThermal.getState().view !== null;
    const middle = {
      x: PICTURE.x + PICTURE.width / 2,
      y: PICTURE.y + PICTURE.height / 2,
    };

    painter.scrolled(PICTURE, 0, () => {
      if (!isTrue) paintDrawnHangar(painter, PICTURE);
      paintTracks(painter);
    });
    paintCross(painter, middle);
    if (isWorking("laser")) paintLaser(painter, middle);
    else paintLaserSafe(painter);
    paintGazeScales(painter);
    painter.outline(PICTURE, "dim");
    painter.press("infrared-picture", PICTURE, () => {});
    painter.pan(pan);
    painter.text(
      isTrue ? "IRST LIVE" : "IRST DRAWN",
      PICTURE.x + 8,
      PICTURE.y + PICTURE.height - 12,
      {
        size: 10,
        isMono: true,
        shade: "bright",
      },
    );
    paintGazeNumbers(painter);
    if (isOnWheels()) {
      paintSightsTitle(painter, ROWS.box.x);
      paintExercise(painter, { x: 20, y: 187 }, "PASSIVE");
    } else {
      painter.text("TRACKS", ROWS.box.x, 53, LABEL);
      paintRowFrames(painter, tracksOf("infrared"), ROWS);
      paintExercise(painter, { x: 20, y: 187 }, "TRK SIM");
    }
  },
};
