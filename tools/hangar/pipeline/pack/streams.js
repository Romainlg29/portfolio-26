// Points of a kind, one after the other for a whole file, as `readPlanes` of
// the page reads them back: see its `planes.ts`

const FLOAT = 5126;
const SHORT = 5122;
const UNSIGNED_BYTE = 5121;
const UNSIGNED_SHORT = 5123;
const UNSIGNED_INT = 5125;
const LARGEST_BYTE = 255;
const LARGEST_SHORT = 65_535;
const WORD_BITS = 32;
const BITS = 8;
/** Bytes of a place: eight million steps each way. */
const FLOAT_PLANES = 3;

const toPlanes = (numbers, planes) => {
  const bytes = new Uint8Array(numbers.length * planes);
  let at = 0;

  for (let plane = 0; plane < planes; plane += 1) {
    for (const number of numbers) bytes[at++] = (number >>> (plane * BITS)) & LARGEST_BYTE;
  }

  return bytes;
};

/** What changes from each number to the next, its sign in the lowest bit. */
const changesOf = (column, planes) => {
  const spare = WORD_BITS - planes * BITS;
  let last = 0;

  return column.map((value) => {
    const change = ((value - last) << spare) >> spare;

    last = value;

    return (change << 1) ^ (change >> 31);
  });
};

/** A direction as two places on an octahedron, the nearest to it there are. */
const foldDirection = (x, y, z, unit) => {
  const length = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const fold = (value, other) => (1 - Math.abs(other)) * (value >= 0 ? 1 : -1);
  const [across, up] = [x / length, y / length];
  const [u, v] = z >= 0 ? [across, up] : [fold(across, up), fold(up, across)];

  return [Math.round(u * unit), Math.round(v * unit)];
};

/** Every kind: how it is told, and what it is once it is read. */
const KINDS = {
  floats: (items) => ({
    told: { kind: "floats", items, planes: FLOAT_PLANES },
    read: { componentType: FLOAT, stride: items * 4 },
    rows: function* (values, { exponent }) {
      for (let at = 0; at < values.length; at += items) {
        const steps = Array.from(values.subarray(at, at + items), (value) => Math.round(value / 2 ** exponent));

        if (steps.some((step) => Math.abs(step) >= 2 ** 23)) {
          throw new Error(`${values.subarray(at, at + items)} is too far for steps of 2^${exponent}`);
        }
        yield steps;
      }
    },
  }),
  directions: (bits) => ({
    told: { kind: "directions", items: 2, planes: bits <= BITS ? 1 : 2, bits },
    read: { componentType: SHORT, stride: 8, normalized: true },
    rows: function* (values) {
      for (let at = 0; at < values.length; at += 3) {
        yield foldDirection(values[at], values[at + 1], values[at + 2], 2 ** (bits - 1) - 1);
      }
    },
  }),
  colors: () => ({
    told: { kind: "colors", items: 4, planes: 1 },
    read: { componentType: UNSIGNED_BYTE, stride: 4, normalized: true },
    // Three, five and fifteen go into 255, so white stays white
    rows: function* (values, { step = 1 }) {
      for (let at = 0; at < values.length; at += 4) {
        const [red, green, blue, shade] = Array.from(
          values.subarray(at, at + 4),
          (value) => Math.round((Math.min(value, 1) * LARGEST_BYTE) / step) * step,
        );

        yield [shade, red - shade, green - red, blue - green];
      }
    },
  }),
};

/** Points of one kind. `add` says where they will be once they are read. */
class PointStream {
  constructor({ told, read, rows }) {
    this.told = told;
    this.read = read;
    this.rows = rows;
    this.columns = Array.from({ length: told.items }, () => []);
    this.counts = [];
    this.exponents = [];
  }

  get count() {
    return this.columns[0].length;
  }

  add(values, options = {}) {
    const { stride, ...read } = this.read;
    const first = this.count;

    for (const row of this.rows(values, options)) {
      for (const [item, value] of row.entries()) this.columns[item].push(value);
    }
    this.counts.push(this.count - first);
    if (options.exponent !== undefined) this.exponents.push(options.exponent);

    return { ...read, byteOffset: first * stride };
  }

  encode() {
    const { planes } = this.told;

    return {
      bytes: toPlanes(this.columns.flatMap((column) => changesOf(column, planes)), planes),
      byteStride: this.read.stride,
      byteLength: this.count * this.read.stride,
      told: {
        ...this.told,
        counts: this.counts,
        ...(this.exponents.length > 0 && { exponents: this.exponents }),
      },
    };
  }
}

/** The corners of every mesh's triangles, each counted from its own points. */
class TriangleStream {
  constructor() {
    this.steps = [];
    this.counts = [];
    this.largest = 0;
  }

  add(values) {
    const first = this.steps.length;
    let next = 0;

    for (const corner of values) {
      if (corner > next) throw new Error("Its points are not in the order of its triangles");
      this.steps.push(next - corner);
      if (corner === next) next += 1;
    }
    this.counts.push(values.length);
    this.largest = Math.max(this.largest, next);

    // How wide a corner is depends on those still to come
    return { first };
  }

  get size() {
    return this.largest <= LARGEST_SHORT ? 2 : 4;
  }

  get componentType() {
    return this.size === 2 ? UNSIGNED_SHORT : UNSIGNED_INT;
  }

  encode() {
    return {
      bytes: toPlanes(this.steps, this.size),
      byteLength: this.steps.length * this.size,
      told: { kind: "triangles", items: 1, planes: this.size, counts: this.counts },
    };
  }
}

export const createStreams = () => {
  const streams = new Map();

  return {
    /** The stream of a kind, made the first time it is asked for. */
    of: (kind, detail = 0) => {
      const key = `${kind} ${detail}`;

      if (!streams.has(key)) {
        streams.set(key, kind === "triangles" ? new TriangleStream() : new PointStream(KINDS[kind](detail)));
      }

      return streams.get(key);
    },
    list: () => [...streams.values()],
  };
};
