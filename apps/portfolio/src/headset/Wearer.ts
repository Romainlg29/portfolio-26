import { type PerspectiveCamera, Quaternion, Vector3 } from "three";
import type { WebGPURenderer } from "three/webgpu";
import type { ViewName } from "@/camera/stations";
import { seeAll } from "@/dogfight/vr/eyes";
import { pictureEye } from "./PictureEye";
import { type Stance, stanceOf, yawAlong } from "./stances";

const UP = new Vector3(0, 1, 0);

const turned = new Quaternion();
const ahead = new Vector3();
const place = new Vector3();

/**
 * Whoever wears the headset: their room is put in the hangar so that their head
 * is where the station has it, however they sit or stand. From there on only
 * they move it.
 */
export class Wearer {
  protected readonly _renderer: WebGPURenderer;
  protected _stance: Stance;
  /** The room as the headset has it, before it is put in the hangar */
  protected _room: XRReferenceSpace | null = null;
  protected _isPlaced = false;

  constructor(renderer: WebGPURenderer, view: ViewName) {
    this._renderer = renderer;
    this._stance = stanceOf(view);
  }

  get stance(): Stance {
    return this._stance;
  }

  /** What the hands are found in, for them to be in the hangar as well. */
  get space(): XRReferenceSpace | null {
    return this._renderer.xr.getReferenceSpace();
  }

  /** Goes to another view, at once: they are to have their eyes shut. */
  standAt(view: ViewName): void {
    this._stance = stanceOf(view);
    this.center();
  }

  /** Has the way they look now be ahead. */
  center(): void {
    this._isPlaced = false;
  }

  /**
   * Takes in where the head is, before a frame is worked out.
   * @hot
   */
  track(frame: XRFrame): void {
    if (this._isPlaced) return;

    const { xr } = this._renderer;

    this._room ??= xr.getReferenceSpace();

    const pose = this._room === null ? null : frame.getViewerPose(this._room);

    // For a moment at first the headset does not know where it is
    if (pose) this._place(this._room!, pose.transform);
  }

  /**
   * Puts the scene's camera between the eyes, for all that is worked out by it.
   * @hot
   */
  look(camera: PerspectiveCamera): void {
    const { xr } = this._renderer;
    const { cameras } = xr.getCamera();

    xr.updateCamera(camera);
    if (cameras.length === 0) return;

    camera.position.set(0, 0, 0);
    for (const eye of cameras) {
      camera.position.addScaledVector(
        place.setFromMatrixPosition(eye.matrixWorld),
        1 / cameras.length,
      );
    }
    seeAll(camera, cameras);
    camera.updateMatrixWorld();
    pictureEye.follow(camera);
  }

  protected _place(
    room: XRReferenceSpace,
    { position, orientation }: XRRigidTransform,
  ): void {
    const { eye, yawRadians } = this._stance;
    const { x, y, z, w: real } = orientation;

    // Only which way it faces: up stays up, however the head is held
    ahead.set(0, 0, -1).applyQuaternion(turned.set(x, y, z, real));
    turned.setFromAxisAngle(UP, yawAlong(ahead) - yawRadians);
    place.copy(eye).negate().applyQuaternion(turned);

    const { x: right, y: up, z: back } = position;

    this._renderer.xr.setReferenceSpace(
      room.getOffsetReferenceSpace(
        new XRRigidTransform(
          { x: right + place.x, y: up + place.y, z: back + place.z },
          turned,
        ),
      ),
    );
    this._isPlaced = true;
  }
}
