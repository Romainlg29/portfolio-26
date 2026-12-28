import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  Vector3,
} from "three";
import {
  attribute,
  cameraPosition,
  cross,
  modelWorldMatrix,
  normalize,
  positionGeometry,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { hazeShare } from "../scene/air";
import { createShares } from "../scene/random";
import { DECK } from "./airOf";
import type { Stroke } from "./lightning";

/** How often it bends on its way down, and how far aside it goes. */
const BENDS = 26;
const WANDERS_METERS = 170;
/** Those that leave it, and end in the air. */
const BRANCHES = [
  { from: 5, bends: 8 },
  { from: 9, bends: 10 },
  { from: 15, bends: 6 },
] as const;
const LEANS_METERS = 110;
const HALF_WIDTH_METERS = 3;
/** Half as wide as it is seen from far away, in radians. */
const LEAST_RADIANS = 0.0011;
const LIGHT = vec3(11, 12, 16);
const INTO_CLOUD_METERS = 300;
const STEP_METERS = (DECK.baseMeters + INTO_CLOUD_METERS) / BENDS;

type Way = { points: readonly Vector3[]; width: number };

/** The way of a stroke down to the sea, and those of its branches. */
const createWays = (): readonly Way[] => {
  const random = createShares(5);
  const aside = () => (random() * 2 - 1) * WANDERS_METERS;
  const top = DECK.baseMeters + INTO_CLOUD_METERS;
  const main = Array.from(
    { length: BENDS + 1 },
    (_none, bend) => new Vector3(aside(), top - bend * STEP_METERS, aside()),
  );
  const branches = BRANCHES.map(({ from, bends }, index) => {
    const lean = LEANS_METERS * (index % 2 === 0 ? 1 : -1);

    return Array.from({ length: bends + 1 }, (_none, bend) => {
      const at = main[from]!.clone();

      if (bend === 0) return at;

      return at.add(
        new Vector3(
          lean * bend + aside() * 0.6,
          -bend * STEP_METERS * 0.6,
          aside() * 0.6,
        ),
      );
    });
  });

  return [
    { points: main, width: 1 },
    ...branches.map((points) => ({ points, width: 0.45 })),
  ];
};

/** A band along each way, whose two edges the graphics card puts apart. */
const createBands = (): BufferGeometry => {
  const places: number[] = [];
  const alongs: number[] = [];
  const sides: number[] = [];
  const corners: number[] = [];

  for (const { points, width } of createWays()) {
    for (const [index, point] of points.entries()) {
      const before = points[Math.max(index - 1, 0)]!;
      const after = points[Math.min(index + 1, points.length - 1)]!;
      const along = after.clone().sub(before).normalize();
      const at = sides.length;

      for (const side of [-width, width]) {
        places.push(...point.toArray());
        alongs.push(...along.toArray());
        sides.push(side);
      }
      if (index > 0) {
        corners.push(at - 2, at - 1, at, at - 1, at + 1, at);
      }
    }
  }

  const bands = new BufferGeometry();
  const add = (name: string, numbers: readonly number[], size: number) =>
    bands.setAttribute(
      name,
      new BufferAttribute(Float32Array.from(numbers), size),
    );

  add("position", places, 3);
  add("along", alongs, 3);
  add("side", sides, 1);
  bands.setIndex(corners);

  return bands;
};

/** A stroke of lightning, from the clouds down to the ground. */
export class Bolt extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  protected readonly _brightness = uniform(0);

  constructor() {
    super(
      createBands(),
      new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      }),
    );
    this.name = "Lightning";
    this.frustumCulled = false;
    this.renderOrder = 1;
    this.visible = false;
    this._dress();
  }

  /**
   * @param stroke Where it is
   * @param eye What is at the middle of the picture
   * @param brightness Just now, 0 to 1
   * @hot
   */
  strike(stroke: Stroke, eye: Vector3, brightness: number): void {
    this.position.set(stroke.x - eye.x, -eye.y, stroke.z - eye.z);
    this.rotation.y = stroke.turn;
    this._brightness.value = brightness;
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  protected _dress(): void {
    const place = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz;
    const along = modelWorldMatrix.mul(
      vec4(attribute<"vec3">("along", "vec3"), 0),
    ).xyz;
    const sight = place.sub(cameraPosition);
    const aside = normalize(cross(along, sight));
    const half = sight.length().mul(LEAST_RADIANS).max(HALF_WIDTH_METERS);
    // Back to its own axes: it is only turned about the upright one
    const wide = aside.mul(half).mul(attribute<"float">("side", "float"));

    this.material.positionNode = positionGeometry.add(
      modelWorldMatrix.transpose().mul(vec4(wide, 0)).xyz,
    );
    this.material.colorNode = LIGHT.mul(this._brightness).mul(
      hazeShare().oneMinus(),
    );
  }
}
