import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { SeenJet } from "../net/messages";

/** Where the model's `HP_Wing_…` are, as in `crates/combat/src/loadout.rs`. */
const WING_PLACES = {
  "left-wing-1": [-2.6, -0.19, 1.2],
  "left-wing-2": [-4.1, -0.22, 2.9],
  "right-wing-1": [2.6, -0.19, 1.2],
  "right-wing-2": [4.1, -0.22, 2.9],
} as const;

/** Length and radius of what may hang there, in metres. */
const SIZES: Readonly<Record<string, readonly [number, number]>> = {
  aam_long_range: [3.7, 0.09],
  aam_short_range: [2.9, 0.065],
  gbu_small: [1.8, 0.1],
  fuel_tank: [5, 0.33],
  cruise_missile: [4.4, 0.25],
};

const PYLON = { width: 0.09, height: 0.3, length: 1.5 };
const MOST = Object.keys(WING_PLACES).length;

const UPRIGHT = new Quaternion();
const place = new Vector3();
const size = new Vector3();
const matrix = new Matrix4();

/** A body along -z with a nose and four fins, one metre long and a metre round. */
const createBody = (): BufferGeometry => {
  const fin = (): BufferGeometry =>
    new BoxGeometry(5, 0.12, 0.12).translate(0, 0, 0.42);

  return mergeGeometries([
    new CylinderGeometry(1, 1, 0.84, 8)
      .rotateX(-Math.PI / 2)
      .translate(0, 0, 0.08),
    new CylinderGeometry(0.1, 1, 0.16, 8)
      .rotateX(-Math.PI / 2)
      .translate(0, 0, -0.42),
    fin(),
    fin().rotateZ(Math.PI / 2),
  ]);
};

/**
 * What a jet seen from outside shows under its wings. Its model hangs nothing
 * there by itself.
 */
export class OtherStores extends Group {
  protected readonly _bodies: InstancedMesh;
  protected readonly _pylons: InstancedMesh;
  protected readonly _paint = new MeshStandardMaterial({
    color: 0x4b4f54,
    roughness: 0.7,
  });
  protected readonly _body = new MeshStandardMaterial({
    color: 0xb9bdc0,
    roughness: 0.5,
  });
  protected _shown: SeenJet["wingStores"] | null = null;

  constructor() {
    super();
    this._bodies = new InstancedMesh(createBody(), this._body, MOST);
    this._pylons = new InstancedMesh(
      new BoxGeometry(PYLON.width, PYLON.height, PYLON.length),
      this._paint,
      MOST,
    );
    for (const mesh of [this._bodies, this._pylons]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
    }
    this.add(this._bodies, this._pylons);
  }

  /** @hot */
  show({ wingStores }: Pick<SeenJet, "wingStores">): void {
    if (wingStores !== this._shown) this._hang(wingStores);
  }

  override dispose(): void {
    for (const mesh of [this._bodies, this._pylons]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this._paint.dispose();
    this._body.dispose();
  }

  /** Every view has a list of its own, mostly with the same in it. */
  protected _hang(wingStores: SeenJet["wingStores"]): void {
    let count = 0;

    this._shown = wingStores;
    for (const id in WING_PLACES) {
      const [length, radius] = SIZES[wingStores[id] ?? ""] ?? [0, 0];

      if (length === 0) continue;

      const [x, y, z] = WING_PLACES[id as keyof typeof WING_PLACES];

      place.set(x, y - PYLON.height / 2, z);
      this._pylons.setMatrixAt(
        count,
        matrix.compose(place, UPRIGHT, size.setScalar(1)),
      );
      place.y -= PYLON.height / 2 + radius;
      this._bodies.setMatrixAt(
        count,
        matrix.compose(place, UPRIGHT, size.set(radius, radius, length)),
      );
      count += 1;
    }

    for (const mesh of [this._bodies, this._pylons]) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
