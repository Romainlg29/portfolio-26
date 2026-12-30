import type { Vector3, Vector3Like } from "three";
import { LESSON_IDS, type LessonId } from "@/deck/lessons";
import type { GroundHeights, HeightSquare } from "../ground/heights";
import {
  type Battle,
  BATTLES,
  type Drill,
  DRILLS,
  type Loadout,
  type MissileKind,
  type Side,
  SIDES,
  type Skill,
  SKILLS,
  SKIES,
  type Sky,
} from "../net/messages";

/** What `crates/page` exports. */
type Exports = {
  memory: WebAssembly.Memory;
  numbers: () => number;
  text: () => number;
  shot: () => number;
  air: () => number;
  feel_air: (...terms: AirTerms) => void;
  seek_reach: (isLongRange: boolean) => void;
  /** 1 once it is done */
  advance_reach: () => number;
  ground_heights: (isNear: boolean) => number;
  ground_cells: (isNear: boolean) => number;
  ground_cell_meters: (isNear: boolean) => number;
  map_meters: () => number;
  ground_height: (x: number, z: number) => number;
  airfields: () => number;
  hang: (bytes: number, battle: number) => void;
  fly: (seconds: number) => void;
  train: (...terms: TrainingTerms) => void;
  practise: (bytes: number, drill: number, seed: number, sky: number) => void;
  tell_daily: (day: number) => number;
  fly_daily: (day: number) => void;
  tell_lesson: (lesson: number) => number;
  fly_lesson: (lesson: number, seed: number) => void;
  control: (number: number, isFiring: boolean) => void;
  be_ready: () => void;
  switch_weapon: () => void;
  launch: () => void;
  release_decoy: () => void;
  release_chaff: () => void;
  put_out_fire: () => void;
  switch_radar: () => void;
  lock: (x: number, y: number, z: number) => void;
  select: (target: number) => void;
  leave: () => void;
  step: () => void;
  report: () => number;
  record: () => number;
  file: () => number;
  make_file: (bytes: number) => number;
  learn: () => number;
  learn_guns: () => number;
  open_recording: () => number;
  show_frame: (frame: number, side: number) => number;
};

/** Where each thing is among the numbers, as `Numbers` in `crates/page`. */
export const NUMBER = {
  position: 0,
  velocity: 3,
  attitude: 6,
  rates: 10,
  throttle: 13,
  loadFactor: 14,
  angleOfAttackRadians: 15,
  controls: 16,
  /** After the `Burden`, which `hang` writes */
  airframe: 30,
  /** Right after the airframe: `SYSTEMS` */
  systems: 35,
  /** Elevons as they pitch and as they roll, split rudders, air brake */
  surfaces: 44,
  fuelKilograms: 48,
  isLimiterOff: 49,
  stamina: 50,
  /** As a view has it, and `STILL_AIR` for none */
  windSeed: 51,
  sky: 52,
  /** Of the fight: `fly` counts it on */
  step: 53,
  /** Of the controls: `jetSwitches.ts` */
  switches: 54,
  /** Both engines, the small turbine, the gear, the ice, how far the bay is
   * open, and how whole the gear and its doors are */
  systemsNow: 55,
  /** Each leg, the nose one first, and then each tyre */
  wheels: 63,
} as const;

/** Where each thing is in the shot, as `ShotNumbers` in `crates/page`. */
const SHOT = {
  from: 0,
  velocity: 3,
  target: 6,
  targetVelocity: 9,
  mostMeters: 12,
  noEscapeMeters: 13,
} as const;
const SHOT_NUMBERS = 14;
/** The wind, and how strong its gusts are. */
const AIR_NUMBERS = 4;

const NUMBERS = 69;
/** In place of a seed, where no wind blows. */
const STILL_AIR = -1;
/** As in `crates/combat/src/ground.rs`. */
const HEIGHT_STEP_METERS = 2;
const MOST_SEEDS = 2 ** 32;

const drawSeed = (): number => Math.floor(Math.random() * MOST_SEEDS);

/** What the wind of a fight is worked out from. */
export type AirOf = {
  /** Null where the air stands still */
  readonly windSeed: number | null;
  readonly sky: Sky;
};

/** The air at a place. */
export type FeltAir = {
  /** Metres a second along the world's axes, without the gusts */
  readonly wind: Vector3;
  /** How strong the gusts are, metres a second as a root mean square */
  gusts: number;
};

/** What a pilot holds: stick aft, stick right and right pedal are positive. */
export type Controls = {
  pitch: number;
  roll: number;
  yaw: number;
  /** 0 to 1, and in reheat to 1.1 */
  throttle: number;
  airbrake: number;
  isFiring: boolean;
  /** Whether the jet may be flown past what its wings can hold */
  isLimiterOff: boolean;
  /** A bit for each switch that is not as a fight begins with it */
  switches: number;
};

type Training = {
  loadout: Loadout;
  skill: Skill;
  battle?: Battle;
  sky?: Sky;
};

/** What a training fight is begun by, as the module numbers it. */
type TrainingTerms = [
  bytes: number,
  skill: number,
  seed: number,
  battle: number,
  sky: number,
];

/** Whose air is asked for, and where. */
type AirTerms = [
  windSeed: number,
  sky: number,
  x: number,
  y: number,
  z: number,
];

type Practice = { loadout: Loadout; drill: Drill; sky?: Sky };

/** Two jets as they fly just now, one of which has a missile. */
export type Shot = {
  readonly from: Vector3Like;
  readonly velocity: Vector3Like;
  readonly target: Vector3Like;
  readonly targetVelocity: Vector3Like;
};

/** From how far a missile gets to its target: from nowhere, it is 0. */
export type Reach = {
  /** To one that flies on as it does */
  mostMeters: number;
  /** To one that turns away at the launch and runs */
  noEscapeMeters: number;
};

/** The server's own rules, compiled for the page: how a jet flies and fights. */
export class Rules {
  protected readonly _exports: Exports;
  protected readonly _encoder = new TextEncoder();
  protected readonly _decoder = new TextDecoder();
  /** Where the two are for good. Asked for once: the first time takes memory */
  protected readonly _numbersAt: number;
  protected readonly _textAt: number;
  protected readonly _shotAt: number;
  protected readonly _airAt: number;
  protected _numbers = new Float32Array(0);
  protected _air = new Float32Array(0);

  constructor({ exports }: WebAssembly.Instance) {
    this._exports = exports as unknown as Exports;
    this._numbersAt = this._exports.numbers();
    this._textAt = this._exports.text();
    this._shotAt = this._exports.shot();
    this._airAt = this._exports.air();
  }

  /** The jet that is being flown. Read it anew each time: the memory moves. */
  get numbers(): Float32Array {
    const { memory } = this._exports;

    if (this._numbers.buffer !== memory.buffer) {
      this._numbers = new Float32Array(memory.buffer, this._numbersAt, NUMBERS);
    }

    return this._numbers;
  }

  /** @hot */
  hold(controls: Readonly<Controls>): void {
    const { numbers } = this;
    const { pitch, roll, yaw, throttle, airbrake, isLimiterOff, switches } =
      controls;

    numbers[NUMBER.controls] = pitch;
    numbers[NUMBER.controls + 1] = roll;
    numbers[NUMBER.controls + 2] = yaw;
    numbers[NUMBER.controls + 3] = throttle;
    numbers[NUMBER.controls + 4] = airbrake;
    numbers[NUMBER.isLimiterOff] = Number(isLimiterOff);
    numbers[NUMBER.switches] = switches;
  }

  /** Has the jet in the numbers fly on from a step of a fight, in its air. */
  putInAir({ windSeed, sky }: AirOf, step: number): void {
    const { numbers } = this;

    numbers[NUMBER.windSeed] = windSeed ?? STILL_AIR;
    numbers[NUMBER.sky] = SKIES.indexOf(sky);
    numbers[NUMBER.step] = step;
  }

  /**
   * Writes how the air of a fight moves at a place.
   * @hot
   */
  feelAir(
    target: FeltAir,
    { windSeed, sky }: AirOf,
    { x, y, z }: Vector3Like,
  ): void {
    const { memory } = this._exports;

    this._exports.feel_air(windSeed ?? STILL_AIR, SKIES.indexOf(sky), x, y, z);
    // Asked for last: the memory moves when the ground is first unpacked
    if (this._air.buffer !== memory.buffer) {
      this._air = new Float32Array(memory.buffer, this._airAt, AIR_NUMBERS);
    }
    target.wind.fromArray(this._air);
    target.gusts = this._air[3]!;
  }

  /** Flies the jet in the numbers on, by the controls that are held. */
  fly(seconds: number): void {
    this._exports.fly(seconds);
  }

  /**
   * Metres over the sea of the ground at a place, and 0 where the sea is: what
   * jets, missiles and rounds end at.
   * @hot
   */
  groundHeight(x: number, z: number): number {
    return this._exports.ground_height(x, z);
  }

  /** How far from the middle the map goes, all round, in metres. */
  get mapMeters(): number {
    return this._exports.map_meters();
  }

  /**
   * The heights of all the ground, to draw it by.
   * @param farStride Every how many corners the island's are read: 2 takes a quarter of the memory
   */
  readGround(farStride = 1): GroundHeights {
    return {
      near: this._readSquare(true, 1),
      far: this._readSquare(false, farStride),
    };
  }

  /** Begins to work out from how far a missile gets there, in place of the last. */
  seekReach(kind: MissileKind, shot: Shot): void {
    const numbers = this._shot();

    for (const name of [
      "from",
      "velocity",
      "target",
      "targetVelocity",
    ] as const) {
      const { x, y, z } = shot[name];

      numbers.set([x, y, z], SHOT[name]);
    }
    this._exports.seek_reach(kind === "aam_long_range");
  }

  /** Goes on with that by one missile flown. Null until it is done. */
  advanceReach(): Reach | null {
    if (!this._exports.advance_reach()) return null;

    const numbers = this._shot();

    return {
      mostMeters: numbers[SHOT.mostMeters]!,
      noEscapeMeters: numbers[SHOT.noEscapeMeters]!,
    };
  }

  /** Hangs a load on the jet that is flown: its weight and its drag. */
  hang(loadout: Loadout, battle: Battle = "dogfight"): void {
    this._exports.hang(this._write(loadout), BATTLES.indexOf(battle));
  }

  /** Begins a fight against a bot. */
  train({ loadout, skill, battle = "dogfight", sky = "day" }: Training): void {
    this._exports.train(
      this._write(loadout),
      SKILLS.indexOf(skill),
      drawSeed(),
      BATTLES.indexOf(battle),
      SKIES.indexOf(sky),
    );
  }

  /** Begins to fly in the playground. */
  practise({ loadout, drill, sky = "day" }: Practice): void {
    this._exports.practise(
      this._write(loadout),
      DRILLS.indexOf(drill),
      drawSeed(),
      SKIES.indexOf(sky),
    );
  }

  /** Where a jet can land, as JSON says it. */
  airfields(): unknown {
    return this._readText(this._exports.airfields());
  }

  /** What is to be done on a day, counted since 1970, as JSON says it. */
  daily(day: number): unknown {
    return this._readText(this._exports.tell_daily(day));
  }

  /** Begins to fly the challenge of a day. */
  flyDaily(day: number): void {
    this._exports.fly_daily(day);
  }

  /** How a lesson is flown, as JSON says it. */
  lesson(id: LessonId): unknown {
    return this._readText(this._exports.tell_lesson(LESSON_IDS.indexOf(id)));
  }

  /**
   * Begins to fly a lesson.
   * @param seed The server's, for one that is to count
   */
  flyLesson(id: LessonId, seed = drawSeed()): void {
    this._exports.fly_lesson(LESSON_IDS.indexOf(id), seed);
  }

  /** Hands the controls that are held to the training fight. */
  control(number: number, isFiring: boolean): void {
    this._exports.control(number, isFiring);
  }

  beReady(): void {
    this._exports.be_ready();
  }

  switchWeapon(): void {
    this._exports.switch_weapon();
  }

  launch(): void {
    this._exports.launch();
  }

  releaseDecoy(): void {
    this._exports.release_decoy();
  }

  releaseChaff(): void {
    this._exports.release_chaff();
  }

  /** Shuts the engine that burns the most for good, and puts its fire out. */
  putOutFire(): void {
    this._exports.put_out_fire();
  }

  /** Has the radar look, or be silent. */
  switchRadar(): void {
    this._exports.switch_radar();
  }

  /** Presses the helmet lock, looking so in the world, or along the nose. */
  lock(look: readonly [number, number, number] = [0, 0, 0]): void {
    this._exports.lock(...look);
  }

  /** Goes for the jet with that number. */
  select(target: number): void {
    this._exports.select(target);
  }

  leave(): void {
    this._exports.leave();
  }

  /** Has the training fight go on by a step. */
  step(): void {
    this._exports.step();
  }

  /** What the pilot knows of the training fight, as JSON says it. */
  report(): unknown {
    return this._readText(this._exports.report());
  }

  /** The training flight so far, whole: null if there is none. */
  record(): Uint8Array<ArrayBuffer> | null {
    const bytes = this._exports.record();

    if (bytes === 0) return null;

    // A copy: the next file takes its place
    return new Uint8Array(
      this._exports.memory.buffer,
      this._exports.file(),
      bytes,
    ).slice();
  }

  /**
   * Takes in what the trained bot flies by. Returns false for a model that these rules
   * cannot fly: that bot then flies as an ace does.
   */
  learn(model: Uint8Array): boolean {
    this._putFile(model);

    return this._exports.learn() !== 0;
  }

  /** As `learn`, for what it flies by where there are only guns. */
  learnGuns(model: Uint8Array): boolean {
    this._putFile(model);

    return this._exports.learn_guns() !== 0;
  }

  /** Puts a file where the rules read it. */
  private _putFile(file: Uint8Array): void {
    const at = this._exports.make_file(file.length);

    new Uint8Array(this._exports.memory.buffer, at, file.length).set(file);
  }

  /** Opens a recording, for `showFrame`. Returns how many frames it has. */
  openRecording(file: Uint8Array): number {
    const at = this._exports.make_file(file.length);

    new Uint8Array(this._exports.memory.buffer, at, file.length).set(file);

    return this._exports.open_recording();
  }

  /** A frame of the open recording, as `report` says it. Null past the end. */
  showFrame(frame: number, side: Side): unknown {
    const bytes = this._exports.show_frame(frame, SIDES.indexOf(side));

    return bytes === 0 ? null : this._readText(bytes);
  }

  protected _readText(bytes: number): unknown {
    return JSON.parse(this._decoder.decode(this._text().subarray(0, bytes)));
  }

  protected _readSquare(isNear: boolean, stride: number): HeightSquare {
    const { memory, ...exports } = this._exports;
    const all = exports.ground_cells(isNear) + 1;
    const at = exports.ground_heights(isNear);
    // Made last: the memory moves when the heights are first unpacked
    const steps = new Int16Array(memory.buffer, at, all * all);
    const cells = (all - 1) / stride;
    const corners = cells + 1;
    const heights = new Float32Array(corners * corners);

    for (let row = 0; row < corners; row += 1) {
      for (let column = 0; column < corners; column += 1) {
        heights[row * corners + column] =
          steps[(row * all + column) * stride]! * HEIGHT_STEP_METERS;
      }
    }

    return {
      heights,
      cells,
      cellMeters: exports.ground_cell_meters(isNear) * stride,
    };
  }

  protected _shot(): Float32Array {
    return new Float32Array(
      this._exports.memory.buffer,
      this._shotAt,
      SHOT_NUMBERS,
    );
  }

  protected _text(): Uint8Array {
    return new Uint8Array(this._exports.memory.buffer, this._textAt);
  }

  protected _write(value: unknown): number {
    const text = this._encoder.encode(JSON.stringify(value));

    this._text().set(text);

    return text.length;
  }
}
