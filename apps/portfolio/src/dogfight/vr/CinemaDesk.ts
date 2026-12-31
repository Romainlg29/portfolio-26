import { Group, type Raycaster } from "three";
import { thumbOf } from "@/headset/gamepad";
import { GlassBar } from "@/headset/GlassBar";
import type { GlassGroup, GlassKey } from "@/headset/glassKeys";
import { GlassList, type ListRow, MOST_ROWS } from "@/headset/GlassList";
import { type Item, meetFirst, type Met, type Panel } from "@/headset/panel";
import type { GrippingHands } from "@/headset/SeatGrips";
import type { Dogfight } from "../combat/Dogfight";
import { skipEnd, useDogfight } from "../combat/useDogfight";
import { LIVE_ANGLES, useSpectator } from "../combat/useSpectator";
import { nameMissile, SHOT_WORDS } from "../menu/film/filmWords";
import { changeSpeed, goToMoment } from "../menu/film/moments";
import { TEAM_COLORS } from "../replay/teamColors";
import {
  type OpenFlight,
  SHOTS,
  useFlightReplay,
} from "../replay/useFlightReplay";
import { FilmBar } from "./FilmBar";

/** What is on the screen: a flight again, a fight that is on, or how one ended. */
type Show = "film" | "live" | "end";

/** What is chosen from a list over the bar. */
type Choice = "camera" | "followed";

/** The desk is under the screen, and leans to the eyes. */
const PLACE = { x: 0, y: -0.5, z: -0.95 } as const;
/** The screen behind it is large, and so is what goes with it. */
const SCALE = 1.2;
/** A list stands so far over the middle of the bar, on the left edge of that. */
const LIST = { x: -0.144, y: 0.08 } as const;
const BAR_WIDTH = 620;
const PLAY_SIZE = 62;
/** A longer callsign would push the other keys away. */
const MOST_LETTERS = 12;

/** What a thumb does in a second, pushed all the way. */
const TURNS_PIXELS = 420;
const ZOOMS = 1.4;
/** A thumb goes on by a step at a time: each one is a cut. */
const SKIPS = { seconds: 2, everySeconds: 0.25 } as const;

/** A missile is nobody's. */
const MISSILE = "#ffffff";
const NOTHING: readonly never[] = [];
const END: readonly GlassGroup[] = [
  [{ id: "skip", name: "Skip", words: "Skip", press: skipEnd }],
];

const showOf = (): Show => {
  if (useDogfight.getState().stage === "fight") return "live";

  return useFlightReplay.getState().flight === null ? "end" : "film";
};

const shorten = (name: string): string =>
  name.length > MOST_LETTERS ? `${name.slice(0, MOST_LETTERS - 1)}…` : name;

/** The keys under the screen, which the page has under its picture. */
export class CinemaDesk extends Group implements Panel {
  protected readonly _dogfight: Dogfight;
  protected readonly _film: FilmBar;
  protected readonly _bar = new GlassBar(BAR_WIDTH);
  protected readonly _list = new GlassList();
  protected readonly _boards: readonly (FilmBar | GlassBar | GlassList)[];
  protected _show: Show = "end";
  /** Which list is open */
  protected _choice: Choice | null = null;
  protected _untilSkip = 0;

  constructor(dogfight: Dogfight) {
    super();
    this._dogfight = dogfight;
    this._film = new FilmBar({
      film: dogfight.film,
      groups: () => [this._seenKeys(), this._playKeys(), this._speedKeys()],
    });
    this._boards = [this._list, this._film, this._bar];
    this._list.position.set(LIST.x, LIST.y, 0);
    this.add(...this._boards);
    this.position.set(PLACE.x, PLACE.y, PLACE.z);
    this.scale.setScalar(SCALE);
    this.lookAt(0, 0, 0);
  }

  /** Has the keys be those of what is shown now. */
  follow(): void {
    const show = showOf();

    if (show !== this._show) this._choice = null;
    this._show = show;
    this._film.follow();
    this._film.visible = show === "film";
    this._bar.say(
      show === "live" ? this._liveKeys() : show === "end" ? END : NOTHING,
    );
    this._list.say(this._rows());
  }

  meet(raycaster: Raycaster): Met | null {
    return meetFirst(raycaster, this._boards);
  }

  light(items: readonly (Item | null)[]): void {
    for (const board of this._boards) board.light(items);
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
    if (this._choice !== null) this._choice = null;
    else if (this._show === "film") this._dogfight.film.close();
    else if (this._show === "end") skipEnd();
  }

  override dispose(): void {
    for (const board of this._boards) board.dispose();
  }

  protected _toggle(choice: Choice): void {
    this._choice = this._choice === choice ? null : choice;
  }

  /** From where it is seen: its list opens over it. */
  protected _cameraKey(): GlassKey {
    const { shot } = useFlightReplay.getState();
    const { angle } = useSpectator.getState();
    const seen = this._show === "live" ? angle : shot;

    return {
      id: "camera",
      name: "Camera",
      icon: "camera",
      // A replay has no room for the word: the list says which it is
      ...(this._show === "live" ? { words: SHOT_WORDS[seen].name } : {}),
      isOn: this._choice === "camera",
      press: () => this._toggle("camera"),
    };
  }

  protected _seenKeys(): GlassGroup {
    const { flight, followed, missile } = useFlightReplay.getState();
    const jet = flight?.jets.find(({ who }) => who === followed);

    return [
      this._cameraKey(),
      {
        id: "followed",
        name: "Follow",
        words: shorten(
          jet?.callsign ?? (flight ? nameMissile(missile, flight) : "Missile"),
        ),
        mark: jet ? TEAM_COLORS[jet.team] : MISSILE,
        isOn: this._choice === "followed",
        press: () => this._toggle("followed"),
      },
    ];
  }

  protected _playKeys(): GlassGroup {
    const { film } = this._dogfight;
    const { isPlaying } = useFlightReplay.getState();

    return [
      {
        id: "previous",
        name: "Previous event",
        icon: "previous",
        press: () => goToMoment(film, -1),
      },
      {
        id: "play",
        name: isPlaying ? "Pause" : "Play",
        icon: isPlaying ? "pause" : "play",
        size: PLAY_SIZE,
        press: () => film.togglePlay(),
      },
      {
        id: "next",
        name: "Next event",
        icon: "next",
        press: () => goToMoment(film, 1),
      },
    ];
  }

  protected _speedKeys(): GlassGroup {
    const { film } = this._dogfight;

    return [
      {
        id: "slower",
        name: "Slower",
        icon: "less",
        press: () => changeSpeed(film, -1),
      },
      { label: "Speed", value: `${useFlightReplay.getState().speed}×` },
      {
        id: "faster",
        name: "Faster",
        icon: "greater",
        press: () => changeSpeed(film, 1),
      },
    ];
  }

  protected _liveKeys(): readonly GlassGroup[] {
    const { combat } = this._dogfight;
    const isApart = useDogfight.getState().watching !== null;

    return [
      [
        {
          id: "leave",
          name: isApart ? "Stop watching" : "Leave",
          icon: "close",
          press: () => this._dogfight.leaveFight(),
        },
        this._cameraKey(),
        {
          id: "nextJet",
          name: "Next jet",
          icon: "next",
          press: () => combat.spectator.next(),
        },
      ],
    ];
  }

  /** What the open list has. */
  protected _rows(): readonly ListRow[] {
    if (this._choice === null) return NOTHING;
    if (this._choice === "followed") return this._followedRows();

    if (this._show === "live") {
      const { angle: seen } = useSpectator.getState();

      return LIVE_ANGLES.map((angle) =>
        this._row(angle, SHOT_WORDS[angle].name, angle === seen, () =>
          useSpectator.setState({ angle }),
        ),
      );
    }

    const { shot: seen } = useFlightReplay.getState();

    return SHOTS.map((shot) =>
      this._row(shot, SHOT_WORDS[shot].name, shot === seen, () =>
        this._dogfight.film.film(shot),
      ),
    );
  }

  protected _followedRows(): readonly ListRow[] {
    const { film } = this._dogfight;
    const { flight, followed } = useFlightReplay.getState();
    const jets = (flight?.jets ?? []).map(({ who, callsign, team }) => ({
      ...this._row(who, callsign, who === followed, () => film.follow(who)),
      mark: TEAM_COLORS[team],
    }));

    if (flight?.hasMissiles !== true) return jets;

    return [...jets, ...this._missileRows(flight, MOST_ROWS - jets.length)];
  }

  /** Each missile in the air, or the next one if there are none, or too many. */
  protected _missileRows(flight: OpenFlight, most: number): readonly ListRow[] {
    const { film } = this._dogfight;
    const { airborne, missile } = useFlightReplay.getState();
    const areAll = airborne.length > 0 && airborne.length <= most;
    const listed = areAll ? airborne : airborne.slice(0, most - 1);
    const rows = listed.map((id) => ({
      ...this._row(
        `missile-${id}`,
        nameMissile(id, flight),
        id === missile,
        () => film.followMissile(id),
      ),
      mark: TEAM_COLORS[film.teamOfMissile(id)],
    }));

    if (areAll) return rows;

    const next = this._row("missile", "Next missile", false, () =>
      film.followNextMissile(),
    );

    return [...rows, { ...next, mark: MISSILE }];
  }

  /** A choice shuts its list. */
  protected _row(
    id: string,
    name: string,
    isChosen: boolean,
    choose: () => void,
  ): ListRow {
    return {
      id,
      name,
      isChosen,
      press: () => {
        choose();
        this._choice = null;
      },
    };
  }

  /** @hot */
  protected _skip(way: number, seconds: number): void {
    this._untilSkip = Math.max(this._untilSkip - seconds, 0);
    if (way === 0 || this._untilSkip > 0) return;

    this._untilSkip = SKIPS.everySeconds;
    this._dogfight.film.skip(way * SKIPS.seconds);
  }
}
