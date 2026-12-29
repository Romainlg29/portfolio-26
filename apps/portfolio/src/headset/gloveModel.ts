import {
  Bone,
  type BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Matrix4,
  Skeleton,
  type SkinnedMesh,
  Uint8BufferAttribute,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { loadModel } from "@/loading";
import { once } from "@/scene/once";
import { FINGERS } from "./glovePoses";

/** How much of the glove there is round the hand. */
const CLOTH_METERS = 0.0012;
/** The cuff lies along the model's y, from the hand to the arm. */
const CUFF = {
  radii: [0.0325, 0.0345],
  meters: 0.062,
  /** It is flat, as a wrist is, and wider at the arm. */
  flatness: 0.79,
  at: [0.0355, 0.074, 0.0105],
  turns: 32,
  rows: 4,
  /** It is knitted in ribs that go round it */
  foldMeters: 0.0007,
  folds: 9,
} as const;
const WRIST = "wrist";
const HAND_MESH = "r_handMeshNode";
const ATTRIBUTES = ["position", "normal", "skinIndex", "skinWeight"] as const;

export type GloveShape = {
  geometry: BufferGeometry;
  /** Every joint in the order that the skin counts them, as it lies */
  joints: readonly { name: string; matrix: Matrix4 }[];
};

const fill = (count: number, value: number): Float32BufferAttribute =>
  new Float32BufferAttribute(new Float32Array(count).fill(value), 1);

/** The hand of the file, a glove's cloth larger. */
const createSkin = (source: BufferGeometry): BufferGeometry => {
  const skin = source.clone();
  const { position, normal } = skin.attributes;

  for (const name of Object.keys(skin.attributes)) {
    if (!ATTRIBUTES.some((kept) => kept === name)) skin.deleteAttribute(name);
  }
  for (let i = 0; i < position!.count; i += 1) {
    position!.setXYZ(
      i,
      position!.getX(i) + normal!.getX(i) * CLOTH_METERS,
      position!.getY(i) + normal!.getY(i) * CLOTH_METERS,
      position!.getZ(i) + normal!.getZ(i) * CLOTH_METERS,
    );
  }
  skin.setAttribute("cuff", fill(position!.count, 0));

  return skin;
};

/** What goes over the wrist, whose joint has all of it. */
const createCuff = (wrist: number): BufferGeometry => {
  const { radii, meters, turns, rows, at, foldMeters, folds } = CUFF;
  const cuff = new CylinderGeometry(
    radii[1],
    radii[0],
    meters,
    turns,
    rows * folds,
  );
  const { position } = cuff.attributes;
  const { count } = position!;

  for (let i = 0; i < count; i += 1) {
    const along = position!.getY(i) / meters + 0.5;
    const fold = Math.sin(along * folds * Math.PI * 2) * foldMeters;
    const x = position!.getX(i);
    const z = position!.getZ(i);
    const grown = 1 + fold / Math.max(Math.hypot(x, z), radii[0]);

    position!.setX(i, x * grown);
    position!.setZ(i, z * grown);
  }
  cuff.computeVertexNormals();
  cuff.scale(CUFF.flatness, 1, 1).translate(...at);
  cuff.deleteAttribute("uv");
  cuff.setAttribute("cuff", fill(count, 1));
  cuff.setAttribute(
    "skinIndex",
    new Uint8BufferAttribute(
      new Uint8Array(count * 4).map((_none, i) => (i % 4 === 0 ? wrist : 0)),
      4,
    ),
  );
  cuff.setAttribute(
    "skinWeight",
    new Float32BufferAttribute(
      new Float32Array(count * 4).map((_none, i) => (i % 4 === 0 ? 1 : 0)),
      4,
    ),
  );

  return cuff;
};

/** The right hand's shape. The left one is its image in a mirror. */
export const loadGlove = once(async (): Promise<GloveShape> => {
  const { scene } = await loadModel("/models/hand.glb");
  const mesh = scene.getObjectByName(HAND_MESH) as SkinnedMesh;
  const joints = mesh.skeleton.bones.map((bone) => {
    bone.updateMatrix();

    return { name: bone.name, matrix: bone.matrix.clone() };
  });
  const wrist = joints.findIndex(({ name }) => name === WRIST);

  return {
    geometry: mergeGeometries([createSkin(mesh.geometry), createCuff(wrist)]),
    joints,
  };
});

/** The joints of each finger that bend, from the palm on, then its end. */
const chainOf = (finger: (typeof FINGERS)[number]): readonly string[] => {
  const phalanges = ["phalanx-proximal", "phalanx-distal", "tip"];

  return finger === "thumb"
    ? ["metacarpal", ...phalanges].map((part) => `${finger}-${part}`)
    : phalanges
        .toSpliced(1, 0, "phalanx-intermediate")
        .map((part) => `${finger}-${part}`);
};

export type GloveBones = {
  root: Bone;
  skeleton: Skeleton;
  /** By finger, the three that bend */
  fingers: readonly (readonly Bone[])[];
};

/** The file has its joints side by side: here each hangs on the one before. */
export const createBones = (shape: GloveShape): GloveBones => {
  const bones = new Map<string, Bone>();
  const lying = new Map<string, Matrix4>();
  const root = new Bone();

  for (const { name, matrix } of shape.joints) {
    const bone = new Bone();

    bone.name = name;
    bones.set(name, bone);
    lying.set(name, matrix);
  }

  const hang = (name: string, before: string | null): Bone => {
    const bone = bones.get(name)!;
    const inside = new Matrix4();

    if (before !== null) inside.copy(lying.get(before)!).invert();
    inside
      .multiply(lying.get(name)!)
      .decompose(bone.position, bone.quaternion, bone.scale);
    (before === null ? root : bones.get(before)!).add(bone);

    return bone;
  };
  const chained = new Set<string>();
  const fingers = FINGERS.map((finger) => {
    const chain = chainOf(finger);

    for (const name of chain) chained.add(name);

    return chain
      .map((name, index) => hang(name, chain[index - 1] ?? null))
      .slice(0, -1);
  });

  for (const name of bones.keys()) if (!chained.has(name)) hang(name, null);

  return {
    root,
    skeleton: new Skeleton(
      [...bones.values()],
      shape.joints.map(({ matrix }) => matrix.clone().invert()),
    ),
    fingers,
  };
};
