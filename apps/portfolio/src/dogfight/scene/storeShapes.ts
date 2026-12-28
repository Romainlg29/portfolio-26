import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  type Matrix4,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { attribute } from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { findStore, type Hung } from "@/jet/findStore";
import { PYLON, RACKS, stores } from "@/jet/hardpoints";
import { createRack } from "@/jet/rackGeometry";
import { loadModel } from "@/loading/files";
import { meshesOf } from "@/scene/meshesOf";
import { once } from "@/scene/once";

export type ShapeName = Hung | `rack ${number}`;

/** Each hangs from its origin, its nose along -z, as in the hangar. */
export type StoreShapes = ReadonlyMap<ShapeName, BufferGeometry>;

const point = new Vector3();

/** Roughness and metalness, a byte each. */
const FINISH = "finish";
const LARGEST_BYTE = 255;
/** What the map of the paint's grain makes of its roughness, all in all. */
const GRAIN_ROUGHNESS = 0.5;

/** The points of a mesh, with the colour and the finish of what it is made of. */
const paint = (mesh: Mesh, matrix: Matrix4): BufferGeometry => {
  const { attributes, index } = mesh.geometry as BufferGeometry;
  const {
    color: base,
    roughness,
    roughnessMap,
    metalness,
  } = mesh.material as MeshStandardMaterial;
  const { color: tint } = attributes;
  const { count } = attributes.position!;
  const shine = roughness * (roughnessMap ? GRAIN_ROUGHNESS : 1);
  const places = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const finishes = new Uint8Array(count * 2);
  const indices = index
    ? Array.from({ length: index.count }, (_one, at) => index.getX(at))
    : Array.from({ length: count }, (_one, at) => at);
  const geometry = new BufferGeometry();

  for (let i = 0; i < count; i += 1) {
    point.fromBufferAttribute(attributes.position!, i).applyMatrix4(matrix);
    point.toArray(places, i * 3);
    point
      .fromBufferAttribute(attributes.normal!, i)
      .transformDirection(matrix)
      .toArray(normals, i * 3);
    colors[i * 3] = base.r * (tint?.getX(i) ?? 1);
    colors[i * 3 + 1] = base.g * (tint?.getY(i) ?? 1);
    colors[i * 3 + 2] = base.b * (tint?.getZ(i) ?? 1);
    finishes[i * 2] = shine * LARGEST_BYTE;
    finishes[i * 2 + 1] = metalness * LARGEST_BYTE;
  }

  geometry.setAttribute("position", new BufferAttribute(places, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.setAttribute(FINISH, new BufferAttribute(finishes, 2, true));
  geometry.setIndex(indices);

  return geometry;
};

/** All of a model in one draw, whatever it is made of. */
const joinShape = (model: Object3D): BufferGeometry => {
  model.updateWorldMatrix(true, true);

  const toModel = model.matrixWorld.clone().invert();

  return mergeGeometries(
    meshesOf(model).map((mesh) =>
      paint(mesh, toModel.clone().multiply(mesh.matrixWorld)),
    ),
  );
};

/** @param library The scene of `stores.glb` */
export const createStoreShapes = (library: Object3D): StoreShapes => {
  const shapes = new Map<ShapeName, BufferGeometry>();
  const pylon = findStore(library, PYLON);

  for (const kind of [...stores.map((store) => store.kind), PYLON] as const) {
    const model = findStore(library, kind);

    if (model) shapes.set(kind, joinShape(model));
  }
  if (!pylon) return shapes;

  // Of the first of what the pylon is made of: its paint
  const { material } = meshesOf(pylon)[0]!;

  for (const count of RACKS) {
    const rack = createRack(count, material as MeshStandardMaterial);

    shapes.set(`rack ${count}`, joinShape(rack));
  }

  return shapes;
};

/** The hangar's own missiles, tanks and pylons, for the dogfight to draw. */
export const loadStoreShapes = once(async () => {
  const { scene } = await loadModel("/models/stores.glb");

  return createStoreShapes(scene);
});

/**
 * One for all of them, so that there is one shader to make. The grain of the
 * hangar's paint is left out: nobody is near enough here.
 */
export const createStoreMaterial = (): MeshStandardNodeMaterial => {
  const material = new MeshStandardNodeMaterial({
    vertexColors: true,
    side: DoubleSide,
  });
  const finish = attribute<"vec2">(FINISH, "vec2");

  material.roughnessNode = finish.x;
  material.metalnessNode = finish.y;

  return material;
};
