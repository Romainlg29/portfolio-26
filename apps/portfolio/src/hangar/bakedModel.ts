import type { Mesh, MeshStandardMaterial, Object3D } from "three";
import { mix, uniform } from "three/tsl";
import type { Material, Node } from "three/webgpu";
import { loadModel } from "@/loading";
import { meshesOf } from "@/scene/meshesOf";
import { BakedMaterial } from "./BakedMaterial";
import { GlowMaterial } from "./GlowMaterial";
import { type Lighting, loadLighting } from "./Lighting";
import { lampsLeft } from "./tunnelFire";
import { TunnelFrameMaterial } from "./TunnelFrameMaterial";
import { TunnelMaterial } from "./TunnelMaterial";

/** Drawn by something of their own: the floor's reflection, a console. */
const LEFT_ALONE = new Set(["Floor", "Screen"]);
/** Too far and too matt for a shine to be worth a read. */
const DULL = new Set(["Hangar_Palette"]);

/** The inside of the exhaust tunnel, which only its fire lights. */
const TUNNEL_LINER = "Tunnel_Liner";

/** Its outside, and all that stands round it. */
const TUNNEL_FRAME = "Tunnel_Frame";

const DOOR_LEAF = /^DOOR_Hangar_/;

const isDoorLeaf = (node: Object3D | null): boolean =>
  node !== null && (DOOR_LEAF.test(node.name) || isDoorLeaf(node.parent));

/** The states a lamp is on in: its own, or its parent's when it has several. */
const statesOf = (node: Object3D | null): string =>
  node === null
    ? ""
    : ((node.userData as { states?: string }).states ?? statesOf(node.parent));

/** What a lamp's light is multiplied by as the day comes in. */
const shareOf = (states: string, { daylight }: Lighting): Node<"float"> => {
  const byNight = uniform(states === "daylight" ? 0 : 1);
  const byDay = uniform(states === "lit" ? 0 : 1);

  return mix(byNight, byDay, daylight).mul(lampsLeft);
};

/**
 * Lets go of the normals where none is read. They are memory for nothing, and
 * two meshes whose points are not told alike are not drawn by one pipeline.
 */
const dropNormals = ({ geometry }: Mesh, material: Material): void => {
  const isDull = DULL.has(material.name);

  if (isDull || material instanceof GlowMaterial) {
    geometry.deleteAttribute("normal");
  }
};

/** The air's glow, which follows the mood as a lamp does not. */
const isHaze = (source: MeshStandardMaterial): boolean =>
  source.transparent && source.map !== null;

const dress = (
  source: MeshStandardMaterial,
  mesh: Object3D,
  lighting: Lighting,
): Material => {
  if (source.name === TUNNEL_LINER) {
    return new TunnelMaterial(source.name, lighting);
  }

  if (source.name === TUNNEL_FRAME) {
    return new TunnelFrameMaterial(source, lighting);
  }

  const isGlowing = source.emissive.getHex() > 0 && !source.emissiveMap;

  if (!isGlowing) {
    return new BakedMaterial(
      source,
      lighting,
      !DULL.has(source.name),
      isDoorLeaf(mesh),
    );
  }

  const share = shareOf(statesOf(mesh), lighting);

  return new GlowMaterial(
    source,
    isHaze(source) ? share.mul(lighting.mood.haze) : share,
  );
};

/**
 * Loads one of the hangar's models and lights it: with its baked light, or
 * with its own when it is a lamp. Nothing on it is left for three to light.
 */
export const bakedModel = async (path: string): Promise<Object3D> => {
  const [{ scene }, lighting] = await Promise.all([
    loadModel(path),
    loadLighting(),
  ]);
  const dressed = new Map<Material, Material>();
  const dressedDoors = new Map<Material, Material>();

  for (const mesh of meshesOf(scene)) {
    const source = mesh.material as MeshStandardMaterial;

    if (LEFT_ALONE.has(source.name)) continue;

    const known = isDoorLeaf(mesh) ? dressedDoors : dressed;
    const material = known.get(source) ?? dress(source, mesh, lighting);

    known.set(source, material);
    mesh.material = material;
    dropNormals(mesh, material);
  }

  return scene;
};
