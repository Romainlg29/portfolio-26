import type { Steps } from "@/scene/steps";
import { createRandom } from "./random";

/**
 * How the hangar answers a clap: 53 by 42 metres of steel under a roof 14.6 m
 * high. The low goes on for some three seconds, and the high dies in the air.
 */
const BANDS = [
  { upToHertz: 220, fadeSeconds: 3.6, level: 2.4 },
  { upToHertz: 1500, fadeSeconds: 2.5, level: 1 },
  { upToHertz: 6000, fadeSeconds: 1.1, level: 0.42 },
] as const;

export const HALL_SECONDS = 3.4;

/** Floor, roof and walls, then the walls again: metres of way, and strength. */
const ECHOES = [
  [5.2, 0.7],
  [11.5, 0.5],
  [17.8, 0.62],
  [25.3, 0.46],
  [31.9, 0.4],
  [42, 0.46],
  [53, 0.36],
  [84, 0.24],
  [126, 0.13],
] as const;

const SOUND_METERS_PER_SECOND = 343;
/** The room fills up for as long as this. */
const FILLING_SECONDS = 0.035;
const SLICE = 8192;
/** A thousandth of the pressure: sixty decibels. */
const FADED = Math.log(1000);

/** Adds the echoes that can still be told apart, longer on one side. */
const addEchoes = (samples: Float32Array, sampleRate: number, side: number) => {
  const random = createRandom(5 + side);

  for (const [meters, strength] of ECHOES) {
    const seconds = meters / SOUND_METERS_PER_SECOND;
    const at = Math.round(
      (seconds * (1 + side * 0.06) + 0.002 * random()) * sampleRate,
    );

    // A wall of ribbed sheet gives a small rattle, not one clean clap
    for (let i = 0; i < 0.003 * sampleRate; i += 1) {
      const fade = Math.exp(-i / (0.0008 * sampleRate));

      samples[at + i]! += random() * strength * fade * 1.6;
    }
  }
};

/** One ear's answer. Two of them differ, which is what sounds wide. */
export const makeHall = function* (
  sampleRate: number,
  side: 0 | 1,
): Steps<Float32Array> {
  const samples = new Float32Array(Math.round(HALL_SECONDS * sampleRate));
  const random = createRandom(31 + side);
  const shares = BANDS.map(
    ({ upToHertz }) => 1 - Math.exp((-2 * Math.PI * upToHertz) / sampleRate),
  );
  const fades = BANDS.map(({ fadeSeconds }) =>
    Math.exp(-FADED / (fadeSeconds * sampleRate)),
  );
  const levels = BANDS.map(({ level }) => level);
  const below = [0, 0, 0];

  for (let i = 0; i < samples.length; i += 1) {
    const white = random();
    let sum = 0;
    let lower = 0;

    for (let band = 0; band < below.length; band += 1) {
      below[band]! += (white - below[band]!) * shares[band]!;
      sum += (below[band]! - lower) * levels[band]!;
      lower = below[band]!;
      levels[band]! *= fades[band]!;
    }
    samples[i] = sum * Math.min(1, i / (FILLING_SECONDS * sampleRate));
    if (i % SLICE === 0) yield;
  }
  addEchoes(samples, sampleRate, side);

  // The very end has no edge to hear
  const last = Math.round(0.2 * sampleRate);

  for (let i = 0; i < last; i += 1) {
    samples[samples.length - 1 - i]! *= i / last;
  }

  return samples;
};
