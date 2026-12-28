import { createVolumeLayer, type VolumeTarget } from "@aeronautic/core";
import {
  type Camera,
  CustomBlending,
  DataTexture,
  Mesh,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  type Scene,
} from "three";
import { positionGeometry, texture, vec4 } from "three/tsl";
import { MeshBasicNodeMaterial, type TextureNode } from "three/webgpu";
import { solidScene } from "../clouds/solidScene";

/** Where aeronautic's own effects are drawn: over the sea, and under smoke. */
const RENDER_ORDER = 1;
/**
 * Farther than this a flame is a few pixels wide: too fine for half of them, and
 * cheap as it is.
 */
const NEAR_METERS = 250;

const isVisible = ({ visible }: Object3D): boolean => visible;

const isVolume = ({ userData }: Object3D): boolean =>
  "afterburnerBatch" in userData || "wingVapor" in userData;

/**
 * Draws the flames and the vapour of jets that are near at half the picture's width
 * and height, and lays them over it with the edges of what is before them kept sharp.
 * They are worked out along the way of every look through them: right behind a jet, as
 * a replay is, its flames took a third of the graphics card's time.
 *
 * What is seen through them is hidden by `solidScene`, so not for a headset.
 */
export class NearVolumes extends Mesh<PlaneGeometry, MeshBasicNodeMaterial> {
  /** What an effect of aeronautic is given as its `pass` */
  readonly pass: VolumeTarget;
  protected readonly _scene: Object3D;
  /** Nothing, for only the volumes to be in what is laid over the picture */
  protected readonly _nothing = new DataTexture(new Uint8Array(4), 1, 1);

  constructor(scene: Scene, camera: Camera) {
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });

    super(new PlaneGeometry(2, 2), material);

    const layer = createVolumeLayer(scene, camera);

    this._nothing.needsUpdate = true;
    this._scene = scene;
    this.pass = {
      scene: layer.scene,
      backdrop: solidScene,
      volumePass: layer.volumePass,
      dispose: layer.dispose,
    };
    // Over all of the screen
    material.vertexNode = vec4(positionGeometry.xy, 0, 1);
    material.colorNode = layer.composite({
      color: texture(this._nothing) as unknown as TextureNode,
      depth: solidScene.depth as unknown as TextureNode,
    });
    this.frustumCulled = false;
    this.renderOrder = RENDER_ORDER;
    this.visible = false;
  }

  /**
   * Has an effect be drawn here while it is near, and else in the scene itself.
   * @param meters How far it is from the eye
   * @hot
   */
  take(effect: Object3D, meters: number): void {
    this._put(effect, meters < NEAR_METERS);
  }

  /**
   * Shows it only while there is something in it: an empty one costs time too.
   * @hot
   */
  follow(): void {
    this.visible = this.pass.scene.children.some(isVisible);
  }

  /**
   * Shows all of them at once, for one frame: in here, or in the scene itself. Their
   * shaders are not the same, and have to be made before anybody sees them.
   */
  rehearse(isNear: boolean): void {
    const { scene } = this.pass;

    for (const effect of [...scene.children, ...this._scene.children]) {
      if (!isVolume(effect)) continue;

      this._put(effect, isNear);
      effect.visible = true;
    }
    this.visible = isNear;
  }

  override dispose(): void {
    this.pass.dispose();
    this._nothing.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }

  /** @hot */
  protected _put(effect: Object3D, isNear: boolean): void {
    const place = isNear ? this.pass.scene : this._scene;

    if (effect.parent !== place) place.add(effect);
  }
}
