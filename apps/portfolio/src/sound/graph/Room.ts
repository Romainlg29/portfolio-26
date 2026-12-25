import type { Vector3Tuple } from "three";
import { AUXILIARY_AT, LAMPS } from "../places";
import { Glide } from "./Glide";
import type { Library } from "./library";
import { createFilter, createGain, playLoop, playTone } from "./nodes";
import type { Output } from "./Output";
import { createPanner } from "./placing";

/** The mains' hum, twice its fifty hertz, as a lamp's ballast has it. */
const MAINS_HERTZ = 100;
const LAMP_TONE = [0.5, 0.36, 0.2, 0.22, 0.12, 0.1, 0.1, 0.05, 0.05, 0.03];
const LAMP_LEVEL = 0.0055;
const AIR_LEVEL = 0.011;

/** The cockpit's own: the fans that cool it, and its inverter at 400 hertz. */
const COOLING_LEVEL = 0.022;
const INVERTER_LEVEL = 0.0015;

/** The lamps' hum, each from its place. */
const hangLamps = (context: BaseAudioContext, output: Output): void => {
  const hum = playTone(context, LAMP_TONE, MAINS_HERTZ);
  const level = createGain(context, LAMP_LEVEL);

  hum.connect(level);
  for (const place of LAMPS) {
    level.connect(createPanner(context, place, 3)).connect(output.outside);
  }
};

/** The air of a large hall: hardly there, and not the same in both ears. */
const fillWithAir = (
  context: BaseAudioContext,
  { loops }: Library,
  output: Output,
): void => {
  const sides = context.createChannelMerger(2);
  const dull = createFilter(context, "lowpass", 210, 0.3);
  const level = createGain(context, AIR_LEVEL);

  for (const side of [0, 1] as const) {
    playLoop(context, loops.pink, side * 2.6).connect(sides, 0, side);
  }
  sides.connect(dull).connect(level).connect(output.outside);
};

/** What is under the canopy with the pilot, while there is current. */
export class CockpitAir {
  protected readonly _level: Glide;

  constructor(context: BaseAudioContext, { loops }: Library, output: Output) {
    const gain = createGain(context, 0);
    const vents = createFilter(context, "bandpass", 900, 0.35);
    const inverter = playTone(context, [1, 0.3, 0.2], 400);

    playLoop(context, loops.pink, 1.3).connect(vents).connect(gain);
    inverter
      .connect(createGain(context, INVERTER_LEVEL / COOLING_LEVEL))
      .connect(gain);
    gain.connect(output.inside);
    this._level = new Glide(gain.gain, 0.4);
  }

  /** @hot */
  update(isRunning: boolean, now: number): void {
    this._level.to(isRunning ? COOLING_LEVEL : 0, now);
  }
}

const AUXILIARY_TONE = [1, 0.4, 0.25, 0.1];
const AUXILIARY_HERTZ = 1480;

/** The small turbine that starts the engines: a kettle in the jet's back. */
export class AuxiliaryTurbine {
  protected readonly _whine: Glide;
  protected readonly _pitch: Glide;
  protected readonly _blow: Glide;

  constructor(context: BaseAudioContext, { loops }: Library, output: Output) {
    const place: Readonly<Vector3Tuple> = AUXILIARY_AT;
    const panner = createPanner(context, place, 4);
    const turbine = playTone(context, AUXILIARY_TONE);
    const whine = createGain(context, 0);
    const blow = createGain(context, 0);
    const exhaust = createFilter(context, "bandpass", 700, 0.4);
    const hall = createGain(context, 0.2);

    turbine.connect(whine).connect(panner);
    playLoop(context, loops.pink, 4).connect(exhaust).connect(blow);
    blow.connect(panner).connect(output.outside);
    blow.connect(hall).connect(output.hall);
    this._whine = new Glide(whine.gain);
    this._pitch = new Glide(turbine.frequency);
    this._blow = new Glide(blow.gain);
  }

  /**
   * @param share How far it has run up, 0 to 1
   * @hot
   */
  update(share: number, now: number): void {
    this._pitch.to(AUXILIARY_HERTZ * share, now);
    this._whine.to(0.05 * Math.min(1, share * 3), now);
    this._blow.to(0.42 * share * share, now);
  }
}

/** The hangar when nothing runs in it. */
export const furnishRoom = (
  context: BaseAudioContext,
  library: Library,
  output: Output,
): void => {
  hangLamps(context, output);
  fillWithAir(context, library, output);
};
