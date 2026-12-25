import {
  BoxGeometry,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { Finishes, joinByFinish, partIn } from "@/jet/joinByFinish";
import { joinParts } from "@/jet/joinParts";
import { lightOn } from "@/jet/partLight";
import { meshesOf } from "@/scene/meshesOf";

const paint = new MeshStandardMaterial({ name: "Paint", color: "#404040" });
const steel = new MeshStandardMaterial({ name: "Steel", metalness: 1 });

const addMesh = (parent: Object3D, name: string, material = paint): Mesh => {
  const mesh = new Mesh(new BoxGeometry(), material);

  mesh.name = name;
  parent.add(mesh);

  return mesh;
};

const addControl = (
  parent: Object3D,
  name: string,
  group: string,
): Object3D => {
  const node = new Object3D();

  node.name = name;
  node.userData = { ctrl_type: "rotation", group };
  parent.add(node);

  return node;
};

const join = (model: Object3D): string[] => {
  model.updateWorldMatrix(true, true);
  joinParts(model);

  return meshesOf(model).map(({ name, parent }) => `${parent!.name}/${name}`);
};

const createModel = (): Object3D => {
  const model = new Object3D();

  model.name = "ROOT";

  return model;
};

describe("joinParts", () => {
  it("draws what stays together once, whatever it is made of", () => {
    const model = createModel();

    addMesh(model, "AIRFRAME_Skin_C");
    addMesh(model, "SNS_Blade_C", steel);
    addMesh(addControl(model, "CTRL_Door_Ladder_L", "ladder"), "Ladder");

    expect(join(model)).toEqual(["ROOT/AIRFRAME_Joined_Paint"]);
  });

  it("leaves on its hinge what the flight moves", () => {
    const model = createModel();

    addMesh(model, "AIRFRAME_Skin_C");
    addMesh(addControl(model, "CTRL_Elevon_L", "elevons"), "CS_Elevon_L");

    expect(join(model)).toContain("CTRL_Elevon_L/AIRFRAME_Joined_Paint");
  });

  it("keeps the insides apart, to be hidden, and drops what is never seen", () => {
    const model = createModel();

    addMesh(model, "AIRFRAME_Skin_C");
    addMesh(model, "CKPT_Seat_C");
    addMesh(model, "CKPT_Hit_Lever");
    addMesh(model, "CKPT_Screen_Main_C");

    expect(join(model).toSorted()).toEqual([
      "ROOT/AIRFRAME_Joined_Paint",
      "ROOT/CKPT_Joined_Paint",
      "ROOT/CKPT_Screen_Main_C",
    ]);
  });
});

describe("the light on a door", () => {
  it("is little on the open gear doors' paint, and whole on a shut hatch", () => {
    const paint = "Airframe_RAM_Grey";
    const door = lightOn("DOOR_MainGear_L", "underside", paint);
    const hatch = lightOn("DOOR_Ladder_L", "underside", paint);

    expect(door.share).toBeLessThan(0.3);
    expect(hatch.share).toBe(1);
  });

  it("leaves the bay doors' paint as they open, and not before", () => {
    const { share, shareWhenOpen } = lightOn(
      "DOOR_BayInside_L",
      "underside",
      "Airframe_RAM_Grey",
    );

    expect(share).toBe(1);
    expect(shareWhenOpen).toBeLessThan(0.3);
  });

  it("falls from a hanging door's foot to its hinge", () => {
    const paint = "Airframe_RAM_Grey";
    const bay = lightOn("DOOR_BayInside_L", "underside", paint);
    const gear = lightOn("DOOR_MainGear_L", "underside", paint);

    const up = new Vector3(0, 1, 0);

    // The bay's are lit as they stand shut, the gear's as they hang
    expect(bay.lampAt!(new Vector3(0, -0.6, 0), up)).toBeGreaterThan(
      bay.lampAt!(new Vector3(-0.42, -0.6, 0), up) * 2,
    );
    expect(gear.lampAt!(new Vector3(-1.8, -1, 2), up)).toBeGreaterThan(
      gear.lampAt!(new Vector3(-1.8, -0.5, 2), up) * 2,
    );
  });
});

describe("the light on a part", () => {
  const underLamp = new Vector3(-0.36, -0.4, -3.2);
  const outside = new Vector3(3, 0, 3);
  const up = new Vector3(0, 1, 0);

  it("keeps the belly before the tail out of the strips' light", () => {
    const { shadeAt } = lightOn(
      "AIRFRAME_Skin_C",
      "outside",
      "Airframe_RAM_Grey",
    );
    const down = new Vector3(0, -1, 0);
    const up = new Vector3(0, 1, 0);

    expect(shadeAt!(new Vector3(0, -0.6, 5), down)).toBeLessThan(0.5);
    expect(shadeAt!(new Vector3(0, -0.6, -3), down)).toBe(1);
    expect(shadeAt!(new Vector3(-3, -0.2, 5), down)).toBe(1);
    expect(shadeAt!(new Vector3(0, 0.6, 5), up)).toBe(1);
  });

  it("is less on the legs than on the skin, which hides the strips", () => {
    const leg = lightOn("GEAR_Main_Strut_L", "underside", "Gear_White");
    const skin = lightOn("AIRFRAME_Skin_C", "outside", "Airframe_RAM_Grey");

    expect(leg.share).toBeLessThan(skin.share);
    expect(leg.lampAt).toBeUndefined();
  });

  it("is three times as strong on a bay door by a lamp as between two", () => {
    const paint = lightOn("DOOR_BayInside_L", "underside", "Bay_Primer");
    const metal = lightOn("DOOR_BayInside_L", "underside", "Metal_Steel");
    const byLamp = new Vector3(-0.36, -0.88, -0.72);
    const between = new Vector3(-0.36, -0.88, -0.1);
    const spot = paint.lampAt!(byLamp, up);

    expect(spot).toBeGreaterThan(paint.lampAt!(between, up) * 3);
    expect(metal.lampAt!(byLamp, up)).toBeLessThan(spot / 2);
  });

  it("comes into the open cockpit from above, and off its screen", () => {
    const { lampAt } = lightOn("CKPT_Tub_C", "cockpit", "Seat_Fabric");
    const headrest = new Vector3(0, 1, -3.5);
    const forward = new Vector3(0, 0, -1);

    expect(lampAt!(headrest, up)).toBeGreaterThan(0.5);
    expect(lampAt!(new Vector3(0, 0.6, -4), forward)).toBeGreaterThan(0.1);
    expect(lampAt!(headrest, new Vector3(0, -1, 0))).toBeLessThan(0.1);
  });

  it("has the bay's lamps near them, and none of them on the skin", () => {
    const { lampAt } = lightOn("BAY_Interior_C", "bay", "Bay_Primer");
    const skin = lightOn("AIRFRAME_Skin_C", "outside", "Airframe_RAM_Grey");

    expect(lampAt!(underLamp, up)).toBeGreaterThan(0.5);
    expect(lampAt!(underLamp, up.clone().negate())).toBeLessThan(0.2);
    expect(lampAt!(outside, up)).toBeLessThan(0.05);
    expect(skin.lampAt).toBeUndefined();
  });
});

describe("joinByFinish", () => {
  it("keeps every part where it stood, and facing the way it did", () => {
    const model = createModel();
    const mesh = new Mesh(new PlaneGeometry(), paint);

    mesh.position.set(2, 0, 0);
    // Mirrored, as the right half of a jet is
    mesh.scale.set(-1, 1, 1);
    model.add(mesh);
    model.updateWorldMatrix(true, true);

    const [joined] = joinByFinish([partIn(mesh, model)], new Finishes());
    const { attributes, index } = joined!.geometry;
    const corners = [0, 1, 2].map((corner) =>
      new Vector3().fromBufferAttribute(
        attributes.position!,
        index!.getX(corner),
      ),
    );
    const [first, second, third] = corners as [Vector3, Vector3, Vector3];
    const facing = second.sub(first).cross(third.sub(first));

    joined!.geometry.computeBoundingBox();
    expect(joined!.geometry.boundingBox!.min.x).toBeCloseTo(1.5);
    expect(facing.z).toBeGreaterThan(0);
    expect(attributes.normal!.getZ(0)).toBeCloseTo(1);
  });
});
