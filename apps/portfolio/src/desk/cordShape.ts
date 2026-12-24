import {
  type BufferAttribute,
  type InterleavedBufferAttribute,
  MathUtils,
} from "three";

/** How far from the mouse the cord keeps still: past the desk's back edge. */
const HELD_ABOVE_METERS = 0.749;
/** The cord's first centimetres, which the mouse's plug keeps straight. */
const PLUG_SHARE = 0.04;
/** How far along the cord a point's neighbours are taken for its middle. */
const SMOOTHING_METERS = 0.009;
const SAMPLES = 40;
/** How much flatter or deeper the waves may be made. */
const FLATTEST = -1;
const DEEPEST = 1.6;
const HALVINGS = 12;

/** The cord's middle, at even steps from the mouse to where it is held. */
export type Bend = {
  /** Two numbers a sample: across, along */
  middles: Float32Array;
  /** Two numbers a sample: how much it follows, how far it is out of line */
  weights: Float32Array;
  lengthMeters: number;
};

const smooth = (share: number): number => {
  const clamped = Math.min(1, Math.max(0, share));

  return clamped * clamped * (3 - 2 * clamped);
};

/** How much of the mouse's way a point makes, by its share of the cord. */
const followAt = (share: number): number =>
  1 - smooth((share - PLUG_SHARE) / (1 - PLUG_SHARE));

/** None at both ends, for the waves to deepen between them only. */
const looseAt = (share: number): number =>
  smooth((share - PLUG_SHARE) * 5) * smooth((1 - share) * 5);

/** The length of the cord once the mouse has pulled it, seen from above. */
export const bentLength = (
  { middles, weights }: Omit<Bend, "lengthMeters">,
  acrossMeters: number,
  alongMeters: number,
  slack: number,
): number => {
  let length = 0;
  let beforeAcross = 0;
  let beforeAlong = 0;

  for (let i = 0; i < middles.length; i += 2) {
    const follow = weights[i]!;
    const across =
      middles[i]! + follow * acrossMeters + weights[i + 1]! * slack;
    const along = middles[i + 1]! + follow * alongMeters;

    if (i > 0) length += Math.hypot(across - beforeAcross, along - beforeAlong);
    beforeAcross = across;
    beforeAlong = along;
  }

  return length;
};

/**
 * How much deeper the cord's waves are for it to keep its length: pushed they
 * deepen, pulled they flatten.
 * @hot
 */
export const slackFor = (
  bend: Bend,
  acrossMeters: number,
  alongMeters: number,
): number => {
  let flatter = FLATTEST;
  let deeper = DEEPEST;

  for (let i = 0; i < HALVINGS; i += 1) {
    const slack = (flatter + deeper) / 2;

    const length = bentLength(bend, acrossMeters, alongMeters, slack);

    if (length > bend.lengthMeters) deeper = slack;
    else flatter = slack;
  }

  return (flatter + deeper) / 2;
};

type Points = BufferAttribute | InterleavedBufferAttribute;

/**
 * Reads the cord off its points. It runs along the desk's depth, from the
 * mouse to the back edge, so a point's place along it is its share of that.
 * @param position The whole mesh's points
 * @param points Which of them are the cord's
 */
export const measureCord = (position: Points, points: readonly number[]) => {
  const onDesk = points.filter(
    (point) => position.getY(point) > HELD_ABOVE_METERS,
  );
  const alongs = onDesk.map((point) => position.getZ(point));
  const start = Math.max(...alongs);
  const depth = start - Math.min(...alongs);

  /** The cord's middle at a depth, from the points round it. */
  const acrossAt = (along: number): number => {
    let total = 0;
    let sum = 0;

    for (const point of onDesk) {
      const steps = (position.getZ(point) - along) / SMOOTHING_METERS;
      const weight = Math.exp(-0.5 * steps * steps) + 1e-12;

      total += weight;
      sum += weight * position.getX(point);
    }

    return sum / total;
  };

  const middles = new Float32Array(SAMPLES * 2);

  for (let i = 0; i < SAMPLES; i += 1) {
    const along = start - (depth * i) / (SAMPLES - 1);

    middles.set([acrossAt(along), along], i * 2);
  }

  const first = middles[0]!;
  const last = middles.at(-2)!;

  /** What a point at a depth is told: how much it follows, and its wave. */
  const weigh = (along: number): [follow: number, wave: number] => {
    const share = (start - along) / depth;
    const sample = Math.min(
      SAMPLES - 2,
      Math.max(0, Math.floor(share * (SAMPLES - 1))),
    );
    const across = MathUtils.mapLinear(
      along,
      middles[sample * 2 + 1]!,
      middles[sample * 2 + 3]!,
      middles[sample * 2]!,
      middles[sample * 2 + 2]!,
    );
    const straight = MathUtils.lerp(first, last, share);

    return [followAt(share), (across - straight) * looseAt(share)];
  };

  const weights = new Float32Array(position.count * 2);
  const samples = new Float32Array(SAMPLES * 2);

  for (const point of onDesk) {
    weights.set(weigh(position.getZ(point)), point * 2);
  }

  for (let i = 0; i < SAMPLES; i += 1) {
    samples.set(weigh(middles[i * 2 + 1]!), i * 2);
  }

  const shape = { middles, weights: samples };
  const bend: Bend = { ...shape, lengthMeters: bentLength(shape, 0, 0, 0) };

  return { weights, bend };
};
