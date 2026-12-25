import type { EngineMix } from "../engineMix";
import { Glide } from "./Glide";
import type { Library } from "./library";
import { createFilter, createGain, playLoop } from "./nodes";

/** Of the roar, what its gusts give and take. */
const GUST = 1.1;
/** Below this it is the rumble's. */
const FLOOR_HERTZ = 70;
const RUMBLE_HERTZ = 105;

/** What leaves an engine: its roar, its flame's crackle, and its rumble. */
export const createRoar = (
  context: BaseAudioContext,
  { loops }: Library,
  offsetSeconds: number,
) => {
  const out = createGain(context, 1);
  /** Goes all ways, and so is not placed */
  const rumble = createGain(context, 0);
  const noise = playLoop(context, loops.pink, offsetSeconds + 1);
  const low = playLoop(context, loops.deep, offsetSeconds);
  const shocks = playLoop(context, loops.crackle, offsetSeconds);
  const waves = playLoop(context, loops.drift, offsetSeconds + 3);
  const floor = createFilter(context, "highpass", FLOOR_HERTZ, 0.5);
  const top = createFilter(context, "lowpass", FLOOR_HERTZ, 0.3);
  const depth = createFilter(context, "lowpass", RUMBLE_HERTZ, 0.6);
  const roar = createGain(context, 0);
  const gusts = createGain(context, 0);
  const crackle = createGain(context, 0);

  noise.connect(floor).connect(top).connect(roar).connect(out);
  waves.connect(gusts).connect(roar.gain);
  shocks.connect(crackle).connect(out);
  low.connect(depth).connect(rumble);

  const levels = {
    roar: new Glide(roar.gain),
    gusts: new Glide(gusts.gain),
    crackle: new Glide(crackle.gain),
    rumble: new Glide(rumble.gain),
  };
  const pitch = new Glide(top.frequency);

  return {
    out,
    rumble,
    sources: [noise, low, shocks, waves],
    /**
     * @param brightness Of the roar's height, what is heard from here
     * @param rumbleShare Of the rumble, what comes as far as here
     * @hot
     */
    follow: (
      mix: EngineMix,
      brightness: number,
      rumbleShare: number,
      now: number,
    ): void => {
      pitch.to(mix.roarHertz * brightness, now);
      levels.roar.to(mix.roarLevel, now);
      levels.gusts.to(mix.roarLevel * GUST, now);
      levels.crackle.to(mix.crackleLevel * brightness, now);
      levels.rumble.to(mix.rumbleLevel * rumbleShare, now);
    },
  };
};
