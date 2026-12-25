import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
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

/** The bay's doors, as the finer models have them. */
const BAY = { hinge: 0.443, y: -0.93, from: -3.54, length: 6.24 };
const DOOR_THICKNESS = 0.04;
const OPEN_RADIANS = MathUtils.degToRad(100);
const OPENS_SECONDS = 0.2;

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
 * What the other jet shows of its weapons: the stores under its wings, and its
 * bay as it launches. Its own model is made to fly, and has neither.
 */
export class OtherStores extends Group {
  protected readonly _bodies: InstancedMesh;
  protected readonly _pylons: InstancedMesh;
  protected readonly _bay = new Group();
  protected readonly _doors: readonly Mesh[];
  protected readonly _paint = new MeshStandardMaterial({
    color: 0x4b4f54,
    roughness: 0.7,
  });
  protected readonly _body = new MeshStandardMaterial({
    color: 0xb9bdc0,
    roughness: 0.5,
  });
  protected readonly _dark = new MeshBasicMaterial({ color: 0x060708 });
  protected _shown: SeenJet["wingStores"] | null = null;
  protected _openShare = 0;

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
    this._doors = [-1, 1].map((side) => this._hangDoor(side));

    const inside = new Mesh(
      new PlaneGeometry(BAY.hinge * 2, BAY.length).rotateX(Math.PI / 2),
      this._dark,
    );

    inside.position.set(0, BAY.y - 0.005, BAY.from + BAY.length / 2);
    this._bay.add(inside, ...this._doors);
    this._bay.visible = false;
    this.add(this._bodies, this._pylons, this._bay);
  }

  /** @hot */
  show(
    { wingStores, isBayOpen }: Pick<SeenJet, "wingStores" | "isBayOpen">,
    seconds: number,
  ): void {
    if (wingStores !== this._shown) this._hang(wingStores);

    const step = seconds / OPENS_SECONDS;

    this._openShare = MathUtils.clamp(
      this._openShare + (isBayOpen ? step : -step),
      0,
      1,
    );
    this._bay.visible = this._openShare > 0;
    this._doors[0]!.rotation.z = -OPEN_RADIANS * this._openShare;
    this._doors[1]!.rotation.z = OPEN_RADIANS * this._openShare;
  }

  override dispose(): void {
    for (const mesh of [this._bodies, this._pylons]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    for (const mesh of this._bay.children as Mesh[]) mesh.geometry.dispose();
    this._paint.dispose();
    this._body.dispose();
    this._dark.dispose();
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

  /** @param side -1 for the left one, which hangs from its outer edge */
  protected _hangDoor(side: number): Mesh {
    const door = new BoxGeometry(BAY.hinge, DOOR_THICKNESS, BAY.length);

    door.translate((-side * BAY.hinge) / 2, 0, BAY.from + BAY.length / 2);

    const mesh = new Mesh(door, this._paint);

    mesh.position.set(side * BAY.hinge, BAY.y, 0);

    return mesh;
  }
}
