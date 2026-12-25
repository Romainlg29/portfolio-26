import type { Steps } from "@/scene/steps";
import { createRandom } from "./random";

/** How loud every loop is, as the root of its mean square. */
export const LOOP_LEVEL = 0.2;
/** Where a loop's end is mixed into its start, for it to have no seam. */
const SEAM_SECONDS = 0.25;
/** Samples made between two pauses. */
const SLICE = 16_384;

/** What a loop is made of: called for each sample, at some sample rate. */
type Source = (random: () => number, sampleRate: number) => () => number;

/** Every octave as loud as the next: Paul Kellet's filter of white noise. */
const pink: Source = (random) => {
  let slow = 0;
  let middle = 0;
  let quick = 0;

  return () => {
    const white = random();

    slow = 0.99765 * slow + white * 0.099046;
    middle = 0.963 * middle + white * 0.2965164;
    quick = 0.57 * quick + white * 1.0526913;

    return slow + middle + quick + white * 0.1848;
  };
};

/** Louder the lower it is, down to some 25 Hz: what is felt of a jet. */
const deep: Source = (random, sampleRate) => {
  const keep = Math.exp((-2 * Math.PI * 25) / sampleRate);
  let value = 0;

  return () => {
    value = value * keep + random();

    return value;
  };
};

/** A few waves a second: how a flame and a shaft are never quite steady. */
const drift: Source = (random, sampleRate) => {
  const share = 1 - Math.exp((-2 * Math.PI * 5) / sampleRate);
  let first = 0;
  let second = 0;

  return () => {
    first += (random() - first) * share;
    second += (first - second) * share;

    return second;
  };
};

const CRACKS_PER_SECOND = 130;

/**
 * An afterburner's crackle: shocks, each a sudden rise that falls away more
 * slowly, few of them loud and most of them not.
 */
const crackle: Source = (random, sampleRate) => {
  const chance = CRACKS_PER_SECOND / sampleRate;
  const fall = Math.exp(-1 / (0.0007 * sampleRate));
  const recover = Math.exp(-1 / (0.004 * sampleRate));
  let shock = 0;
  let hollow = 0;

  return () => {
    if ((random() + 1) / 2 < chance) {
      const size = ((random() + 1) / 2) ** 3 + 0.08;

      shock += size;
      hollow += size * 0.18;
    }
    shock *= fall;
    hollow *= recover;

    return shock - hollow;
  };
};

const SOURCES = { pink, deep, drift, crackle } as const;

export type LoopName = keyof typeof SOURCES;

/** Mixes the end into the start, takes out any offset, and sets the level. */
const finishLoop = (samples: Float32Array, length: number): Float32Array => {
  const seam = samples.length - length;
  const loop = samples.slice(0, length);

  for (let i = 0; i < seam; i += 1) {
    const share = i / seam;

    loop[i] =
      samples[i]! * Math.sqrt(share) +
      samples[length + i]! * Math.sqrt(1 - share);
  }

  let sum = 0;
  let squares = 0;

  for (const value of loop) sum += value;

  const mean = sum / length;

  for (const value of loop) squares += (value - mean) ** 2;

  const scale = LOOP_LEVEL / Math.sqrt(squares / length);

  return loop.map((value) => (value - mean) * scale);
};

/** Makes a noise that goes on for ever: its end runs into its start. */
export const makeLoop = function* (
  name: LoopName,
  seconds: number,
  sampleRate: number,
): Steps<Float32Array> {
  const length = Math.round(seconds * sampleRate);
  const seam = Math.round(SEAM_SECONDS * sampleRate);
  const samples = new Float32Array(length + seam);
  const next = SOURCES[name](createRandom(name.length * 97), sampleRate);

  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = next();
    if (i % SLICE === 0) yield;
  }

  return finishLoop(samples, length);
};
