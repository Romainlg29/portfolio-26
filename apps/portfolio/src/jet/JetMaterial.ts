import {
  FrontSide,
  InterpolationSamplingMode,
  InterpolationSamplingType,
  Matrix4,
  type MeshStandardMaterial,
  RGFormat,
  type Texture,
  type Vector2,
  Vector3,
  Vector4,
} from "three";
import {
  attribute,
  cameraWorldMatrix,
  context,
  materialReference,
  mix,
  normalLocal,
  normalMap,
  normalView,
  positionGeometry,
  smoothstep,
  transformNormalToView,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import { engineGlow } from "@/hangar/engineGlow";
import { flameGleam, isMirror } from "@/hangar/flameGleam";
import { SCARRED_METERS } from "./scarredMeters";
import {
  plainColor,
  plainNormals,
  plainRoughness,
  plainScars,
} from "@/scene/plainTextures";

/** How far the weapon bay's doors have turned out of the light, 0 to 1. */
export const bayOpening = uniform(0);

/** The light worked out on a part at load, whose colour and strength can turn. */
export type LampLight = Node<"vec3"> & { value: Vector3 };

/** The bay's lamps: small, and a little warm beside the hangar's strips. */
const bayLamps = uniform(new Vector3(0.9, 0.84, 0.76));
/** How bright the legends are, 1 as they are left, and none without current. */
const legendLight = uniform(1);
/** The cockpit's own lamp, read by its finishes: see `floodCockpit`. */
const floodColor = new Vector3(0, 0, 0);
const NO_LIGHT = new Vector3(0, 0, 0);
/** Of a finish that is left as it was delivered. */
const PLAIN = new Vector3(1, 1, 1);
/** What comes into the open cockpit, none until then: see `openCockpit`. */
export const cockpitLight = uniform(new Vector3(0, 0, 0));

const COCKPIT_COLOR = new Vector3(0.86, 0.95, 1.05);

/**
 * Lets the light into the cockpit.
 * @param share Of it, 0 to 1
 * @hot
 */
export const openCockpit = (share: number): void => {
  cockpitLight.value.copy(COCKPIT_COLOR).multiplyScalar(share);
};

/** Lights the legends of the cockpit's buttons, 1 as they are left. */
export const lightLegends = (strength: number): void => {
  legendLight.value = strength;
};

const FLOOD_COLOR = new Vector3(0.3, 0.36, 0.34);

/**
 * Turns up the lamp over the pilot's shoulders, which lights the consoles.
 * @param share Of its light, 0 to 1
 */
export const floodCockpit = (share: number): void => {
  floodColor.copy(FLOOD_COLOR).multiplyScalar(share);
};

/** Of the flood light, what comes to a surface that faces the floor. */
const FLOOD_WRAP = 0.25;

/**
 * Slopes of the skin's map that are only its compression, and the ones that
 * are all relief: a step of a byte is 0.008, and comes in blocks of 8 texels.
 */
const NOISE_SLOPE = 0.014;
const RELIEF_SLOPE = 0.045;

/**
 * How far a point's normal is from the one inside its triangle: at an edge it
 * is read just outside, where it can turn past the eye and gleam as a dash.
 */
const edgeError = (): Node<"vec3"> =>
  varying(transformNormalToView(normalLocal))
    .setInterpolation(
      InterpolationSamplingType.PERSPECTIVE,
      InterpolationSamplingMode.CENTROID,
    )
    .normalize()
    .sub(normalView);

/** What any paint reflects of a light straight ahead of it. */
const PAINT_SHINE = 0.04;

/** Something of the material being drawn, by its name there. */
const own = <Type extends string>(name: string, type: Type): Node<Type> =>
  materialReference(name, type) as unknown as Node<Type>;

/** @param at Where it is read, if not where the model has it */
const ownTexture = (
  name: string,
  at?: readonly [Node<"float">, Node<"float">],
): Node<"vec4"> => {
  const read = materialReference(name, "texture") as unknown as Node<"vec4">;

  // As a node of its own it is told by its context where to be read
  return at ? context(read, { getUV: () => vec2(at[0], at[1]) }) : read;
};

/** The finish's bumps; the skin's are flat between its seams, all blocks. */
const bumps = (): Node<"vec3"> => {
  const read = ownTexture("_bumps");
  const slopes = read.xy.mul(2).sub(1);
  const seams = smoothstep(NOISE_SLOPE, RELIEF_SLOPE, slopes.length());
  const share = mix(1, seams, own("_seamShare", "float"));
  // Not kept in the map: a normal is one long
  const height = slopes.dot(slopes).oneMinus().saturate().sqrt();

  return vec3(slopes.mul(share), height).mul(0.5).add(0.5);
};

/** Up and down by turns, along straight lines: from 0 to 1. */
const zigzag = (along: Node<"float">): Node<"float"> =>
  along.fract().sub(0.5).abs().mul(2);

/** Which of its two shades a place is painted in: shards with straight edges. */
const splinters = (): Node<"float"> => {
  const { x, z } = positionGeometry;
  const across = zigzag(x.mul(0.21).add(z.mul(0.13)).add(0.2));
  const along = zigzag(z.mul(0.17).sub(x.mul(0.09)));
  const aslant = zigzag(x.mul(0.34).sub(z.mul(0.27)));

  return smoothstep(
    0.74,
    0.76,
    across.add(along).add(aslant.mul(0.5)).mul(0.6),
  );
};

/** How square to the ground skin must be for what is struck from above to show. */
const LEAST_LEVEL = 0.2;
const LEVEL = 0.5;
/** In the map of scars, the edge of a hole, and of the bare metal round it. */
const HOLE = 0.5;
const BARE = 0.3;
const BARE_METAL = vec3(0.3, 0.3, 0.31);
const SOOT = vec3(0.012, 0.011, 0.01);
const INSIDE = vec3(0.004, 0.004, 0.004);

/**
 * What struck the jet, seen from above as `Scars` has it: how much of a place is
 * open, bare metal and soot. A round goes in at the top and out at the bottom, so
 * both sides show the same.
 */
const scars = () => {
  const placed = vec4(positionGeometry, 1);
  const read = ownTexture("_scars", [
    placed.dot(own("_across", "vec4")),
    placed.dot(own("_along", "vec4")),
  ]);
  const level = smoothstep(LEAST_LEVEL, LEVEL, normalLocal.y.abs());
  const hole = smoothstep(HOLE - 0.03, HOLE + 0.03, read.x).mul(level);
  const bare = smoothstep(BARE - 0.04, BARE + 0.04, read.x).mul(level);

  return { hole, bare, soot: read.y.mul(level) };
};

/**
 * What draws every finish, told apart by what each reads of its material. Its
 * nodes are the same for all, so three builds one shader and compiles one,
 * where it would a score: they are the largest of the scene.
 */
const createNodes = () => {
  const paint = attribute<"vec4">("paint", "vec4");
  const surface = attribute<"vec4">("surface", "vec4");
  // What the bay's opening puts in the shade, its lamps then light
  const lampShare = surface.z.mul(mix(1, bayOpening, surface.w.ceil()));
  const relief = ownTexture("_relief");
  const { hole, bare, soot } = scars();
  const painted = ownTexture("_map")
    .rgb.mul(paint.rgb.mul(paint.rgb))
    .mul(mix(own("_dark", "vec3"), own("_light", "vec3"), splinters()));
  const color = mix(
    mix(mix(painted, SOOT, soot), BARE_METAL, bare),
    INSIDE,
    hole,
  );
  const normal = normalMap(
    bumps(),
    own("_bumpScale", "vec2"),
  ) as unknown as Node<"vec3">;
  const bent = normal.add(edgeError()).normalize();
  const facing = bent.transformDirection(cameraWorldMatrix);
  const flames = engineGlow(facing, true);
  const flood = facing.y.saturate().add(FLOOD_WRAP);
  const roughness = mix(relief.y.mul(paint.a), 1, hole.max(soot));
  const metalness = mix(relief.z.mul(surface.x), 0.8, bare).mul(
    hole.max(soot.mul(bare.oneMinus())).oneMinus(),
  );
  const openness = varying(surface.y.mul(surface.w.mul(bayOpening).oneMinus()));
  const gleam = flameGleam(
    facing,
    roughness,
    mix(vec3(PAINT_SHINE), color, metalness),
  );
  const lampLight = color
    .mul(
      own("_lampColor", "vec3")
        .mul(varying(lampShare))
        .add(own("_floodColor", "vec3").mul(flood))
        .add(flames.mul(openness).mul(isMirror(roughness).oneMinus())),
    )
    .add(gleam.mul(openness));

  return {
    color,
    roughness,
    metalness,
    openness,
    normal: bent,
    lampLight,
    /** For what glows by itself too, a button's legend */
    glow: ownTexture("_glowMap")
      .rgb.mul(own("_glow", "vec3").mul(legendLight))
      .add(lampLight),
  };
};

const nodes = createNodes();

/** Keeps a map's two slopes and not the rest: half of the memory it takes. */
const slopesOf = (normals: Texture): Texture => {
  normals.format = RGFormat;

  return normals;
};

/** The same for every finish that can be drawn at once: what it reads. */
export const finishKey = (material: MeshStandardMaterial): string =>
  [
    material.map?.uuid,
    material.roughnessMap?.uuid,
    material.normalMap?.uuid,
    material.normalScale.x,
    material.emissiveMap?.uuid,
    material.emissive.getHex(),
    material.side === FrontSide,
  ].join(" ");

type Coating = {
  /** What a jet is painted in, as so many times the grey of its texture */
  dark: Vector3;
  light: Vector3;
  /** How a mesh stands in the jet's own frame, by which it finds its scars */
  stands: Matrix4;
};

const UNPAINTED: Coating = { dark: PLAIN, light: PLAIN, stands: new Matrix4() };

/** All of a simple model in one picture. */
const ATLAS = "Jet_Atlas";

/** One way in the jet's frame, from 0 to 1 over the map. */
const rowOf = ({ elements }: Matrix4, row: 0 | 2, meters: number): Vector4 => {
  const [x, y, z, at] = [0, 4, 8, 12].map(
    (column) => elements[column + row]! / meters,
  ) as [number, number, number, number];

  return new Vector4(x, y, z, at + 0.5);
};

/**
 * Every finish of the jet that reads the same textures, as one material: the
 * colour, roughness, metalness and occlusion come with each point, so a strut, its bolts
 * and its hoses are one draw. See `joinGeometry` for the attributes.
 *
 * three takes no notice of a member whose name starts with a `_` as it tells
 * materials apart: these only change what the one shader reads.
 */
export class JetMaterial extends MeshStandardNodeMaterial {
  protected readonly _map: Texture;
  protected readonly _relief: Texture;
  protected readonly _bumps: Texture;
  protected readonly _bumpScale: Vector2;
  protected readonly _glowMap: Texture | null;
  protected readonly _glow: Vector3;
  protected readonly _seamShare: number;
  protected readonly _lampColor: Vector3;
  protected readonly _floodColor: Vector3;
  protected readonly _dark: Vector3;
  protected readonly _light: Vector3;
  /** From a point of the mesh to the map of scars, as a dot product each */
  protected readonly _across: Vector4;
  protected readonly _along: Vector4;
  protected _scars: Texture = plainScars;
  protected readonly _source: MeshStandardMaterial;
  protected readonly _lamps: LampLight;

  /**
   * @param source A loaded material, one of those it stands for
   * @param isSkin Whether it is the airframe's paint, smooth between its seams
   * @param lamps The light worked out on its parts at load
   */
  constructor(
    source: MeshStandardMaterial,
    isSkin: boolean,
    lamps: LampLight = bayLamps,
    { dark, light, stands }: Coating = UNPAINTED,
  ) {
    super();
    this._source = source;
    this._lamps = lamps;
    this._dark = dark;
    this._light = light;
    this._across = rowOf(stands, 0, SCARRED_METERS.wide);
    this._along = rowOf(stands, 2, SCARRED_METERS.long);
    this.name = source.name;
    this.side = source.side;

    const { r: red, g: green, b: blue } = source.emissive;

    this._map = source.map ?? plainColor;
    this._relief = source.roughnessMap ?? plainRoughness;
    this._bumps = source.normalMap ? slopesOf(source.normalMap) : plainNormals;
    this._bumpScale = source.normalScale.clone();
    this._glowMap = source.emissiveMap;
    this._glow = new Vector3(red, green, blue);
    this._seamShare = isSkin ? 1 : 0;
    this._lampColor = lamps.value;
    this._floodColor = lamps === cockpitLight ? floodColor : NO_LIGHT;

    this.colorNode = nodes.color;
    this.roughnessNode = nodes.roughness;
    this.metalnessNode = nodes.metalness;
    this.aoNode = nodes.openness;
    this.emissiveNode = this._glowMap ? nodes.glow : nodes.lampLight;
    this.normalNode = nodes.normal;
  }

  /** Whether it is what the outside of the jet is painted with. */
  get isPainted(): boolean {
    return this._seamShare === 1 || this.name === ATLAS;
  }

  /**
   * The same in two shades, which can be changed later on.
   * @param stands How what it is on stands in the jet's own frame
   */
  coated(dark: Vector3, light: Vector3, stands: Matrix4): JetMaterial {
    const isSkin = this._seamShare === 1;
    const coating = { dark, light, stands };

    return new JetMaterial(this._source, isSkin, this._lamps, coating);
  }

  /** Shows what struck the jet: see `Scars`. */
  scar(scars: Texture | null): void {
    this._scars = scars ?? plainScars;
  }
}
