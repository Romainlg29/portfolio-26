import { Color } from "three";
import {
  attribute,
  cameraPosition,
  cos,
  float,
  Fn,
  int,
  mix,
  modelWorldMatrix,
  normalGeometry,
  normalize,
  positionGeometry,
  sin,
  smoothstep,
  step,
  texture,
  uniformArray,
  varying,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { sunLight, throughAir } from "../scene/air";
import { asWorn } from "../scene/sight";
import { CELL_METERS, STEP_METERS } from "./buildingFile";
import { EAVES, RIDGE } from "./buildingShape";
import { eyePlace, type GroundShade, landLight } from "./GroundMaterial";

/** The most that two bytes and one byte count, which are read as 0 to 1. */
const WORD = 65_535;
const BYTE = 255;
/**
 * Walls go on so far into the ground. The land's triangles are up to 4 m off, and
 * more so from afar, and no house may stand in the air.
 */
const FOUNDATION_METERS = 10;
/** The last of the way out, over which houses sink away. */
const SINKS_FROM = 0.8;

/** What sends the light back, by the looks of `buildings.py`: tiled, flat, shed, stone. */
const ROOFS = [0x9c_5a_3c, 0x9a_95_8c, 0xa9_ad_ae, 0x8a_80_70].map(
  (color) => new Color(color),
);
const WALLS = [0xd9_c6_a5, 0xd8_d2_c6, 0xb9_b8_b2, 0x94_89_77].map(
  (color) => new Color(color),
);
/** Some houses are painted: ochre and rose, more or less of it. */
const PAINT = vec3(1, 0.8, 0.62);

/** What the sunny ground throws back on what stands on it: most of the light in the shade. */
const FROM_GROUND = vec3(0.34, 0.29, 0.21);

const spot = attribute<"vec4">("spot", "vec4");
const sides = attribute<"vec2">("sides", "vec2");
const look = attribute<"vec4">("look", "vec4");

/** Some number from 0 to 1 that is each building's own, and not that of another use. */
const chance = (of: number): Node<"float"> => look.w.mul(of).fract();

const pick = (colors: Color[], kind: Node<"int">): Node<"vec3"> =>
  uniformArray(colors, "color").element(kind) as unknown as Node<"vec3">;

const wordMeters = float(WORD * STEP_METERS);
const roofMeters = look.y.mul(BYTE * STEP_METERS);
const half = sides.mul(wordMeters).div(2);

/** Turns something level as the building stands: from east to south, as the file has it. */
const turn = (along: Node<"float">, across: Node<"float">): Node<"vec3"> => {
  const angle = look.x.mul(Math.PI);

  return vec3(
    along.mul(cos(angle)).sub(across.mul(sin(angle))),
    0,
    along.mul(sin(angle)).add(across.mul(cos(angle))),
  );
};

/** Its middle, on the ground, as the scene has it. */
const middleIn = (height: Node<"float">): Node<"vec3"> =>
  vec3(spot.x.mul(CELL_METERS), height, spot.y.mul(CELL_METERS));

const inWorld = (place: Node<"vec3">): Node<"vec3"> =>
  modelWorldMatrix.mul(vec4(place, 1)).xyz;

/** Where a corner of the house is. Far off the whole house sinks into the ground. */
const placeCorner = (reachMeters: number): Node<"vec3"> =>
  Fn(() => {
    const level = positionGeometry.y;
    const middle = middleIn(spot.z.mul(wordMeters)).toVar();
    const away = inWorld(middle).sub(cameraPosition).length();
    const stands = smoothstep(
      reachMeters * SINKS_FROM,
      reachMeters,
      away,
    ).oneMinus();
    const height = spot.w
      .mul(wordMeters)
      .mul(step(EAVES, level))
      .add(roofMeters.mul(step(RIDGE, level)));
    const up = height.add(FOUNDATION_METERS).mul(stands).sub(FOUNDATION_METERS);
    const corner = positionGeometry.xz.mul(half);

    return middle.add(turn(corner.x, corner.y)).add(vec3(0, up, 0));
  })();

/** What a side of the house is painted with. */
const paint = (isRoof: Node<"float">): Node<"vec3"> => {
  const kind = int(look.z.mul(BYTE).add(0.5));
  const wall = pick(WALLS, kind).mul(PAINT.sub(1).mul(chance(7)).add(1));

  return mix(wall, pick(ROOFS, kind), isRoof).mul(
    chance(3).mul(0.35).add(0.75),
  );
};

/** What a side of the house sends back of the light there. */
const lightSide = ({ texture: map, scale }: GroundShade): Node<"vec3"> =>
  Fn(() => {
    const isRoof = step(0.5, normalGeometry.y);
    // A roof leans out by how high it is over half of the width
    const across = normalGeometry.z.mul(mix(1, roofMeters, isRoof));
    const normal = normalize(
      turn(normalGeometry.x, across).add(vec3(0, isRoof.mul(half.y), 0)),
    );
    const place = inWorld(middleIn(float(0))).xz.add(eyePlace);
    const shade = texture(map, place.mul(scale).add(0.5)).level(float(0));
    const thrownBack = sunLight
      .mul(FROM_GROUND)
      .mul(shade.z)
      .mul(normal.y.oneMinus());

    return paint(isRoof).mul(landLight(normal, shade).add(thrownBack));
  })();

/**
 * Draws every building of the island: the file's numbers are made a house by the
 * vertices, which also have its light, and its pixels have only the air.
 */
export class BuildingMaterial extends MeshBasicNodeMaterial {
  /**
   * @param shade How all of the island is lit
   * @param reachMeters Farther than this there are none
   */
  constructor(shade: GroundShade, reachMeters: number) {
    super({ fog: false });
    this.positionNode = placeCorner(reachMeters);
    this.colorNode = asWorn(throughAir(varying(lightSide(shade))));
  }
}
