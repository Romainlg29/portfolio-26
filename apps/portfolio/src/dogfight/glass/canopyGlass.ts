import {
  BufferAttribute,
  BufferGeometry,
  type DepthTexture,
  type Material,
  Matrix4,
  type Mesh,
  type Object3D,
  Vector3,
} from "three";
import {
  atan,
  cameraFar,
  cameraNear,
  perspectiveDepthToViewZ,
  positionGeometry,
  positionView,
  screenUV,
  smoothstep,
  texture,
  vec2,
  vec3,
} from "three/tsl";
import type { Node } from "three/webgpu";
import { meshesOf } from "@/scene/meshesOf";

/** The glass that the pilot sees from the inside. */
const INNER_GLASS = "Canopy_Glass_Inner";
/** The line along the jet that the canopy is bent round, and how far off it is. */
const AXIS_HEIGHT = 0.7;
const RADIUS = 0.6;

/** The canopy's glass, in the jet's own frame, to draw on. */
export const copyGlass = (jet: Object3D): BufferGeometry => {
  const glass = meshesOf(jet).find(
    ({ material }) => (material as Material).name === INNER_GLASS,
  ) as Mesh | undefined;
  const copy = new BufferGeometry();

  if (!glass) return copy;

  jet.updateWorldMatrix(true, true);

  const toJet = new Matrix4()
    .copy(jet.matrixWorld)
    .invert()
    .multiply(glass.matrixWorld);
  const { position } = glass.geometry.attributes;
  const places = new Float32Array(position!.count * 3);
  const place = new Vector3();

  for (let index = 0; index < position!.count; index += 1) {
    place
      .fromBufferAttribute(position!, index)
      .applyMatrix4(toJet)
      .toArray(places, index * 3);
  }
  copy.setAttribute("position", new BufferAttribute(places, 3));
  copy.setIndex(glass.geometry.index);

  return copy;
};

/** Where a point is on the glass, as if that were rolled out flat. */
export type OnGlass = {
  /** Metres round the canopy, to the right, and aft */
  place: Node<"vec2">;
  /** The way round the canopy, in the jet's frame */
  round: Node<"vec3">;
};

export const onGlass = (): OnGlass => {
  const x = positionGeometry.x;
  const y = positionGeometry.y.sub(AXIS_HEIGHT);
  const angle = atan(x, y);

  return {
    place: vec2(angle.mul(RADIUS), positionGeometry.z),
    round: vec3(angle.cos(), angle.sin().negate(), 0),
  };
};

/**
 * 0 where the canopy's frame is right behind the glass: a haze there would show
 * as a grey band along it. 1 where the view is.
 * @param depth How far off what is solid is, in the frame that is drawn
 */
export const clearOfFrame = (depth: DepthTexture): Node<"float"> => {
  const { x: solid } = texture(depth, screenUV);
  const behind = positionView.z.sub(
    perspectiveDepthToViewZ(solid, cameraNear, cameraFar),
  );

  return smoothstep(0.2, 0.6, behind);
};
