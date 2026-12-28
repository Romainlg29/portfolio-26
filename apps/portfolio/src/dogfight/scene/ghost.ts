import type { Material, Mesh, Object3D } from "three";
import {
  mix,
  normalView,
  positionViewDirection,
  uniform,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

/** The name of the visitor's jet in the scene, for what makes its shaders. */
export const PILOT_JET = "PilotJet";

/** How strong an edge is drawn, and how sharp a bend makes the strongest. */
const EDGE = 0.34;
const EDGE_BEND = 1.6;
/** What stays of a face that turns away from the eye, and how soon it goes. */
const RIM = 0.05;
const RIM_POWER = 5;

const share = uniform(0);
/** Where the surface bends from one pixel to the next: a drawing in lines. */
const edge = normalView.fwidth().length().mul(EDGE_BEND).min(1).mul(EDGE);
const rim = normalView
  .dot(positionViewDirection)
  .abs()
  .oneMinus()
  .pow(RIM_POWER);

/**
 * What the jet is drawn with once its pilot sees through it: dark at first, then
 * only its edges. One for all of it, so it costs less than the jet itself.
 */
const material = new MeshBasicNodeMaterial({
  transparent: true,
  depthWrite: false,
  fog: false,
});

material.name = "Ghost";
material.colorNode = mix(
  vec3(0.012, 0.014, 0.018),
  vec3(0.3, 0.95, 0.62),
  share,
);
material.opacityNode = mix(1, edge.add(rim.mul(RIM)), share);

/** Sets how much the jet has faded, from 0 to 1. */
export const fadeGhost = (faded: number): void => {
  share.value = faded;
};

/** On no layer that a camera looks at. */
const NO_LAYERS = 0;

const isSheer = (own: Material | Material[]): boolean =>
  [own].flat().some(({ transparent }) => transparent);

/** The seat's two screens, which a pilot goes on reading through it all. */
const isScreen = ({ name, parent }: Object3D): boolean =>
  [name, parent?.name ?? ""].some((word) => word.startsWith("CKPT_Screen_"));

/**
 * Draws all under a node as a ghost, and what is seen through not at all. Whether
 * a part is visible is left to others. Returns how to put everything back.
 */
export const wearGhost = (root: Object3D): (() => void) => {
  const back: (() => void)[] = [];

  root.traverse((node) => {
    const mesh = node as Mesh;

    // Groups, bones and lamps draw nothing
    if (!("material" in node) || isScreen(node)) return;

    if (!mesh.isMesh || isSheer(mesh.material)) {
      const { mask } = node.layers;

      node.layers.mask = NO_LAYERS;
      back.push(() => void (node.layers.mask = mask));

      return;
    }

    const { material: own } = mesh;

    mesh.material = material;
    back.push(() => void (mesh.material = own));
  });

  return () => {
    for (const putBack of back) putBack();
  };
};
