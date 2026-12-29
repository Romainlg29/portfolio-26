import { Quaternion, Vector3 } from "three";

/** How often a place is kept. Between two the way is as good as straight. */
export const SAMPLE_SECONDS = 0.2;
/** What takes longer is no race any more. */
const MOST_SAMPLES = 90 / SAMPLE_SECONDS;
/** Three of the place, and four of the attitude. */
const NUMBERS = 7;
/** Half a metre is less than a wing: 16 km each way fit. */
const STEPS_A_METER = 2;
const MOST_STEP = 32_767;

const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, -1);

const place = new Vector3();
const attitude = new Quaternion();
const after = new Quaternion();

/** Where a goal was begun, and which way the jet flew over the ground there. */
export class Start {
  readonly position = new Vector3();
  /** Turns what is north of the start to where the jet flew */
  readonly turn = new Quaternion();

  set(position: Vector3, heading: Vector3): void {
    this.position.copy(position);
    this.turn.setFromUnitVectors(AHEAD, heading);
    // Right behind it, any way round would do: only the level one is wanted
    if (heading.z > 0.999_999) this.turn.setFromAxisAngle(UP, Math.PI);
  }
}

/** How one goal was flown, as seen from its start: it can be flown from any other. */
export type Track = { seconds: number; samples: Int16Array };

const toStep = (value: number): number =>
  Math.round(Math.min(Math.max(value, -MOST_STEP), MOST_STEP));

/** Keeps how a goal is flown while it is. */
export class TrackRecorder {
  protected readonly _start = new Start();
  protected readonly _back = new Quaternion();
  protected readonly _samples = new Int16Array(MOST_SAMPLES * NUMBERS);
  protected _count = 0;
  protected _isLost = false;

  begin(position: Vector3, heading: Vector3): void {
    this._start.set(position, heading);
    this._back.copy(this._start.turn).invert();
    this._count = 0;
    this._isLost = false;
  }

  /**
   * Takes in where the jet is, once it is time to.
   * @hot
   */
  add(seconds: number, position: Vector3, flown: Quaternion): void {
    if (this._isLost || seconds < this._count * SAMPLE_SECONDS) return;

    place
      .subVectors(position, this._start.position)
      .applyQuaternion(this._back)
      .multiplyScalar(STEPS_A_METER);

    const isFar =
      Math.max(Math.abs(place.x), Math.abs(place.y), Math.abs(place.z)) >
      MOST_STEP;

    if (isFar || this._count >= MOST_SAMPLES) {
      this._isLost = true;

      return;
    }

    attitude.multiplyQuaternions(this._back, flown);

    const at = this._count * NUMBERS;
    const { _samples: samples } = this;

    samples[at] = toStep(place.x);
    samples[at + 1] = toStep(place.y);
    samples[at + 2] = toStep(place.z);
    samples[at + 3] = toStep(attitude.x * MOST_STEP);
    samples[at + 4] = toStep(attitude.y * MOST_STEP);
    samples[at + 5] = toStep(attitude.z * MOST_STEP);
    samples[at + 6] = toStep(attitude.w * MOST_STEP);
    this._count += 1;
  }

  /** What was flown, or null where it went on for too long or too far. */
  end(seconds: number): Track | null {
    if (this._isLost || this._count < 2) return null;

    return { seconds, samples: this._samples.slice(0, this._count * NUMBERS) };
  }
}

/**
 * Where a track goes by after so many seconds, flown from a start.
 * @returns Whether it goes on until then
 * @hot
 */
export const placeOnTrack = (
  { samples }: Track,
  start: Start,
  seconds: number,
  target: { position: Vector3; attitude: Quaternion },
): boolean => {
  const last = samples.length / NUMBERS - 1;
  const now = Math.min(Math.max(seconds / SAMPLE_SECONDS, 0), last);
  const at = Math.min(Math.floor(now), last - 1);
  const share = now - at;
  const from = at * NUMBERS;
  const to = from + NUMBERS;

  target.position
    .set(samples[from]!, samples[from + 1]!, samples[from + 2]!)
    .lerp(place.set(samples[to]!, samples[to + 1]!, samples[to + 2]!), share)
    .divideScalar(STEPS_A_METER)
    .applyQuaternion(start.turn)
    .add(start.position);
  attitude
    .set(
      samples[from + 3]!,
      samples[from + 4]!,
      samples[from + 5]!,
      samples[from + 6]!,
    )
    .normalize();
  after
    .set(samples[to + 3]!, samples[to + 4]!, samples[to + 5]!, samples[to + 6]!)
    .normalize();
  target.attitude.multiplyQuaternions(start.turn, attitude.slerp(after, share));

  return seconds / SAMPLE_SECONDS <= last;
};

/** A track as text can carry it. */
export const writeTrack = ({ samples }: Track): string => {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);

  for (const [index, value] of samples.entries()) {
    view.setInt16(index * 2, value, true);
  }

  return btoa(Array.from(bytes, (byte) => String.fromCodePoint(byte)).join(""));
};

/** Reads one again, or null for what is none. */
export const readTrack = (seconds: number, text: string): Track | null => {
  try {
    const bytes = Uint8Array.from(atob(text), (letter) =>
      letter.codePointAt(0)!,
    );
    const count = bytes.length / 2;

    if (count % NUMBERS !== 0 || count < NUMBERS * 2) return null;

    const view = new DataView(bytes.buffer);
    const samples = Int16Array.from({ length: count }, (_none, index) =>
      view.getInt16(index * 2, true),
    );

    return { seconds, samples };
  } catch {
    return null;
  }
};
