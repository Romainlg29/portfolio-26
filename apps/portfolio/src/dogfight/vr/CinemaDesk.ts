import {
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Raycaster,
} from "three";
import { thumbOf } from "@/headset/gamepad";
import { type Item, meetObject, type Met, type Panel } from "@/headset/panel";
import { Plate } from "@/headset/Plate";
import type { GrippingHands } from "@/headset/SeatGrips";
import type { Dogfight } from "../combat/Dogfight";
import { skipEnd, useDogfight } from "../combat/useDogfight";
import { nextAngle, useSpectator } from "../combat/useSpectator";
import { SHOT_WORDS } from "../menu/film/filmWords";
import { changeSpeed, goToMoment, nextShot } from "../menu/film/moments";
import { describeLength } from "../menu/flightWords";
import { useFlightReplay } from "../replay/useFlightReplay";
import { OVER_ALL } from "@/headset/overlay";

/** What is on the screen: a flight again, a fight that is on, or how one ended. */
type Show = "film" | "live" | "end";

type Key = Item & { plate: Plate; words: () => string };

/** The desk is under the screen, and leans to the eyes. */
const PLACE = { x: 0, y: -0.5, z: -0.95 } as const;
const PLATE_METERS = 0.05;
const COLUMN_METERS = 0.36;
const ROW_METERS = 0.066;
const COLUMNS = 3;
const RAIL = { width: 1.02, height: 0.026, y: 0.075 } as const;
const COLORS = { rail: 0x39424a, gone: 0xe8edf0 } as const;
/** After the plates. */
const DRAWN_LAST = 1006;

/** What a thumb does in a second, pushed all the way. */
const TURNS_PIXELS = 420;
const ZOOMS = 1.4;
/** A thumb goes on by a step at a time: each one is a cut. */
const SKIPS = { seconds: 2, everySeconds: 0.25 } as const;

const showOf = (): Show => {
  if (useDogfight.getState().stage === "fight") return "live";

  return useFlightReplay.getState().flight === null ? "end" : "film";
};

const createKey = (words: () => string, press: () => void): Key => ({
  plate: new Plate(PLATE_METERS),
  words,
  name: null,
  press,
});

const createBar = (color: number): Mesh<PlaneGeometry, MeshBasicMaterial> => {
  const bar = new Mesh(
    // It grows to the right
    new PlaneGeometry(RAIL.width, RAIL.height).translate(RAIL.width / 2, 0, 0),
    new MeshBasicMaterial({ ...OVER_ALL, color }),
  );

  bar.position.set(-RAIL.width / 2, RAIL.y, 0);
  bar.renderOrder = DRAWN_LAST;

  return bar;
};

const filmKeys = ({ film }: Dogfight): readonly Key[] => [
  createKey(
    () => "Previous event",
    () => goToMoment(film, -1),
  ),
  createKey(
    () => (useFlightReplay.getState().isPlaying ? "Pause" : "Play"),
    () => film.togglePlay(),
  ),
  createKey(
    () => "Next event",
    () => goToMoment(film, 1),
  ),
  createKey(
    () => "Slower",
    () => changeSpeed(film, -1),
  ),
  createKey(
    () => `Speed: ${useFlightReplay.getState().speed}x`,
    () => film.setSpeed(1),
  ),
  createKey(
    () => "Faster",
    () => changeSpeed(film, 1),
  ),
  createKey(
    () => `Camera: ${SHOT_WORDS[useFlightReplay.getState().shot].name}`,
    () => nextShot(film),
  ),
  createKey(
    () => "Next jet",
    () => film.followNextJet(),
  ),
  createKey(
    () => "Next missile",
    () => film.followNextMissile(),
  ),
  createKey(
    () =>
      `${describeLength(useFlightReplay.getState().seconds)} / ${describeLength(film.endSeconds)}`,
    () => film.togglePlay(),
  ),
  createKey(
    () => "Close",
    () => film.close(),
  ),
];

const liveKeys = (dogfight: Dogfight): readonly Key[] => [
  createKey(
    () => "Next jet",
    () => dogfight.combat.spectator.next(),
  ),
  createKey(
    () => `Camera: ${SHOT_WORDS[useSpectator.getState().angle].name}`,
    nextAngle,
  ),
  createKey(
    () =>
      useDogfight.getState().watching === null ? "Leave" : "Stop watching",
    () => dogfight.leaveFight(),
  ),
];

/** The keys under the screen, which the page has under its picture. */
export class CinemaDesk extends Group implements Panel {
  protected readonly _dogfight: Dogfight;
  protected readonly _keys: Readonly<Record<Show, readonly Key[]>>;
  protected readonly _rail = createBar(COLORS.rail);
  protected readonly _gone = createBar(COLORS.gone);
  protected readonly _seek: Item = {
    name: "Go there",
    press: () => this._goThere(),
  };
  protected _show: Show = "end";
  /** Where a hand is on the rail, from its start */
  protected _share = 0;
  protected _untilSkip = 0;

  constructor(dogfight: Dogfight) {
    super();
    this._dogfight = dogfight;
    this._keys = {
      film: filmKeys(dogfight),
      live: liveKeys(dogfight),
      end: [createKey(() => "Skip", skipEnd)],
    };
    for (const keys of Object.values(this._keys)) this._lay(keys);
    this.add(this._rail, this._gone);
    this.position.set(PLACE.x, PLACE.y, PLACE.z);
    this.lookAt(0, 0, 0);
  }

  /** Has the keys be those of what is shown now. */
  follow(): void {
    const { seconds } = useFlightReplay.getState();
    const { endSeconds } = this._dogfight.film;

    this._show = showOf();
    for (const [show, keys] of Object.entries(this._keys)) {
      for (const { plate } of keys) plate.visible = show === this._show;
    }
    this._rail.visible = this._show === "film";
    this._gone.visible = this._rail.visible;
    this._gone.scale.x = Math.max(seconds / Math.max(endSeconds, 1), 0.001);
  }

  meet(raycaster: Raycaster): Met | null {
    for (const key of this._keys[this._show]) {
      const hit = key.plate.visible ? meetObject(raycaster, key.plate) : null;

      if (hit) return { item: key, distance: hit.distance };
    }

    const hit = this._rail.visible ? meetObject(raycaster, this._rail) : null;

    if (!hit) return null;

    this._share = hit.uv?.x ?? 0;

    return { item: this._seek, distance: hit.distance };
  }

  light(items: readonly (Item | null)[]): void {
    for (const key of this._keys[this._show]) {
      key.plate.say(key.words(), items.includes(key));
    }
  }

  /**
   * Has the thumbs turn the camera and go through the flight.
   * @hot
   */
  steer({ left, right }: GrippingHands, seconds: number): void {
    if (this._show !== "film") return;

    const { film } = this._dogfight;
    const across = thumbOf(right.source, "across");
    const down = thumbOf(right.source, "down");
    const nearer = thumbOf(left.source, "down");
    const pixels = TURNS_PIXELS * seconds;

    if (across !== 0 || down !== 0) film.turn(-across * pixels, -down * pixels);
    if (nearer !== 0) film.zoom(ZOOMS ** (nearer * seconds));
    this._skip(thumbOf(left.source, "across"), seconds);
  }

  /** What a hand's own keys do, whatever it points at. */
  togglePlay(): void {
    if (this._show === "film") this._dogfight.film.togglePlay();
  }

  /** Has it over with: the way back that B and Y are everywhere else. */
  leave(): void {
    if (this._show === "film") this._dogfight.film.close();
    else if (this._show === "end") skipEnd();
  }

  override dispose(): void {
    for (const { plate } of Object.values(this._keys).flat()) plate.dispose();
    for (const { geometry, material } of [this._rail, this._gone]) {
      geometry.dispose();
      material.dispose();
    }
  }

  /** In rows, the last one in the middle as well. */
  protected _lay(keys: readonly Key[]): void {
    for (const [index, { plate }] of keys.entries()) {
      const row = Math.floor(index / COLUMNS);
      const inRow = Math.min(keys.length - row * COLUMNS, COLUMNS);

      plate.position.set(
        ((index % COLUMNS) - (inRow - 1) / 2) * COLUMN_METERS,
        -row * ROW_METERS,
        0,
      );
      this.add(plate);
    }
  }

  /** @hot */
  protected _skip(way: number, seconds: number): void {
    this._untilSkip = Math.max(this._untilSkip - seconds, 0);
    if (way === 0 || this._untilSkip > 0) return;

    this._untilSkip = SKIPS.everySeconds;
    this._dogfight.film.skip(way * SKIPS.seconds);
  }

  protected _goThere(): void {
    const { film } = this._dogfight;

    film.seek(this._share * film.endSeconds);
  }
}
