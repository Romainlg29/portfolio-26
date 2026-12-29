import {
  BackSide,
  Color,
  CustomBlending,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  OneFactor,
  type PerspectiveCamera,
  SrcColorFactor,
  Vector3,
  ZeroFactor,
} from "three";
import { gain, OWN_METERS } from "../scene/sight";
import { ORDER } from "@/headset/overlay";

/**
 * What the world is multiplied by: red and blue mostly go, and green stays, as
 * an image tube has it. Not quite the page's picture, which also darkens what is
 * blue: a blend cannot weigh one colour by another.
 */
export const PHOSPHOR = new Color().setRGB(0.1, 0.9, 0.16);
/**
 * Writes the tint for the light there is. It is more than 1 by night: what is
 * behind it gets that much brighter.
 * @hot
 */
export const nightTint = (color: Color): Color =>
  color.setRGB(PHOSPHOR.r * gain.x, PHOSPHOR.g * gain.y, PHOSPHOR.b * gain.z);

const DETAIL = 2;

const eyes = new Vector3();

/**
 * The night view in a headset, which the page's own shader of `CloudView` does
 * not draw for. A sphere round the head, at the distance past which all is the
 * world outside: where something is nearer, the cockpit and one's own jet, its
 * depth hides it, and elsewhere it tints what is behind. It costs one draw and
 * no copy of the picture.
 */
export class NightSight extends Mesh<IcosahedronGeometry, MeshBasicMaterial> {
  constructor() {
    super(
      new IcosahedronGeometry(OWN_METERS, DETAIL),
      new MeshBasicMaterial({
        color: PHOSPHOR,
        side: BackSide,
        // With the transparent ones, after all that is solid
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: CustomBlending,
        // What is there, times this colour, and its alpha as it was
        blendSrc: ZeroFactor,
        blendDst: SrcColorFactor,
        blendSrcAlpha: ZeroFactor,
        blendDstAlpha: OneFactor,
      }),
    );
    // After the flames, clouds and smoke, and before what the visor shows
    this.renderOrder = ORDER.night;
    this.frustumCulled = false;
    this.visible = false;
  }

  /**
   * Stays round the head, or out of the way.
   * @hot
   */
  follow(camera: PerspectiveCamera, inside: Object3D, isOn: boolean): void {
    this.visible = isOn;
    if (!isOn) return;

    nightTint(this.material.color);

    this.position.copy(inside.worldToLocal(camera.getWorldPosition(eyes)));
  }

  override dispose(): void {
    this.material.dispose();
    this.geometry.dispose();
  }
}
