import type { Vector3Tuple } from "three";
import type { EngineReadings } from "@/jet/TwinSpool";
import { type Cabin, hearThroughCanopy, type Listener } from "../hearing";
import { type MovingPart, movingParts } from "../movingParts";
import { NOZZLES } from "../places";
import type { StrikeName } from "../strikes";
import { EngineVoice } from "./EngineVoice";
import type { Library } from "./library";
import { MotionVoice } from "./MotionVoice";
import { Output } from "./Output";
import { Ears } from "./placing";
import { AuxiliaryTurbine, CockpitAir, furnishRoom } from "./Room";
import { StrikePlayer } from "./StrikePlayer";

/** All that the sound reads of the hangar, at some moment. */
export type Hearing = {
  listener: Listener;
  isInCockpit: boolean;
  /** How far the canopy is open, 0 to 1 */
  canopyShare: number;
  /** Whether the cockpit has current */
  isPowered: boolean;
  /** How far the small turbine has run up, 0 to 1 */
  auxiliaryShare: number;
  left: Readonly<EngineReadings>;
  right: Readonly<EngineReadings>;
};

/** Of the afterburner's fuel, what has it light with a thump. */
const LIT = 0.02;

/**
 * The hangar as it is heard. It knows nothing of the page: it is told what is
 * there, and any context will do, a recording's too.
 */
export class Soundscape {
  protected readonly _context: BaseAudioContext;
  protected readonly _output: Output;
  protected readonly _ears: Ears;
  protected readonly _engines: Readonly<Record<"left" | "right", EngineVoice>>;
  protected readonly _strikes: StrikePlayer;
  protected readonly _motions: ReadonlyMap<string, MotionVoice>;
  protected readonly _auxiliary: AuxiliaryTurbine;
  protected readonly _cockpitAir: CockpitAir;
  protected readonly _cabin: Cabin = { cutoffHertz: 0, level: 1 };
  protected readonly _hearing: Hearing;
  protected readonly _wasLit = { left: false, right: false };

  /** @param hearing Written in place by who has it, and read at each update */
  constructor(context: BaseAudioContext, library: Library, hearing: Hearing) {
    const output = new Output(context, library.hall);
    const engine = (side: "left" | "right") =>
      new EngineVoice(context, library, output, side);
    const motion = (part: MovingPart): [string, MotionVoice] => [
      part.name,
      new MotionVoice(context, library, output, part),
    ];

    this._context = context;
    this._hearing = hearing;
    this._output = output;
    this._ears = new Ears(context);
    this._engines = { left: engine("left"), right: engine("right") };
    this._strikes = new StrikePlayer(context, library, output);
    this._motions = new Map(movingParts.map((part) => motion(part)));
    this._auxiliary = new AuxiliaryTurbine(context, library, output);
    this._cockpitAir = new CockpitAir(context, library, output);
    furnishRoom(context, library, output);
  }

  /** Follows the hangar: called for each frame that is drawn. */
  update(): void {
    const now = this._context.currentTime;
    const { listener, isInCockpit, canopyShare } = this._hearing;

    this._ears.follow(listener);
    hearThroughCanopy(this._cabin, isInCockpit, canopyShare);
    this._output.hearThrough(this._cabin, now);
    this._cockpitAir.update(isInCockpit && this._hearing.isPowered, now);
    this._auxiliary.update(this._hearing.auxiliaryShare, now);
    this._turn("left", now);
    this._turn("right", now);
  }

  protected _turn(side: "left" | "right", now: number): void {
    const readings = this._hearing[side];
    const isLit = readings.reheatShare > LIT;

    this._engines[side].update(readings, this._hearing.listener, now);
    if (isLit && !this._wasLit[side]) this.strike("reheat", NOZZLES[side]);
    this._wasLit[side] = isLit;
  }

  strike(name: StrikeName, place?: Readonly<Vector3Tuple>): void {
    const { listener, isInCockpit } = this._hearing;

    this._strikes.play(name, listener, isInCockpit, place);
  }

  /**
   * Has a part heard that moves in this frame.
   * @param isAtEnd Whether it has come to where it stops with a sound
   */
  move(part: MovingPart, speedShare: number, isAtEnd: boolean): void {
    this._motions.get(part.name)?.move(speedShare, this._hearing.listener);
    if (isAtEnd && part.stop) this.strike(part.stop, part.place);
  }

  /** Comes up from silence, or goes down to it. */
  fade(isUp: boolean, seconds: number): void {
    this._output.fade(isUp, this._context.currentTime, seconds);
  }
}
