import { createRandom } from "./random";

/** Something that rings, and dies away: a plate, a spring, a bell. */
export type Ring = {
  hertz: number;
  /** Where it glides to while it dies, in hertz */
  toHertz?: number;
  /** For it to fall to a third */
  fadeSeconds: number;
  level: number;
  atSeconds?: number;
  /** For it to come up; at once when left out */
  riseSeconds?: number;
};

/** A burst of noise between two pitches: a scrape, a hiss, a blast. */
export type Burst = {
  fromHertz: number;
  toHertz: number;
  fadeSeconds: number;
  level: number;
  atSeconds?: number;
  riseSeconds?: number;
};

/** What a short sound is made of. */
export type Strike = {
  seconds: number;
  rings?: readonly Ring[];
  bursts?: readonly Burst[];
};

/** Even what comes at once takes this long: a step would be a click. */
const LEAST_RISE_SECONDS = 0.0004;
/** The end is brought to nothing over this. */
const TAIL_SECONDS = 0.01;

const envelope = (seconds: number, rise: number, fade: number): number =>
  Math.min(1, seconds / Math.max(rise, LEAST_RISE_SECONDS)) *
  Math.exp(-Math.max(0, seconds - rise) / fade);

const addRing = (samples: Float32Array, ring: Ring, sampleRate: number) => {
  const { hertz, toHertz = hertz, fadeSeconds, level, riseSeconds = 0 } = ring;
  const from = Math.round((ring.atSeconds ?? 0) * sampleRate);
  let turns = 0;

  for (let i = from; i < samples.length; i += 1) {
    const seconds = (i - from) / sampleRate;
    const glide = Math.exp(-seconds / fadeSeconds);

    turns += (toHertz + (hertz - toHertz) * glide) / sampleRate;
    samples[i]! +=
      Math.sin(turns * 2 * Math.PI) *
      envelope(seconds, riseSeconds, fadeSeconds) *
      level;
  }
};

const addBurst = (
  samples: Float32Array,
  burst: Burst,
  sampleRate: number,
  random: () => number,
) => {
  const { fromHertz, toHertz, fadeSeconds, level, riseSeconds = 0 } = burst;
  const from = Math.round((burst.atSeconds ?? 0) * sampleRate);
  const low = 1 - Math.exp((-2 * Math.PI * fromHertz) / sampleRate);
  const high = 1 - Math.exp((-2 * Math.PI * toHertz) / sampleRate);
  // Narrow noise is quieter than wide: this makes them alike
  const evening = Math.sqrt(sampleRate / 2 / (toHertz - fromHertz)) * 0.8;
  let under = 0;
  let first = 0;
  let second = 0;

  for (let i = from; i < samples.length; i += 1) {
    const seconds = (i - from) / sampleRate;

    first += (random() - first) * high;
    second += (first - second) * high;
    under += (second - under) * low;
    samples[i]! +=
      (second - under) *
      evening *
      envelope(seconds, riseSeconds, fadeSeconds) *
      level;
  }
};

/** Makes the samples of a short sound. Another seed is another take of it. */
export const makeStrike = (
  { seconds, rings = [], bursts = [] }: Strike,
  sampleRate: number,
  seed: number,
): Float32Array => {
  const samples = new Float32Array(Math.round(seconds * sampleRate));
  const random = createRandom(seed);
  const tail = Math.round(TAIL_SECONDS * sampleRate);

  for (const ring of rings) {
    addRing(
      samples,
      {
        ...ring,
        hertz: ring.hertz * (1 + random() * 0.02),
        level: ring.level * (1 + random() * 0.15),
      },
      sampleRate,
    );
  }
  for (const burst of bursts) addBurst(samples, burst, sampleRate, random);
  for (let i = 0; i < tail; i += 1) {
    samples[samples.length - 1 - i]! *= i / tail;
  }

  return samples;
};
