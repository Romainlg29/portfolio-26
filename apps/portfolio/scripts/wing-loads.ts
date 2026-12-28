import { join } from "node:path";
import { type Mesh, MeshStandardMaterial } from "three";
import { runnerImport } from "vite";
import { type Gltf, type Node, readGlb, writeGlb } from "./glb.ts";
import { repository } from "./rules-fingerprint.ts";

type Hardpoints = typeof import("../src/jet/hardpoints");
type Racks = typeof import("../src/jet/rackGeometry");

const FLOAT = 5126;
const PYLON = "STORE_Pylon";
const PYLON_HOOK = "HP_Pylon_C";

/** `stores.glb`, to which nodes and triangles are added. */
class StoresFile {
  protected readonly _gltf: Gltf;
  protected readonly _parts: Buffer[];

  constructor(path: string) {
    const { gltf, binary } = readGlb(path);

    this._gltf = gltf;
    // What fills it up to four bytes is not its buffer's
    this._parts = [binary.subarray(0, gltf.buffers[0]!.byteLength)];
  }

  nodeNamed(name: string): Node {
    return this._gltf.nodes.find((node) => node.name === name)!;
  }

  addNode(node: Node): number {
    return this._gltf.nodes.push(node) - 1;
  }

  /** Only what is in the scene is found by its name. */
  addToScene(node: Node): void {
    this._gltf.scenes[0]!.nodes.push(this.addNode(node));
  }

  meshOf(name: string): number {
    return this.nodeNamed(name)
      .children!.map((child) => this._gltf.nodes[child]!.mesh)
      .find((mesh) => mesh !== undefined)!;
  }

  /** The name of each store's node, by its kind. */
  storeNames(): Map<string, string> {
    return new Map(
      this._gltf.nodes.flatMap(({ name, extras }) =>
        extras?.store_kind === undefined
          ? []
          : [[extras.store_kind, name!] as const],
      ),
    );
  }

  /** Adds triangles, three points each, in the paint of another mesh. */
  addMesh(points: Float32Array, paintedAs: number): number {
    const { buffers, bufferViews, accessors, meshes } = this._gltf;
    const [buffer] = buffers;
    const axes = [0, 1, 2].map((axis) =>
      points.filter((_point, index) => index % 3 === axis),
    );

    bufferViews.push({
      buffer: 0,
      byteOffset: buffer!.byteLength,
      byteLength: points.byteLength,
    });
    buffer!.byteLength += points.byteLength;
    this._parts.push(Buffer.from(points.buffer));
    accessors.push({
      bufferView: bufferViews.length - 1,
      componentType: FLOAT,
      count: points.length / 3,
      type: "VEC3",
      min: axes.map((values) => Math.min(...values)),
      max: axes.map((values) => Math.max(...values)),
    });

    const { material } = meshes[paintedAs]!.primitives[0]!;
    const attributes = { POSITION: accessors.length - 1 };

    return meshes.push({ primitives: [{ material, attributes }] }) - 1;
  }

  write(path: string): void {
    writeGlb(path, this._gltf, Buffer.concat(this._parts));
  }
}

/**
 * Writes `stores.glb` again with all that can hang under a wing, each as one
 * node with its pylon, its rack and its stores. The page puts those together
 * itself, and draws the racks by code. Gives the nodes' names, by what they are.
 */
export const writeWingLoads = async (from: string, to: string) => {
  const source = join(repository, "apps/portfolio/src/jet");
  const [{ module: hardpoints }, { module: racks }] = await Promise.all([
    runnerImport<Hardpoints>(join(source, "hardpoints/index.ts")),
    runnerImport<Racks>(join(source, "rackGeometry.ts")),
  ]);
  const file = new StoresFile(from);
  const pylon = file.meshOf(PYLON);
  const translation = file.nodeNamed(PYLON_HOOK).translation!;
  const storeNames = file.storeNames();

  const addRack = (count: number): number => {
    const rack = racks.createRack(count, new MeshStandardMaterial());
    const { position } = (rack.children[0] as Mesh).geometry.attributes;

    return file.addMesh(new Float32Array(position!.array), pylon);
  };
  const addLoad = (id: string, children: number[]): string => {
    const name = `LOAD_${id}`;
    const hung = file.addNode({ translation, children });

    file.addToScene({ name, children: [file.addNode({ mesh: pylon }), hung] });

    return name;
  };

  const rackMeshes = new Map<number, number>(
    hardpoints.RACKS.map((count) => [count, addRack(count)]),
  );
  const loadNames = new Map<string, string>(
    hardpoints.loads.map(({ id, kind, count }) => {
      const mesh = file.meshOf(storeNames.get(kind)!);
      const rack = rackMeshes.get(count);
      const hung = hardpoints
        .stationsOf(count)
        .map((at) => file.addNode({ mesh, translation: [...at] }));

      return [
        id,
        addLoad(
          id,
          rack === undefined ? hung : [...hung, file.addNode({ mesh: rack })],
        ),
      ];
    }),
  );
  const bare = addLoad("pylon", []);

  file.write(to);

  return { loadNames, storeNames, bare };
};
