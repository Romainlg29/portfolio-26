import { Tileset, type TilesetFrame } from "@earthkit/globe";
import {
  type BufferGeometry,
  type Camera,
  Group,
  Matrix4,
  Mesh,
  Object3D,
  type Texture,
  type Vector3,
} from "three";
import type { MeshBasicNodeMaterial, Node, WebGPURenderer } from "three/webgpu";
import { SUN_DIRECTION } from "../scene/air";
import { Buildings, type BuildingsOptions } from "./Buildings";
import {
  createGroundColor,
  eyePlace,
  GroundMaterial,
  type GroundShade,
} from "./GroundMaterial";
import type { GroundHeights } from "./heights";
import { createRockTexture } from "./rockTexture";
import { castShadows, createShadeTexture, shadeScaleOf } from "./shade";

/** Where it is on the globe, for earthkit: anywhere would do. */
const MIDDLE: [number, number] = [8.665, 42.27];
/** After the jet that hides it, and before the sea that it hides. */
const RENDER_ORDER = 0.4;
/** Tiles have north where the page has up, and up where it has south. */
const FROM_TILES = new Matrix4().makeRotationX(-Math.PI / 2);
const ANISOTROPY = 8;
/** So much coarser is a land that is not to be fine. */
const COARSER = 2;

type Tile = Mesh<BufferGeometry, GroundMaterial>;

const isTile = (object: Object3D): object is Tile =>
  object instanceof Mesh && object.material instanceof GroundMaterial;

/** The switch that earthkit puts on a tile's material, to have it fade. */
type Fading = { FEATURE_FADE: number };

const createFadingTile = ({ geometry, material }: Tile): Mesh => {
  const { colorNode, map, userData, defines } = material;
  const switches = defines as unknown as Fading;
  const { FEATURE_FADE: before } = switches;
  const fading = new GroundMaterial(colorNode as Node<"vec3">, map!, {
    texture: userData.shade as Texture,
    scale: userData.shadeScale as number,
  });

  // It gives the material another output for as long as it is on
  switches.FEATURE_FADE = 1;
  fading.outputNode = material.outputNode;
  switches.FEATURE_FADE = before;
  // Three has one shader do for two materials only if both have the same fields
  fading.defines = {};

  const mesh = new Mesh(geometry, fading);

  mesh.frustumCulled = false;

  return mesh;
};

/** What of the land may be left out while it is drawn. */
export type LandDetail = { isFineLand: boolean; hasBuildings: boolean };

/** A square picture that is drawn beside the page's own. */
export type SecondView = { camera: Camera; pixels: number };

export type GroundOptions = {
  heights: GroundHeights;
  /** Of its `tileset.json` */
  address: string;
  /** How many pixels of the screen one of a tile's picture may be spread on */
  coarsestPixels: number;
  /** None at all with null */
  buildings: Pick<BuildingsOptions, "address" | "reachMeters"> | null;
  /** Told when there is no land to be had */
  onFailure: (error: Error) => void;
};

/**
 * The land of Corsica, drawn by earthkit from tiles that are kept
 * with the page: finer ones where the eye is near. It goes by under the eye, as
 * the sea does.
 */
export class Ground extends Object3D {
  /** Which way the ground leans and how it is lit, and where its coast is: near, then far */
  readonly shades: readonly [GroundShade, GroundShade];
  /** What stands on it, near the eye */
  protected readonly _buildings: Buildings | null;
  protected readonly _tileset: Tileset;
  /** Puts the middle of the arena back from its place on the globe */
  protected readonly _arena = new Group();
  protected readonly _textures: Texture[];
  protected readonly _frame: Partial<TilesetFrame> = { atmosphere: null };
  protected readonly _coarsestPixels: number;
  protected _isReady = false;
  protected _second: SecondView | null = null;

  constructor({
    heights,
    address,
    coarsestPixels,
    buildings,
    onFailure,
  }: GroundOptions) {
    super();
    this._coarsestPixels = coarsestPixels;

    const { near, far } = heights;
    const farShadow = castShadows(far, SUN_DIRECTION, null);
    const nearShadow = castShadows(near, SUN_DIRECTION, farShadow);
    const farShade = createShadeTexture(farShadow);
    const rock = createRockTexture();
    const color = createGroundColor(rock, farShade);

    const nearShade = createShadeTexture(nearShadow);

    this._textures = [nearShade, farShade, rock];

    const shades: Partial<Record<string, GroundShade>> &
      Record<"near" | "far", GroundShade> = {
      near: { texture: nearShade, scale: shadeScaleOf(near).scale },
      far: { texture: farShade, scale: shadeScaleOf(far).scale },
    };

    this.shades = [shades.near, shades.far];
    this._buildings =
      buildings && new Buildings({ ...buildings, shade: shades.far });

    this._tileset = new Tileset({
      url: address,
      position: MIDDLE,
      errorTargetPixels: coarsestPixels,
      material: (own, object) => {
        const { map } = own as MeshBasicNodeMaterial;
        const shade = shades[object.name];

        if (!map || !shade) {
          throw new Error(`No light for the tile "${object.name}"`);
        }

        map.anisotropy = ANISOTROPY;
        (object as Mesh).renderOrder = RENDER_ORDER;

        return new GroundMaterial(color, map, shade);
      },
      onLoad: ({ object }) => {
        this._arena.matrix.copy(object.matrix).invert().premultiply(FROM_TILES);
      },
      onError: ({ error, url }) => {
        console.warn(`${url} did not load.`, error);
        // Without a tile a coarser one stays. Without the first there are none
        if (!this._tileset.ready) onFailure(error);
      },
    });
    this._arena.matrixAutoUpdate = false;
    this._arena.add(this._tileset.object);
    this.add(this._arena);
    if (this._buildings) this.add(this._buildings);
  }

  /** Whether all is there that was to be seen at first. */
  get isReady(): boolean {
    this._isReady ||= !this.isLoading;

    return this._isReady;
  }

  /** Whether some of what is to be seen now is still on its way. */
  get isLoading(): boolean {
    return !this._tileset.ready || this._tileset.loading;
  }

  /**
   * A tile as it is drawn while another one takes its place, by a shader of its
   * own. None may do so yet, and in a fight it is too late to make it. It
   * is not to be drawn, and has nothing of its own to be let go of.
   */
  createFading(): Mesh | null {
    const tiles: Tile[] = [];

    this._tileset.object.traverse((object) => {
      if (isTile(object)) tiles.push(object);
    });

    return tiles[0] ? createFadingTile(tiles[0]) : null;
  }

  /** Has it be coarser, and bare, for a device that has no time for more. */
  fit({ isFineLand, hasBuildings }: LandDetail): void {
    this._tileset.errorTargetPixels = isFineLand
      ? this._coarsestPixels
      : this._coarsestPixels * COARSER;
    if (this._buildings) this._buildings.visible = hasBuildings;
  }

  /** Has it be fine for a second camera too, or for none any more. */
  alsoShow(second: SecondView | null): void {
    if (second === this._second) return;

    const { tiles } = this._tileset;

    if (this._second) tiles.deleteCamera(this._second.camera);
    this._second = second;
    if (!second) return;

    tiles.setCamera(second.camera);
    tiles.setResolution(second.camera, second.pixels, second.pixels);
  }

  /**
   * Puts it under the eye, and picks the tiles that the camera sees.
   * @hot
   */
  follow(eye: Vector3, camera: Camera, renderer: WebGPURenderer): void {
    this.position.copy(eye).negate();
    eyePlace.value.set(eye.x, eye.z);
    this.updateMatrixWorld();
    // Its tiles are taken to stay where they are on the globe
    for (const tile of this._tileset.object.children) {
      tile.updateMatrixWorld(true);
    }
    camera.updateMatrixWorld();
    this._buildings?.follow(eye, camera);
    this._frame.camera = camera;
    this._frame.renderer = renderer;
    this._tileset.update(this._frame as TilesetFrame);
  }

  override dispose(): void {
    this._tileset.dispose();
    this._buildings?.dispose();
    for (const texture of this._textures) texture.dispose();
  }
}
