import {
  BufferAttribute,
  BufferGeometry,
  Float32BufferAttribute,
  Path,
  Shape,
  ShapeUtils,
  Vector2,
} from "three";
import { type Airfield, layOut, type Pad } from "./airfields";
import { type AirfieldPlaces, pairsOf } from "./places";

/** What the shader paints on each: in this order one lies on the other. */
export const LAYER = {
  grass: 0,
  paved: 1,
  apron: 2,
  line: 3,
  hold: 4,
  stop: 5,
} as const;

type Layer = (typeof LAYER)[keyof typeof LAYER];

/** How wide each strip of paint is laid out, with room for its soft sides. */
const LINE_METERS = 1.6;
const HOLD_METERS = 4.4;
/** The even ground about a runway: `airfield.rs` has the same. */
const EVEN = { half: 75, past: 60 } as const;

/** What is written of each corner. */
type Corners = {
  places: number[];
  spots: number[];
  layers: number[];
  indices: number[];
};

type PutCorner = (
  place: readonly [number, number],
  spot: readonly [number, number],
  layer: Layer,
) => number;

/** The even ground without the runway's own strip, which is drawn by itself. */
const grassOf = (
  { long, half }: { long: number; half: number },
  pads: readonly Pad[],
  strip: { wide: number; past: number },
): readonly Pad[] => {
  const end = long / 2 + EVEN.past;
  const near = long / 2 + strip.past;
  const wide = half + strip.wide;

  return [
    { along: [-end, end], across: [-EVEN.half, -wide] },
    { along: [-end, end], across: [wide, EVEN.half] },
    { along: [-end, -near], across: [-wide, wide] },
    { along: [near, end], across: [-wide, wide] },
    ...pads,
  ];
};

const vectorsOf = (outline: readonly number[]): Vector2[] =>
  pairsOf(outline)
    // It ends where it begins
    .slice(0, -1)
    .map(([along, aside]) => new Vector2(along, aside));

const putArea = (
  corners: Corners,
  put: PutCorner,
  outlines: readonly (readonly number[])[],
  layer: Layer,
): void => {
  const [around, ...holes] = outlines.map((outline) => vectorsOf(outline));
  const shape = new Shape(around);

  shape.holes = holes.map((hole) => new Path(hole));

  const points = shape.extractPoints(1);
  const faces = ShapeUtils.triangulateShape(points.shape, points.holes);
  const placed = [points.shape, ...points.holes]
    .flat()
    .map(({ x, y }) => put([x, y], [x, y], layer));

  for (const face of faces) {
    corners.indices.push(...face.map((index) => placed[index]!));
  }
};

/** A strip along a line, whose corners say how far along it and beside it they are. */
const putStrip = (
  corners: Corners,
  put: PutCorner,
  {
    line,
    wide,
    layer,
  }: { line: readonly number[]; wide: number; layer: Layer },
): void => {
  const points = pairsOf(line).map(([x, y]) => new Vector2(x, y));
  let far = 0;
  let last: readonly [number, number] | null = null;

  for (const [index, point] of points.entries()) {
    const before = points[Math.max(index - 1, 0)]!;
    const after = points[Math.min(index + 1, points.length - 1)]!;
    const way = after.clone().sub(before).normalize();
    const [asideX, asideY] = [(-way.y * wide) / 2, (way.x * wide) / 2];

    far += point.distanceTo(before);

    const pair = [
      put([point.x - asideX, point.y - asideY], [far, -wide / 2], layer),
      put([point.x + asideX, point.y + asideY], [far, wide / 2], layer),
    ] as const;

    if (last) {
      corners.indices.push(
        last[0],
        last[1],
        pair[1],
        last[0],
        pair[1],
        pair[0],
      );
    }
    last = pair;
  }
};

/**
 * All that lies flat round a runway: the grass, what is paved, and what is
 * painted on it. They lie on each other in the order in which they are drawn.
 * @param strip What the runway's own strip has beside it and past its ends
 */
export const createPavement = (
  field: Airfield,
  places: AirfieldPlaces,
  strip: { wide: number; past: number },
): BufferGeometry => {
  const { long, half, placeAt } = layOut(field);
  const corners: Corners = { places: [], spots: [], layers: [], indices: [] };
  const put: PutCorner = ([along, aside], spot, layer) => {
    corners.places.push(...placeAt(along + long / 2, aside).toArray());
    corners.spots.push(...spot);
    corners.layers.push(layer);

    return corners.layers.length - 1;
  };

  for (const { along, across } of grassOf({ long, half }, field.pads, strip)) {
    const [from, to] = along;
    const [left, right] = across;
    const outline = [from, left, to, left, to, right, from, right, from, left];

    putArea(corners, put, [outline], LAYER.grass);
  }
  for (const area of places.paved) putArea(corners, put, area, LAYER.paved);
  for (const area of places.aprons) putArea(corners, put, area, LAYER.apron);
  for (const [lines, wide, layer] of [
    [places.lines, LINE_METERS, LAYER.line],
    [places.holds, HOLD_METERS, LAYER.hold],
    [places.stops, LINE_METERS, LAYER.stop],
  ] as const) {
    for (const line of lines) putStrip(corners, put, { line, wide, layer });
  }

  const geometry = new BufferGeometry();

  geometry.setAttribute(
    "position",
    new Float32BufferAttribute(corners.places, 3),
  );
  geometry.setAttribute("uv", new Float32BufferAttribute(corners.spots, 2));
  geometry.setAttribute("layer", new Float32BufferAttribute(corners.layers, 1));
  geometry.setIndex(new BufferAttribute(new Uint32Array(corners.indices), 1));

  return geometry;
};
