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
  type Vector3Tuple,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MOST_ON_A_RACK, readLoad, stationsOf } from "@/jet/hardpoints";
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
  aam_long_range: [2.85, 0.089],
  aam_short_range: [2.29, 0.066],
  gbu_small: [1.53, 0.082],
  fuel_tank: [5, 0.33],
  cruise_missile: [4.4, 0.25],
};

const PYLON = [0.09, 0.3, 1.5] as const;
const PYLON_HEIGHT = PYLON[1];
/** A rack is a beam along the jet, and an arm across to its two sides. */
const BEAM = { width: 0.1, length: 1.35 };
const ARM = { height: 0.05, length: 0.6 };
const MOST_PYLONS = Object.keys(WING_PLACES).length;
const MOST_BODIES = MOST_PYLONS * MOST_ON_A_RACK;
/** A pylon, a beam and an arm at each. */
const MOST_BOXES = MOST_PYLONS * 3;

const UPRIGHT = new Quaternion();
const place = new Vector3();
const size = new Vector3();
const matrix = new Matrix4();

/**
 * A body along -z with a nose and four slanted fins, one metre long and a metre
 * round.
 */
const createBody = (): BufferGeometry => {
  const fin = (): BufferGeometry =>
    new BoxGeometry(4, 0.12, 0.12).rotateZ(Math.PI / 4).translate(0, 0, 0.42);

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
  /** The pylons, and the racks under them */
  protected readonly _boxes: InstancedMesh;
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
    this._bodies = new InstancedMesh(createBody(), this._body, MOST_BODIES);
    this._boxes = new InstancedMesh(new BoxGeometry(), this._paint, MOST_BOXES);
    for (const mesh of [this._bodies, this._boxes]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
    }
    this.add(this._bodies, this._boxes);
  }

  /** @hot */
  show({ wingStores }: Pick<SeenJet, "wingStores">): void {
    if (wingStores !== this._shown) this._hang(wingStores);
  }

  override dispose(): void {
    for (const mesh of [this._bodies, this._boxes]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this._paint.dispose();
    this._body.dispose();
  }

  /** Every view has a list of its own, mostly with the same in it. */
  protected _hang(wingStores: SeenJet["wingStores"]): void {
    this._shown = wingStores;
    this._bodies.count = 0;
    this._boxes.count = 0;

    for (const id in WING_PLACES) {
      const load = readLoad(wingStores[id] ?? "");
      const [length, radius] = SIZES[load?.kind ?? ""] ?? [0, 0];

      if (!load || length === 0) continue;

      const [x, y, z] = WING_PLACES[id as keyof typeof WING_PLACES];
      const hook = y - PYLON_HEIGHT;
      const stations = stationsOf(load.count);

      this._put(this._boxes, [x, y - PYLON_HEIGHT / 2, z], PYLON);
      if (load.count > 1) this._hangRack(stations, [x, hook, z]);
      for (let index = 0; index < load.left; index += 1) {
        const [aside, down, along] = stations[index]!;

        this._put(
          this._bodies,
          [x + aside, hook + down - radius, z + along],
          [radius, radius, length],
        );
      }
    }

    this._bodies.instanceMatrix.needsUpdate = true;
    this._boxes.instanceMatrix.needsUpdate = true;
  }

  /** A beam down to the lowest store, and an arm over those at the sides. */
  protected _hangRack(
    stations: readonly Readonly<Vector3Tuple>[],
    [x, y, z]: Readonly<Vector3Tuple>,
  ): void {
    const height = -stations.at(-1)![1];
    const reach = Math.abs(stations[0]![0]);

    this._put(
      this._boxes,
      [x, y - height / 2, z],
      [BEAM.width, height, BEAM.length],
    );
    this._put(
      this._boxes,
      [x, y - ARM.height / 2, z],
      [reach * 2, ARM.height, ARM.length],
    );
  }

  /** One more of a mesh's, at a place and of a size. */
  protected _put(
    mesh: InstancedMesh,
    at: Readonly<Vector3Tuple>,
    scale: Readonly<Vector3Tuple>,
  ): void {
    place.set(...at);
    size.set(...scale);
    mesh.setMatrixAt(mesh.count, matrix.compose(place, UPRIGHT, size));
    mesh.count += 1;
  }
}
