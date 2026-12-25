import type { EngineMix } from "../engineMix";
import { Glide } from "./Glide";
import type { Library } from "./library";
import { createFilter, createGain, playLoop, playTone } from "./nodes";

const FAN_TONE = [1, 0.32, 0.12];
const CORE_TONE = [1, 0.18];
/** A saw of shocks: no two blades are alike, and so not all its teeth are. */
const BUZZ_TONE = [0.5, 0.75, 0.4, 0.62, 0.3, 0.42, 0.33, 0.2, 0.26, 0.12];

/** How far a shaft's pitch wanders, in hundredths of a semitone. */
const WANDER_CENTS = 80;
/** Blades tear the air as they pass it: a band of noise as wide as this. */
const BLADE_SHARPNESS = 14;
/** Of a whine, how loud its band is: noise so narrow is faint. */
const BLADE_NOISE = 9;
/** The noise of the air drawn in follows the fan's pitch from below. */
const INLET_HERTZ = 300;
const INLET_SHARE = 0.35;

/** What turns in an engine, and the air it draws in. */
export const createWhine = (
  context: BaseAudioContext,
  { loops }: Library,
  offsetSeconds: number,
) => {
  const out = createGain(context, 1);
  const fan = playTone(context, FAN_TONE);
  const core = playTone(context, CORE_TONE);
  const buzz = playTone(context, BUZZ_TONE);
  const air = playLoop(context, loops.pink, offsetSeconds);
  const waves = playLoop(context, loops.drift, offsetSeconds);
  const wander = createGain(context, WANDER_CENTS);
  const inlet = createFilter(context, "bandpass", 2 * INLET_HERTZ, 0.7);

  const fanBand = createFilter(context, "bandpass", 1000, BLADE_SHARPNESS);
  const coreBand = createFilter(context, "bandpass", 1000, BLADE_SHARPNESS);

  const goesTo = (source: AudioNode): Glide => {
    const level = createGain(context, 0);

    source.connect(level).connect(out);

    return new Glide(level.gain);
  };
  const levels = {
    fan: goesTo(fan),
    core: goesTo(core),
    buzz: goesTo(buzz),
    inlet: goesTo(air.connect(inlet)),
    fanBand: goesTo(air.connect(fanBand)),
    coreBand: goesTo(air.connect(coreBand)),
  };
  const pitches = {
    fan: new Glide(fan.frequency),
    core: new Glide(core.frequency),
    buzz: new Glide(buzz.frequency),
    inlet: new Glide(inlet.frequency),
    fanBand: new Glide(fanBand.frequency),
    coreBand: new Glide(coreBand.frequency),
  };

  waves.connect(wander);
  for (const shaft of [fan, core, buzz]) wander.connect(shaft.detune);

  return {
    out,
    sources: [fan, core, buzz, air, waves],
    /**
     * @param trim What of its speed this engine turns at, about 1
     * @hot
     */
    follow: (mix: EngineMix, trim: number, now: number): void => {
      pitches.fan.to(mix.fanHertz * trim, now);
      pitches.core.to(mix.coreHertz * trim, now);
      pitches.buzz.to(mix.buzzHertz * trim, now);
      pitches.inlet.to(INLET_HERTZ + mix.fanHertz * INLET_SHARE, now);
      pitches.fanBand.to(mix.fanHertz * trim, now);
      pitches.coreBand.to(mix.coreHertz * trim, now);
      levels.fan.to(mix.fanLevel, now);
      levels.core.to(mix.coreLevel, now);
      levels.buzz.to(mix.buzzLevel, now);
      levels.inlet.to(mix.inletLevel, now);
      levels.fanBand.to(mix.fanLevel * BLADE_NOISE, now);
      levels.coreBand.to(mix.coreLevel * BLADE_NOISE, now);
    },
  };
};
