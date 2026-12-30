import { BufferAttribute, BufferGeometry, type Matrix4, Vector3 } from "three";

/** Where a point is of a cut: over 0 on what breaks off. */
export type Cut = (point: Vector3) => number;

export type Halves = {
  kept: BufferGeometry;
  broken: BufferGeometry;
  /** Where the skin is torn: pairs of points, one of each triangle cut */
  rim: Vector3[];
};

const CORNERS = 3;
const point = new Vector3();

/** What a cut makes of a geometry's points: those it has, and some between. */
class Points {
  protected readonly _source: BufferGeometry;
  protected readonly _sides: Float32Array;
  /** Two points, and how far from the first to the second */
  protected readonly _between: [number, number, number][] = [];
  protected readonly _known = new Map<string, number>();
  protected readonly _count: number;

  constructor(source: BufferGeometry, placed: Matrix4, cut: Cut) {
    const { position } = source.attributes;

    this._source = source;
    this._count = position!.count;
    this._sides = new Float32Array(this._count);
    for (let i = 0; i < this._count; i += 1) {
      point.fromBufferAttribute(position!, i).applyMatrix4(placed);
      this._sides[i] = cut(point);
    }
  }

  isBroken(index: number): boolean {
    return this._sides[index]! > 0;
  }

  /** The point where an edge is cut: one for both triangles beside it. */
  cutBetween(one: number, two: number): number {
    const [from, to] = one < two ? [one, two] : [two, one];
    const key = `${from} ${to}`;
    const known = this._known.get(key);

    if (known !== undefined) return known;

    const start = this._sides[from]!;
    const index = this._count + this._between.length;

    this._between.push([from, to, start / (start - this._sides[to]!)]);
    this._known.set(key, index);

    return index;
  }

  /** The source's attributes, with the points between at their end. */
  attributes(): Record<string, BufferAttribute> {
    return Object.fromEntries(
      Object.entries(this._source.attributes).map(([name, attribute]) => [
        name,
        this._extend(attribute as BufferAttribute),
      ]),
    );
  }

  protected _extend(attribute: BufferAttribute): BufferAttribute {
    const { array, itemSize, normalized } = attribute;
    const count = this._count + this._between.length;
    const Numbers = array.constructor as new (length: number) => typeof array;
    const extended = new Numbers(count * itemSize);

    extended.set(array);
    for (const [i, [from, to, share]] of this._between.entries()) {
      for (let item = 0; item < itemSize; item += 1) {
        const start = array[from * itemSize + item]!;
        const end = array[to * itemSize + item]!;

        extended[(this._count + i) * itemSize + item] =
          start + (end - start) * share;
      }
    }

    return new BufferAttribute(extended, itemSize, normalized);
  }
}

/** With only the points that it needs, so that its bounds are its own. */
const createHalf = (
  attributes: Record<string, BufferAttribute>,
  corners: readonly number[],
): BufferGeometry => {
  const half = new BufferGeometry();
  const places = new Map<number, number>();
  const packed = corners.map((corner) => {
    const place = places.get(corner) ?? places.size;

    places.set(corner, place);

    return place;
  });

  half.setIndex(new BufferAttribute(new Uint32Array(packed), 1));
  for (const [name, { array, itemSize, normalized }] of Object.entries(
    attributes,
  )) {
    const Numbers = array.constructor as new (length: number) => typeof array;
    const kept = new Numbers(places.size * itemSize);

    for (const [from, to] of places) {
      for (let item = 0; item < itemSize; item += 1) {
        kept[to * itemSize + item] = array[from * itemSize + item]!;
      }
    }
    half.setAttribute(name, new BufferAttribute(kept, itemSize, normalized));
  }

  return half;
};

/**
 * Cuts a geometry in two, each with the triangles and the points that it needs. Null when the cut leaves it whole.
 * @param placed Where it stands in the frame that the cut is in
 */
export const breakGeometry = (
  source: BufferGeometry,
  placed: Matrix4,
  cut: Cut,
): Halves | null => {
  const points = new Points(source, placed, cut);
  const { index } = source;
  const count = index?.count ?? source.attributes.position!.count;
  const kept: number[] = [];
  const broken: number[] = [];
  const rimCorners: number[] = [];

  for (let at = 0; at < count; at += CORNERS) {
    const corners = [at, at + 1, at + 2].map((i) =>
      index ? index.getX(i) : i,
    );
    const halves = [kept, broken] as const;
    const sides = corners.map((corner) => points.isBroken(corner));

    if (sides[0] === sides[1] && sides[1] === sides[2]) {
      halves[Number(sides[0])]!.push(...corners);
      continue;
    }

    // The corner that is alone on its side comes first, turning the same way
    const alone = [0, 1, 2].find(
      (i) => sides[i] !== sides[(i + 1) % 3] && sides[i] !== sides[(i + 2) % 3],
    )!;
    const [tip, next, last] = [0, 1, 2].map(
      (i) => corners[(alone + i) % 3]!,
    ) as [number, number, number];
    const toNext = points.cutBetween(tip, next);
    const toLast = points.cutBetween(tip, last);
    const isTipBroken = points.isBroken(tip);

    halves[isTipBroken ? 1 : 0].push(tip, toNext, toLast);
    halves[isTipBroken ? 0 : 1].push(toNext, next, last, toNext, last, toLast);
    rimCorners.push(toNext, toLast);
  }

  if (kept.length === 0 || broken.length === 0) return null;

  const attributes = points.attributes();

  return {
    kept: createHalf(attributes, kept),
    broken: createHalf(attributes, broken),
    rim: rimCorners.map((corner) =>
      new Vector3()
        .fromBufferAttribute(attributes.position!, corner)
        .applyMatrix4(placed),
    ),
  };
};
