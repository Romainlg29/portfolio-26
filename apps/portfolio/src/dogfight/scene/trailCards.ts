import type { Mesh, Object3D } from "three";
import {
  attribute,
  cameraProjectionMatrix,
  positionGeometry,
  select,
  sign,
  smoothstep,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import type { MeshBasicNodeMaterial, Node } from "three/webgpu";

/**
 * How far off a puff is gone, and how far off it is whole, against its radius and how
 * far it reaches towards the eye.
 */
const GONE_AT = 0.6;
const WHOLE_AT = 2.5;
/** Shorter than this on the picture, a puff has no way that it lies. */
const LEAST_LENGTH = 1e-4;

/** Where the corners of a puff's card are, for the eye. */
const placeCorner = (
  center: Node<"vec4">,
  axis: Node<"vec4">,
): Node<"vec3"> => {
  const corner = positionGeometry.xy;
  const front = center.xyz.add(axis.xyz);
  const back = center.xyz.sub(axis.xyz);

  // From one end to the other as they are on the picture, where what is nearer is
  // further from the middle
  const drawn = front.xy
    .mul(back.z.negate())
    .sub(back.xy.mul(front.z.negate()))
    .toVar();
  const long = drawn.length().toVar();
  const along = select(
    long.greaterThan(LEAST_LENGTH),
    drawn.div(long.max(LEAST_LENGTH)),
    vec2(0, 1),
  ).toVar();
  const across = vec2(along.y, along.x.negate());
  const aside = across.mul(corner.x).add(along.mul(corner.y)).mul(center.w);

  return center.xyz.add(axis.xyz.mul(sign(corner.y))).add(vec3(aside, 0));
};

/**
 * Has the puffs of a trail by `@aeronautic/damage` look right from within it, as for who
 * flies behind a jet that burns.
 *
 * Each is a flat card along the trail. Aeronautic lays it by the way of the trail alone,
 * without how what is near grows larger: looked at along the trail, the cards lie
 * across it like blades. Here they lie as the trail does on the picture. Those that the
 * eye is about to fly through thin out, as aeronautic has it for its round ones.
 * @param mesh What the effect is drawn with
 */
export const layTrailCards = (mesh: Object3D): void => {
  const { material } = mesh as Mesh<never, MeshBasicNodeMaterial>;
  const center = attribute<"vec4">("puffCenter", "vec4");
  const axis = attribute<"vec4">("puffAxis", "vec4");
  // One of no size is not drawn, and must not be divided by
  const reach = center.w.add(axis.z.abs()).max(0.01);
  const share = smoothstep(GONE_AT, WHOLE_AT, center.z.negate().div(reach));

  material.vertexNode = cameraProjectionMatrix.mul(
    vec4(placeCorner(center, axis), 1),
  );
  // Its light is multiplied by its alpha already, so both thin alike
  material.fragmentNode = vec4(material.fragmentNode as Node<"vec4">).mul(
    varying(share),
  );
};
