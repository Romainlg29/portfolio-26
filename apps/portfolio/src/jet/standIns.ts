import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  FrontSide,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  type Side,
} from "three";
import { plainColor } from "@/scene/plainTextures";
import { SensorGlass } from "./cockpit/SensorGlass";
import { PYLON } from "./hardpoints";
import { joinParts } from "./joinParts";
import { ThermalView } from "./sensors/thermal/ThermalView";
import { StoreRack } from "./StoreRack";

/** A triangle whose points are kept as the models' are. */
const createTriangle = (): BufferGeometry => {
  const geometry = new BufferGeometry();
  const set = (name: string, attribute: BufferAttribute) =>
    void geometry.setAttribute(name, attribute);

  set("position", new BufferAttribute(new Float32Array(9), 3));
  set("normal", new BufferAttribute(new Int16Array(9).fill(1), 3, true));
  set("uv", new BufferAttribute(new Float32Array(6), 2));
  set("color", new BufferAttribute(new Uint8Array(12).fill(255), 4, true));
  geometry.setIndex([0, 1, 2]);

  return geometry;
};

const triangle = createTriangle();

const createPart = (name: string, material: MeshStandardMaterial): Mesh => {
  const mesh = new Mesh(triangle, material);

  mesh.name = name;

  return mesh;
};

const paintOn = (side: Side): MeshStandardMaterial =>
  new MeshStandardMaterial({ side });

/** What glows by itself: the legends of the cockpit. */
const createLegend = (): MeshStandardMaterial =>
  new MeshStandardMaterial({ emissiveMap: plainColor, emissive: "#ffffff" });

const createSoot = (): MeshStandardMaterial =>
  new MeshStandardMaterial({
    map: plainColor,
    transparent: true,
    vertexColors: true,
  });

/** Something that turns by itself, with a part on it. */
const createTurning = (name: string, group: string, part: Mesh): Object3D => {
  const node = new Object3D();

  node.name = name;
  node.userData = { group };
  node.add(part);

  return node;
};

/**
 * A jet of a few triangles, made as the finer ones are, with a part for each
 * way of drawing that they have and the first has not.
 */
export const createJetStandIn = (): Object3D => {
  const model = new Object3D();
  const screen = createPart("CKPT_Screen_Main_C", paintOn(FrontSide));

  model.add(
    createPart("AIRFRAME_Soot", createSoot()),
    createPart("CKPT_Panel", createLegend()),
    createTurning(
      "CTRL_Button",
      "panel_buttons",
      createPart("CKPT_Button", createLegend()),
    ),
    createTurning(
      "CTRL_Nozzle_L_Petal_1",
      "nozzle",
      createPart("NOZ_Petal", paintOn(DoubleSide)),
    ),
    screen,
  );
  model.updateWorldMatrix(true, true);
  joinParts(model);
  screen.material = new SensorGlass(plainColor, 1);

  return model;
};

/** The same of what hangs from it: a pylon, of the two kinds of finish. */
export const createStoresStandIn = (): Object3D => {
  const pylon = new Object3D();

  pylon.userData = { store_kind: PYLON };
  pylon.add(
    createPart("Painted", paintOn(FrontSide)),
    createPart("Bare", paintOn(DoubleSide)),
  );

  return new StoreRack(pylon).wings;
};

/** The hall as the infrared sees it, of one wall: a view of the same kind. */
export const createThermalStandIn = (): ThermalView =>
  new ThermalView([createPart("HANGAR_Wall", paintOn(FrontSide))], 1);
