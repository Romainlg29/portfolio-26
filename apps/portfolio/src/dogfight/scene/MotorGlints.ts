import {
  AdditiveBlending,
  type InstancedBufferAttribute,
  type InstancedBufferGeometry,
  Mesh,
  type Vector3Like,
} from "three";
import {
  attribute,
  cameraPosition,
  cameraWorldMatrix,
  Fn,
  positionGeometry,
  smoothstep,
  varying,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { hazeShare } from "./air";
import { addNumbers, createQuads } from "./quads";

/** Half as wide as it is seen, in radians: about two pixels. */
const RADIANS = 0.0024;
/** The flame is seen by itself up to the first, and only this from the second. */
const FROM_METERS = 250;
const TO_METERS = 1200;
const LIGHT = vec3(8, 6.2, 4);

/**
 * The points that burning motors are from far away. A flame is a few centimetres
 * across: some kilometres off it falls between the pixels, and it would twinkle.
 */
export class MotorGlints extends Mesh<
  InstancedBufferGeometry,
  MeshBasicNodeMaterial
> {
  /** Where each is, and whether it is lit */
  protected readonly _spots: InstancedBufferAttribute;

  constructor(count: number) {
    const geometry = createQuads(count);

    super(
      geometry,
      new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: AdditiveBlending,
      }),
    );
    this._spots = addNumbers(geometry, "spot", count);
    this.frustumCulled = false;
    this.renderOrder = 3;
    this._dress();
  }

  /** @hot */
  light(index: number, { x, y, z }: Vector3Like): void {
    this._spots.setXYZW(index, x, y, z, 1);
    this._spots.needsUpdate = true;
  }

  /**
   * Puts out all from this one on.
   * @hot
   */
  putOut(from: number): void {
    for (let i = from; i < this._spots.count; i += 1) {
      if (this._spots.getW(i) === 0) continue;

      this._spots.setW(i, 0);
      this._spots.needsUpdate = true;
    }
  }

  free(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  protected _dress(): void {
    const spot = attribute<"vec4">("spot", "vec4");
    const corner = positionGeometry.xy;
    const away = spot.xyz.sub(cameraPosition).length();

    this.material.positionNode = Fn(() => {
      const right = vec3(1, 0, 0).transformDirection(cameraWorldMatrix);
      const up = vec3(0, 1, 0).transformDirection(cameraWorldMatrix);
      const spread = right
        .mul(corner.x)
        .add(up.mul(corner.y))
        .mul(away.mul(RADIANS));

      return spot.w
        .greaterThan(0)
        .select(spot.xyz.add(spread), vec3(0, 1e6, 0));
    })();

    const soft = smoothstep(0, 1, varying(corner).length().oneMinus());
    const share = varying(smoothstep(FROM_METERS, TO_METERS, away));

    this.material.colorNode = LIGHT.mul(soft)
      .mul(share)
      .mul(hazeShare().oneMinus());
  }
}
