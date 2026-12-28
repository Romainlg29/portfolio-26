import type { Camera, Object3D } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { compilePasses, type Pass } from "@/scene/rehearse";
import { PILOT_JET, wearGhost } from "./ghost";
import { HeatMaterial, wearHeat } from "./heat";

/** The other jets in the scene, for what makes their shaders. */
export const OUTSIDE_JET = "OutsideJet";

type Places = { camera: Camera; solid: Pass["target"] };

const compileWorn = async (
  renderer: WebGPURenderer,
  scene: Object3D,
  pass: Pass,
  putBack: () => void,
): Promise<void> => {
  try {
    await compilePasses(renderer, [pass], { inScene: scene, isAll: true });
  } finally {
    putBack();
  }
};

/**
 * Makes what the visitor's jet is drawn with once they see through it, and what
 * the other one is in the thermal picture.
 */
export const compileHelmet = async (
  renderer: WebGPURenderer,
  scene: Object3D,
  { camera, solid }: Places,
): Promise<void> => {
  const own = scene.getObjectByName(PILOT_JET);
  const other = scene.getObjectByName(OUTSIDE_JET);

  if (own) {
    await compileWorn(
      renderer,
      scene,
      { scene: own, camera, target: null },
      wearGhost(own),
    );
  }
  if (!other) return;

  const heat = new HeatMaterial();

  await compileWorn(
    renderer,
    scene,
    { scene: other, camera, target: solid, isOpaqueOnly: true },
    wearHeat(other, heat),
  );
};
