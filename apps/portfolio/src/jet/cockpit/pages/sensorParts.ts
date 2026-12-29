import type { Painter } from "@/consoles";
import { playCue } from "@/sound/cues";
import {
  changeScale,
  isOnWheels,
  lockTrack,
  type Point,
  SCALES_METERS,
  selectTrack,
  type SensorName,
  type Sighting,
  type Track,
  traitsOf,
  useSensors,
} from "../../sensors";
import { press } from "../actions";
import { isRadarOn, readTracks } from "../readTracks";
import { flyingSeat } from "../seat";
import type { Box, Tile } from "../tile";
import { say } from "../useCockpit";
import { LABEL } from "./lines";
import { type Framed, paintFrame } from "./symbols";

/** Where the sensors' pages have what is pressed at the left. */
export const SIDE = { x: 20, y: 46, width: 62 } as const;
const POWER: Box = { ...SIDE, height: 38 };
export const TOP = 46;
export const BOTTOM = 194;

const METERS_A_KILOMETER = 1000;

export const inKilometers = (meters: number): string =>
  (meters / METERS_A_KILOMETER).toFixed(
    meters < 10 * METERS_A_KILOMETER ? 1 : 0,
  );

/** A bearing as pilots say it, of three figures: 007, 341. */
export const inThreeFigures = (degrees: number): string =>
  `${((Math.round(degrees) % 360) + 360) % 360}`.padStart(3, "0");

/** Says what kind of picture it is: SIM for what is not there, as in no fight. */
export const paintExercise = (
  painter: Painter,
  { x, y }: Point,
  words = "SIM",
): void => {
  if (flyingSeat()) return;

  const width = painter.measure(words, { size: 9, isMono: true }) + 10;

  painter.outline({ x, y: y - 7, width, height: 14 }, "dim");
  painter.text(words, x + 5, y + 0.5, { ...LABEL, size: 9, tracking: 0 });
};

/** The radar's own button, on the screen as on the console. */
export const radarTile = (box: Box = POWER): Tile => {
  const isBroken = flyingSeat()?.readRadar() === "broken";
  const value = isBroken ? "FAIL" : isRadarOn() ? "ON" : "STBY";

  return {
    id: "radar-power",
    spoken: `Radar, ${isBroken ? "broken" : isRadarOn() ? "on" : "standby"}${isOnWheels() ? ": weight on wheels, radiate inhibited" : ""}`,
    box,
    text: "RADAR",
    value,
    isOn: isRadarOn(),
    activate: () => press("radar"),
  };
};

/** How far a page shows: nearer and farther, with the range between them. */
export const scaleTiles = (
  y: number,
  { x, width }: Pick<Box, "x" | "width"> = SIDE,
): readonly Tile[] => {
  const { scaleMeters } = useSensors.getState();
  const kilometers = scaleMeters / METERS_A_KILOMETER;

  return [
    {
      id: "scale-in",
      spoken: `Shorter range, now ${kilometers} kilometres`,
      box: { x, width, y, height: 28 },
      text: "+",
      value: null,
      isOn: scaleMeters > SCALES_METERS[0],
      textSize: 17,
      activate: () => changeScale(-1),
    },
    {
      id: "scale-out",
      spoken: `Longer range, now ${kilometers} kilometres`,
      box: { x, width, y: y + 48, height: 28 },
      text: "−",
      value: null,
      isOn: scaleMeters < SCALES_METERS.at(-1)!,
      textSize: 17,
      activate: () => changeScale(1),
    },
  ];
};

export const paintScale = (
  painter: Painter,
  y: number,
  { x, width }: Pick<Box, "x" | "width"> = SIDE,
): void => {
  const { scaleMeters } = useSensors.getState();

  painter.text(
    `${scaleMeters / METERS_A_KILOMETER} KM`,
    x + width / 2,
    y + 38,
    { size: 12, isMono: true, align: "center" },
  );
};

/** Whether nothing sees it any more, and it is only thought to be there. */
export const isRemembered = ({ ageSeconds = 0 }: Track): boolean =>
  ageSeconds > 0;

const spokenTrack = (track: Track): string => {
  const { id, allegiance, kind, bearingDegrees, rangeMeters } = track;

  return [
    `Track ${Number(id)}`,
    `${allegiance} ${traitsOf(kind).name}`,
    `bearing ${inThreeFigures(bearingDegrees)}`,
    `${inKilometers(rangeMeters)} kilometres`,
    ...(isRemembered(track) ? ["no longer seen"] : []),
  ].join(", ");
};

/** The tracks a sensor has, or all, the nearest first. */
export const tracksOf = (sensor: SensorName | null): readonly Track[] =>
  sensor === null
    ? readTracks()
    : readTracks().filter(({ seenBy }) => seenBy[sensor] === true);

/** Shows a track's numbers. In a fight its jet is then the target as well. */
export const pickTrack = (id: string): void => {
  selectTrack(id);
  flyingSeat()?.goFor(id);
};

type Rows = { box: Box; count: number; gap: number };

const FRAME_WIDTH = 16;

/** A row for each track, to pick it by touch or by key. */
export const trackTiles = (
  tracks: readonly Track[],
  { box, count, gap }: Rows,
  onPick: (track: Track) => void = ({ id }) => pickTrack(id),
): readonly Tile[] => {
  const { selectedId } = useSensors.getState();

  return tracks.slice(0, count).map((track, index) => ({
    id: `track-${track.id}`,
    spoken: `${spokenTrack(track)}${track.id === selectedId ? ", picked" : ""}`,
    box: {
      x: box.x + FRAME_WIDTH,
      y: box.y + index * (box.height + gap),
      width: box.width - FRAME_WIDTH,
      height: box.height,
    },
    text: `${track.id} ${isRemembered(track) ? "OLD" : traitsOf(track.kind).code} ${inKilometers(track.rangeMeters).padStart(4)}`,
    value: null,
    isOn: track.id === selectedId,
    textSize: 11,
    activate: () => onPick(track),
  }));
};

/** Rows for what has a direction and no range, above the tracks. */
export const sightingTiles = (
  sightings: readonly Sighting[],
  { box, count, gap }: Rows,
): readonly Tile[] =>
  sightings.slice(0, count).map(({ id, kind, bearingDegrees }, index) => ({
    id: `track-${id}`,
    spoken: `Track ${Number(id)}, ${traitsOf(kind).name}, bearing ${inThreeFigures(bearingDegrees)}, range not known`,
    box: {
      x: box.x + FRAME_WIDTH,
      y: box.y + index * (box.height + gap),
      width: box.width - FRAME_WIDTH,
      height: box.height,
    },
    text: `${id} ${traitsOf(kind).code} ${inThreeFigures(bearingDegrees)}°`,
    value: null,
    isOn: id === useSensors.getState().selectedId,
    textSize: 11,
    activate: () => pickTrack(id),
  }));

/** What each row's track is, beside it. */
export const paintRowFrames = (
  painter: Painter,
  tracks: readonly Framed[],
  { box, count, gap }: Rows,
): void => {
  for (const [index, track] of tracks.slice(0, count).entries()) {
    const y = box.y + index * (box.height + gap) + box.height / 2;

    paintFrame(painter, track, { x: box.x + 6, y: y + 2 });
  }
};

export const selectedTrack = (): Track | null => {
  const { selectedId } = useSensors.getState();

  return readTracks().find(({ id }) => id === selectedId) ?? null;
};

/** The track the radar stays on, for as long as it sees it. */
export const lockedTrack = (): Track | null => {
  const seat = flyingSeat();
  const lockedId = seat ? seat.readLockedId() : useSensors.getState().lockedId;

  return (
    readTracks().find(
      ({ id, seenBy }) => id === lockedId && seenBy.radar === true,
    ) ?? null
  );
};

/** Has the radar stay on the track picked, or lets go of it. */
const toggleLock = (): void => {
  const track = selectedTrack();

  if (lockedTrack()) {
    lockTrack(null);
    say("Radar: lock broken");
  } else if (track?.seenBy.radar === true) {
    lockTrack(track.id);
    playCue("tone");
    say(`Radar: locked on track ${Number(track.id)}, exercise`);
  } else say("Radar: nothing to lock on");
};

/** None in the air, where the seeker locks by itself on what it is held on. */
export const lockTiles = (box: Box): readonly Tile[] =>
  flyingSeat() ? [] : [lockTile(box)];

const lockTile = (box: Box): Tile => {
  const locked = lockedTrack();

  return {
    id: "lock",
    spoken: locked
      ? `Let go of track ${Number(locked.id)}`
      : "Lock on the track picked",
    box,
    text: "LOCK",
    value: locked ? `TRK ${locked.id}` : "OFF",
    isOn: locked !== null,
    activate: toggleLock,
  };
};
