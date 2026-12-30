import { readFileSync } from "node:fs";
import {
  addEngine,
  airbrakes,
  Airframe as Rig,
  dragRudders,
  elevons,
  leadingEdgeFlaps,
} from "@aeronautic/controls";
import { type Object3D, Quaternion, Vector3, Vector4 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { type Airframe, ENGINES, NO_DAMAGE } from "@/dogfight/combat/parts";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { createFlight, writeFlight } from "@/dogfight/scene/airspeed";
import { loadOutsideJet, WingParts } from "@/dogfight/scene/breakableJet";
import { NOZZLES } from "@/dogfight/scene/nozzles";
import { SHUT, showParts } from "@/jet/visibleParts";
import { planesPlugin } from "@/loading/planesPlugin";
import { meshesOf } from "@/scene/meshesOf";

const HEADER_BYTES = 20;

type Gltf = {
  materials: Record<string, unknown>[];
  textures?: unknown;
  images?: unknown;
};

/** A model without its pictures, which node cannot read. */
const withoutPictures = (file: Buffer): ArrayBuffer => {
  const length = file.readUInt32LE(12);
  const gltf = JSON.parse(
    file.toString("utf8", HEADER_BYTES, HEADER_BYTES + length),
  ) as Gltf;

  gltf.materials = gltf.materials.map(({ name }) => ({ name }));
  delete gltf.textures;
  delete gltf.images;

  const json = Buffer.from(JSON.stringify(gltf).padEnd(length, " "));
  const plain = Buffer.concat([
    file.subarray(0, HEADER_BYTES),
    json,
    file.subarray(HEADER_BYTES + length),
  ]);

  return new Uint8Array(plain).buffer;
};

vi.mock("@/loading", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadModel: (path: string) =>
    new GLTFLoader()
      .register(planesPlugin)
      .parseAsync(
        withoutPictures(
          readFileSync(new URL(`../public${path}`, import.meta.url)),
        ),
        "",
      ),
}));

/** Nothing moved: what each case changes. */
const CENTERED = { pitch: 0, roll: 0, yaw: 0, brake: 0 };
/** Enough for the slowest surface to be there. */
const SETTLE_SECONDS = 3;
const ELEVON_TRAVEL_DEGREES = 30;

type Side = "L" | "R";

/** The point of a surface that is the furthest aft. */
const edgeOf = (surface: Object3D): Vector3 => {
  const edge = new Vector3(0, 0, -Infinity);
  const point = new Vector3();

  for (const mesh of meshesOf(surface)) {
    const { position } = mesh.geometry.attributes;

    for (let i = 0; i < position!.count; i += 1) {
      point.fromBufferAttribute(position!, i);
      mesh.localToWorld(point);
      if (point.z > edge.z) edge.copy(point);
    }
  }

  return edge;
};

/** The jet as `OutsideJet` rigs it, flown by the combat's own numbers. */
class RiggedJet {
  readonly root: Object3D;
  protected readonly _flight = createFlight();
  protected readonly _shown = new ShownJet();
  protected readonly _rig: Rig;

  constructor(model: Object3D) {
    this.root = clone(model);
    this._rig = new Rig(this.root, { flight: this._flight });
    for (const drive of [elevons, leadingEdgeFlaps, airbrakes, dragRudders]) {
      drive(this._rig);
    }
    for (const engine of ENGINES) {
      addEngine(this._rig, { ...NOZZLES[engine], throttle: () => 1 });
    }
    // Straight and level, along -z
    this._shown.velocity.set(0, 0, -200);
    this.fly({});
  }

  fly(moved: Partial<typeof CENTERED>): this {
    const { pitch, roll, yaw, brake } = { ...CENTERED, ...moved };

    this._shown.surfaces.copy(new Vector4(pitch, roll, yaw, brake));
    writeFlight(this._flight, this._shown);
    this._rig.update(SETTLE_SECONDS);
    this.root.updateWorldMatrix(true, true);

    return this;
  }

  /**
   * How far a surface's edge goes from where it is with nothing moved, in the
   * jet's frame: its right along x, up along y, aft along z.
   */
  edgeMoves(name: string, moved: Partial<typeof CENTERED>): Vector3 {
    const node = this.fly({}).node(name);
    const before = edgeOf(node);
    const held = node.worldToLocal(before.clone());

    this.fly(moved);

    return node.localToWorld(held).sub(before);
  }

  /** How far a node has turned from where it is with nothing moved. */
  turnDegrees(name: string, moved: Partial<typeof CENTERED>): number {
    const before = this.fly({}).node(name).quaternion.clone();
    const after = this.fly(moved).node(name).quaternion;

    return (before.angleTo(after) * 180) / Math.PI;
  }

  /** Which way an engine's flame streams, which its nozzle holds. */
  exhaust(side: Side): Vector3 {
    const turned = this.node(`FX_Exhaust_${side}`).getWorldQuaternion(
      new Quaternion(),
    );

    // As `Reheat` has it
    return new Vector3(0, 0, -1).applyQuaternion(turned);
  }

  node(name: string): Object3D {
    const node = this.root.getObjectByName(name);

    if (!node) throw new Error(`The jet has no ${name}`);

    return node;
  }
}

const ELEVONS = ["CTRL_Elevon_Inner", "CTRL_Elevon_Outer"];
const UPPER = "CTRL_DragRudder_Upper";
const LOWER = "CTRL_DragRudder_Lower";
/** A surface that is seen to move, in metres at its edge. */
const SEEN_METERS = 0.08;

/** The finest, and the coarsest whose surfaces are still apart. */
const LEVELS = [0, 3] as const;

describe.each(LEVELS)("the elevons of the jet's level %i", (level) => {
  let jet: RiggedJet;
  let model: Object3D;

  beforeAll(async () => {
    model = (await loadOutsideJet(level)).scene;
    jet = new RiggedJet(model);
  }, 60_000);

  it("are where the model has them with nothing moved", () => {
    model.updateWorldMatrix(true, true);
    for (const name of ELEVONS.flatMap((part) => [`${part}_L`, `${part}_R`])) {
      const asModelled = edgeOf(model.getObjectByName(name)!);

      expect(
        edgeOf(jet.fly({}).node(name)).distanceTo(asModelled),
      ).toBeLessThan(1e-4);
    }
  });

  it.each(ELEVONS)("has %s go up to raise the nose", (name) => {
    for (const side of ["L", "R"]) {
      const part = `${name}_${side}`;

      expect(jet.edgeMoves(part, { pitch: 1 }).y).toBeGreaterThan(SEEN_METERS);
      expect(jet.edgeMoves(part, { pitch: -1 }).y).toBeLessThan(-SEEN_METERS);
    }
  });

  it.each(ELEVONS)("has %s up on the wing that goes down", (name) => {
    expect(jet.edgeMoves(`${name}_R`, { roll: 1 }).y).toBeGreaterThan(
      SEEN_METERS,
    );
    expect(jet.edgeMoves(`${name}_L`, { roll: 1 }).y).toBeLessThan(
      -SEEN_METERS,
    );
  });

  it.each(ELEVONS)("adds up pitch and roll within what %s can do", (name) => {
    const both = { pitch: 1, roll: 1 };

    expect(jet.turnDegrees(`${name}_R`, both)).toBeCloseTo(
      ELEVON_TRAVEL_DEGREES,
      1,
    );
    expect(jet.turnDegrees(`${name}_L`, both)).toBeLessThan(
      jet.turnDegrees(`${name}_L`, { pitch: 1 }),
    );
  });
});

describe.each(LEVELS)("the brakes of the jet's level %i", (level) => {
  let jet: RiggedJet;

  beforeAll(async () => {
    jet = new RiggedJet((await loadOutsideJet(level)).scene);
  }, 60_000);

  it.each([
    ["right", { yaw: 1 }, "R", "L"],
    ["left", { yaw: -1 }, "L", "R"],
  ] as const)(
    "splits the %s rudders for that side",
    (_name, moved, open, shut) => {
      expect(jet.edgeMoves(`${UPPER}_${open}`, moved).y).toBeGreaterThan(
        SEEN_METERS,
      );
      expect(jet.edgeMoves(`${LOWER}_${open}`, moved).y).toBeLessThan(
        -SEEN_METERS,
      );
      expect(jet.edgeMoves(`${UPPER}_${shut}`, moved).y).toBeCloseTo(0);
      expect(jet.edgeMoves(`${LOWER}_${shut}`, moved).y).toBeCloseTo(0);
    },
  );

  it.each(["L", "R"])("splits and raises all of side %s to brake", (side) => {
    const moved = { brake: 1 };

    expect(jet.edgeMoves(`${UPPER}_${side}`, moved).y).toBeGreaterThan(
      SEEN_METERS,
    );
    expect(jet.edgeMoves(`${LOWER}_${side}`, moved).y).toBeLessThan(
      -SEEN_METERS,
    );
    expect(
      jet.edgeMoves(`CTRL_Airbrake_Wing_${side}`, moved).y,
    ).toBeGreaterThan(SEEN_METERS);
  });
});

it("flies the coarsest level, which has nothing to move", async () => {
  const { scene } = await loadOutsideJet(4);

  expect(() => new RiggedJet(scene).fly({ pitch: 1 })).not.toThrow();
}, 60_000);

describe("the nozzles", () => {
  let jet: RiggedJet;

  beforeAll(async () => {
    jet = new RiggedJet((await loadOutsideJet(0)).scene);
  }, 60_000);

  it("swings the flames up to raise the nose, and apart to roll", () => {
    jet.fly({ pitch: 1 });
    expect(jet.exhaust("L").y).toBeGreaterThan(0.05);
    expect(jet.exhaust("R").y).toBeGreaterThan(0.05);

    // An exhaust that goes up pushes its own side down
    jet.fly({ roll: 1 });
    expect(jet.exhaust("L").y).toBeLessThan(-0.05);
    expect(jet.exhaust("R").y).toBeGreaterThan(0.05);
  });

  it("swings the flames to the side that the nose goes to", () => {
    jet.fly({ yaw: 1 });
    expect(jet.exhaust("L").x).toBeGreaterThan(0.1);
    expect(jet.exhaust("R").x).toBeGreaterThan(0.1);
  });
});

/** How far out there is anything to see of it, and which mesh that is. */
const outermost = (jet: Object3D): { meters: number; name: string } => {
  const corner = new Vector3();
  let [meters, name] = [0, ""];

  jet.updateWorldMatrix(true, true);
  for (const mesh of meshesOf(jet)) {
    const { index, attributes } = mesh.geometry;

    if (!mesh.visible || !index) continue;
    for (const at of index.array) {
      corner.fromBufferAttribute(attributes.position!, at);
      mesh.localToWorld(corner);
      if (Math.abs(corner.x) <= meters) continue;

      meters = Math.abs(corner.x);
      name = `${mesh.parent?.name} ${mesh.name}`;
    }
  }

  return { meters, name };
};

describe.each([0, 1, 2, 3, 4] as const)("the wings of level %i", (level) => {
  it("end where they broke, with nothing left in the air", async () => {
    const jet = clone((await loadOutsideJet(level)).scene);
    const parts = new WingParts(jet);

    // The strips that glow at night are not lit
    showParts(jet, SHUT);

    const endsAt = (wings: number): ReturnType<typeof outermost> => {
      const airframe: Airframe = [wings, wings, 1, 1, 1];

      parts.show({ airframe, damage: NO_DAMAGE });

      return outermost(jet);
    };

    expect(endsAt(1).meters).toBeGreaterThan(6.5);
    for (const [wings, meters] of [
      [0.5, 5.4],
      [0.2, 5.4],
      [0, 3.55],
    ] as const) {
      const { meters: found, name } = endsAt(wings);

      expect(found, name).toBeLessThan(meters);
    }
  }, 60_000);
});
