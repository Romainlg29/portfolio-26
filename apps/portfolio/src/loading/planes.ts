/**
 * How the models tell their points: by what changes from one to the next, all
 * the lowest bytes first, then all the higher ones. It is no shorter by itself,
 * but brotli then makes it a third shorter than what meshopt's codec leaves.
 * `tools/hangar/pipeline/pack` writes it.
 */
export const PLANES = "PORTFOLIO_planes";

/** What a stream holds, and so what it becomes. */
type PlaneKind = "floats" | "directions" | "colors" | "triangles";

export type Planes = {
  kind: PlaneKind;
  /** Numbers a point */
  items: number;
  /** Bytes a number */
  planes: number;
  /** Points in each mesh, one after the other */
  counts: readonly number[];
  /** Of two, the step each mesh's floats are told in */
  exponents?: readonly number[];
  /** Of a direction's two numbers */
  bits?: number;
};

const BITS = 8;
const WORD_BITS = 32;
const BYTE = 0xff;
const LARGEST_SHORT = 32_767;

const sum = (counts: readonly number[]): number =>
  counts.reduce((total, count) => total + count, 0);

/** Puts the bytes of each number back together. */
const joinPlanes = (
  bytes: Uint8Array,
  numbers: number,
  planes: number,
): Int32Array => {
  const joined = new Int32Array(numbers);
  let at = 0;

  for (let plane = 0; plane < planes; plane += 1) {
    for (let i = 0; i < numbers; i += 1) {
      joined[i]! |= bytes[at++]! << (plane * BITS);
    }
  }

  return joined;
};

/** Adds up the changes of each of a point's numbers, which wrap round. */
const addUp = (changes: Int32Array, count: number, planes: number): void => {
  const spare = WORD_BITS - planes * BITS;

  for (let start = 0; start < changes.length; start += count) {
    let value = 0;

    for (let i = start; i < start + count; i += 1) {
      const change = changes[i]!;

      // The lowest bit is its sign, for a small one to have no high byte
      value += (change >>> 1) ^ -(change & 1);
      value = (value << spare) >> spare;
      changes[i] = value;
    }
  }
};

const toFloats = (
  steps: Int32Array,
  { items, counts, exponents = [] }: Planes,
): Float32Array => {
  const count = steps.length / items;
  const floats = new Float32Array(steps.length);
  let first = 0;

  for (const [mesh, points] of counts.entries()) {
    const step = 2 ** exponents[mesh]!;

    for (let i = first; i < first + points; i += 1) {
      for (let item = 0; item < items; item += 1) {
        floats[i * items + item] = steps[item * count + i]! * step;
      }
    }
    first += points;
  }

  return floats;
};

/**
 * Unfolds an octahedron: a direction is told by two numbers, and read as
 * three. They are shorts however few bits there were: three would draw two
 * meshes of one material, one in bytes and one in shorts, by one pipeline.
 */
const toDirections = (places: Int32Array, bits: number): Int16Array => {
  const count = places.length / 2;
  const directions = new Int16Array(count * 4);
  const unit = 2 ** (bits - 1) - 1;

  for (let i = 0; i < count; i += 1) {
    let x = places[i]! / unit;
    let y = places[count + i]! / unit;
    const z = 1 - Math.abs(x) - Math.abs(y);
    const fold = Math.max(-z, 0);

    x += x >= 0 ? -fold : fold;
    y += y >= 0 ? -fold : fold;

    const scale = LARGEST_SHORT / Math.hypot(x, y, z);

    directions[i * 4] = Math.round(x * scale);
    directions[i * 4 + 1] = Math.round(y * scale);
    directions[i * 4 + 2] = Math.round(z * scale);
  }

  return directions;
};

/** A tint is told by its shade, then by how far each channel is from the last. */
const toColors = (channels: Int32Array): Uint8Array => {
  const count = channels.length / 4;
  const colors = new Uint8Array(channels.length);

  for (let i = 0; i < count; i += 1) {
    const shade = channels[i]!;
    const red = shade + channels[count + i]!;
    const green = red + channels[2 * count + i]!;
    const blue = green + channels[3 * count + i]!;

    colors[i * 4] = red & BYTE;
    colors[i * 4 + 1] = green & BYTE;
    colors[i * 4 + 2] = blue & BYTE;
    colors[i * 4 + 3] = shade & BYTE;
  }

  return colors;
};

/** A corner is told by how far it is before the next point not yet used. */
const toCorners = (
  steps: Int32Array,
  { counts, planes }: Planes,
): Uint16Array | Uint32Array => {
  const corners =
    planes === 2
      ? new Uint16Array(steps.length)
      : new Uint32Array(steps.length);
  let at = 0;

  for (const count of counts) {
    let next = 0;

    for (const end = at + count; at < end; at += 1) {
      const corner = next - steps[at]!;

      corners[at] = corner;
      if (corner === next) next += 1;
    }
  }

  return corners;
};

/** What a stream of a model stands for, as glTF would have it. */
export const readPlanes = (bytes: Uint8Array, stream: Planes): ArrayBuffer => {
  const { kind, items, planes, counts, bits = BITS } = stream;
  const count = sum(counts);
  const numbers = joinPlanes(bytes, count * items, planes);

  if (kind === "triangles") {
    return toCorners(numbers, stream).buffer as ArrayBuffer;
  }

  addUp(numbers, count, planes);

  switch (kind) {
    case "floats":
      return toFloats(numbers, stream).buffer as ArrayBuffer;
    case "directions":
      return toDirections(numbers, bits).buffer as ArrayBuffer;
    case "colors":
      return toColors(numbers).buffer as ArrayBuffer;
  }
};
