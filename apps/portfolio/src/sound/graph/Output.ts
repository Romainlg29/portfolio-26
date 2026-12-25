import type { Cabin } from "../hearing";
import { Glide } from "./Glide";

/** Never louder than this, whatever comes in: a decibel under full scale. */
const CEILING = 0.89;
/** Up to here what comes in is left as it is. */
const STRAIGHT = 0.62;
/** What the curve takes in at most, before it is cut for good. */
const CURVE_RANGE = 3;
const CURVE_POINTS = 4097;

/** Bends what is too loud, rather than cut it: the last net of the output. */
export const bendLoud = (value: number): number => {
  const size = Math.abs(value);

  if (size <= STRAIGHT) return value;

  const room = CEILING - STRAIGHT;

  return (
    Math.sign(value) * (STRAIGHT + room * Math.tanh((size - STRAIGHT) / room))
  );
};

const createCurve = (): Float32Array<ArrayBuffer> =>
  Float32Array.from({ length: CURVE_POINTS }, (_value, index) =>
    bendLoud(((index / (CURVE_POINTS - 1)) * 2 - 1) * CURVE_RANGE),
  );

const createCompressor = (
  context: BaseAudioContext,
  options: DynamicsCompressorOptions,
): DynamicsCompressorNode => {
  const compressor = context.createDynamicsCompressor();

  compressor.threshold.value = options.threshold!;
  compressor.knee.value = options.knee!;
  compressor.ratio.value = options.ratio!;
  compressor.attack.value = options.attack!;
  compressor.release.value = options.release!;

  return compressor;
};

/** Browsers' compressors make up for what they take: this gives it back. */
const LEVEL = 0.3;

/**
 * The way out: what the hangar sounds like through the canopy, what is inside
 * it as it is, and then what keeps the whole at a level that hurts nobody.
 */
export class Output {
  /** For what is in the hangar */
  readonly outside: GainNode;
  /** For what is in the visitor's own hands, or in the cockpit with them */
  readonly inside: GainNode;
  /** For what the hall gives back */
  readonly hall: ConvolverNode;

  protected readonly _master: GainNode;
  protected readonly _cutoff: Glide;
  protected readonly _level: Glide;

  constructor(context: BaseAudioContext, answer: AudioBuffer) {
    const cabin = context.createBiquadFilter();
    const glue = createCompressor(context, {
      threshold: -16,
      knee: 14,
      ratio: 2,
      attack: 0.03,
      release: 0.35,
    });
    const level = context.createGain();
    const limiter = createCompressor(context, {
      threshold: -7,
      knee: 3,
      ratio: 20,
      attack: 0.002,
      release: 0.16,
    });
    const range = context.createGain();
    const net = context.createWaveShaper();

    this.outside = context.createGain();
    this.inside = context.createGain();
    this.hall = context.createConvolver();
    this.hall.buffer = answer;
    this._master = context.createGain();

    cabin.type = "lowpass";
    cabin.frequency.value = 20_000;
    cabin.Q.value = 0.4;
    level.gain.value = LEVEL;
    range.gain.value = 1 / CURVE_RANGE;
    net.curve = createCurve();
    this._master.gain.value = 0;

    this.hall.connect(this.outside);
    this.outside.connect(cabin).connect(glue);
    this.inside.connect(glue);
    glue
      .connect(level)
      .connect(limiter)
      .connect(range)
      .connect(net)
      .connect(this._master)
      .connect(context.destination);

    this._cutoff = new Glide(cabin.frequency, 0.08);
    this._level = new Glide(this.outside.gain, 0.08);
  }

  /** @hot */
  hearThrough({ cutoffHertz, level }: Cabin, now: number): void {
    this._cutoff.to(cutoffHertz, now);
    this._level.to(level, now);
  }

  /** Comes up from silence, or goes down to it, over some seconds. */
  fade(isUp: boolean, now: number, seconds: number): void {
    const { gain } = this._master;

    gain.cancelScheduledValues(now);
    // Four time constants are as good as there
    gain.setTargetAtTime(isUp ? 1 : 0, now, seconds / 4);
  }
}
