import type { MeshStandardMaterial } from "three";
import {
  attribute,
  float,
  normalView,
  positionViewDirection,
  uniform,
  varying,
} from "three/tsl";
import type { Node } from "three/webgpu";
import { cockpitLight, JetMaterial } from "../JetMaterial";

/** No control is lit. */
export const NONE = -1;

/** Which of the cockpit's controls is under the pointer: its bone. */
export const litControl = uniform(NONE);

const RIM = 0.16;
const TINT = 0.02;

const createHighlight = (): Node<"float"> => {
  const bone = attribute<"uvec4">("skinIndex", "uvec4").x;
  const isLit = varying(
    float(bone).sub(litControl).abs().lessThan(0.5).select(1, 0),
  );
  const facing = normalView.dot(positionViewDirection).saturate();

  return isLit.mul(facing.oneMinus().pow(2).mul(RIM).add(TINT));
};

const highlight = createHighlight();

/** The jet's own nodes with the light on them: made once, as those are. */
const litNodes = new Map<unknown, Node<"vec3">>();

const withHighlight = (glow: Node<"vec3">): Node<"vec3"> => {
  const known = litNodes.get(glow);

  if (known) return known;

  const lit = glow.add(highlight);

  litNodes.set(glow, lit);

  return lit;
};

/**
 * The finish of what the pilot's hands move: the jet's own, with a soft rim on
 * the one control the pointer or the keyboard is on.
 */
export class ControlMaterial extends JetMaterial {
  constructor(source: MeshStandardMaterial) {
    super(source, false, cockpitLight);
    this.emissiveNode = withHighlight(this.emissiveNode as Node<"vec3">);
  }
}
