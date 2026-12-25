// A model as three loads it, without a browser's images

import { readFileSync } from "node:fs";
import path from "node:path";
import { brotliCompressSync, constants } from "node:zlib";
import { unpack } from "../../hangar/pipeline/pack/index.js";

/**
 * @typedef {object} Model
 * @property {string} name
 * @property {string} file
 * @property {number} level -1 for the reference
 * @property {import("three").Object3D} scene
 * @property {import("three").AnimationClip[]} animations
 * @property {Map<string, import("three").Object3D>} nodes By name
 * @property {number} bytes As a visitor downloads it
 */

/** Quicker than the site's own compression, and a few per cent larger. */
const downloadBytes = (bytes) =>
  brotliCompressSync(bytes, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_LGWIN]: 24 },
  }).length;

const materialPlugin = ({ THREE }) => (parser) => ({
  name: "materials_without_images",
  loadMaterial: async (index) => {
    const given = parser.json.materials[index];
    const surface = given.pbrMetallicRoughness ?? {};
    const material = new THREE.MeshStandardMaterial({ name: given.name });

    // Read by the picture check, which finds the textures itself
    material.userData.index = index;
    material.side = given.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
    material.color.fromArray(surface.baseColorFactor ?? [1, 1, 1]);

    return material;
  },
});

/**
 * Load a file. Every call gives a scene of its own: a rig changes it.
 * @param {Awaited<ReturnType<import("./aeronautic.js").loadAeronautic>>} libraries
 * @param {string} file
 * @param {number} level
 * @returns {Promise<Model>}
 */
export const loadModel = async (libraries, file, level) => {
  const bytes = readFileSync(file);
  const plain = unpack(bytes);
  const loader = new libraries.GLTFLoader();

  loader.setMeshoptDecoder(libraries.MeshoptDecoder);
  loader.register(materialPlugin(libraries));

  const { scene, animations } = await loader.parseAsync(
    plain.buffer.slice(plain.byteOffset, plain.byteOffset + plain.byteLength),
    "",
  );
  const nodes = new Map();

  scene.traverse((node) => {
    if (node.name) nodes.set(node.name, node);
  });
  scene.updateMatrixWorld(true);

  return { name: path.basename(file, ".glb"), file, level, scene, animations, nodes, bytes: downloadBytes(bytes) };
};

export const meshesUnder = (node) => {
  const meshes = [];

  node.traverse((each) => {
    if (each.isMesh) meshes.push(each);
  });

  return meshes;
};

/** Whether a mesh is drawn as the page first shows it. */
export const isShown = (mesh) => {
  if (mesh.name.startsWith("CKPT_Hit_") || mesh.material?.name === "Hit_Invisible") return false;

  for (let node = mesh; node; node = node.parent) {
    if (node.userData.visible_default === false || !node.visible) return false;
  }

  return true;
};

/** What a mesh is called: its own name, or that of what holds it. */
export const nameOf = (node) => {
  for (let at = node; at; at = at.parent) {
    if (at.name) return at.name;
  }

  return "?";
};

/** Takes away what stands on the ground beside the jet, as a flight does. */
export const leaveGround = (root) => {
  const standing = [];

  root.traverse((node) => {
    if (node.userData.on_ground) standing.push(node);
  });
  for (const node of standing) node.removeFromParent();
};

/** The docs' own filter: the airframe, without the gear, the doors and the bay. */
const NOT_AIRFRAME = /^(GEAR_|DOOR_|HINGE_Gear|CTRL_Gear|HINGE_Door|CTRL_Door|PYLON_|BAY_)/;

export const isAirframe = (mesh) => {
  if (!isShown(mesh)) return false;

  for (let node = mesh; node; node = node.parent) {
    if (NOT_AIRFRAME.test(node.name)) return false;
  }

  return true;
};
