import { type PerspectiveCamera, Quaternion, Vector3 } from "three";
import type { WebGPURenderer } from "three/webgpu";
import type { ViewName } from "@/camera/stations";
import { seeAll } from "@/dogfight/vr/eyes";
import { eyelids } from "./eyelids";
import { pictureEye } from "./PictureEye";
import { seatOffset, useSeatPlace } from "./seatPlace";
import { type Stance, stanceOf, yawAlong } from "./stances";

const UP = new Vector3(0, 1, 0);

const turned = new Quaternion();
const ahead = new Vector3();
const place = new Vector3();

/** How long it is dark round who steps somewhere else. */
const BLINK_SECONDS = 0.25;

/**
 * Whoever wears the headset: their room is put in the hangar so that their head
 * is where the station has it, however they sit or stand. From there on only
 * they move it.
 */
export class Wearer {
  protected readonly _renderer: WebGPURenderer;
  protected _view: ViewName;
  protected _stance: Stance;
  /** Where their eyes were last, and which way they looked */
  protected readonly _eye = new Vector3();
  protected _yawRadians = 0;
  /** The room as the headset has it, before it is put in the hangar */
  protected _room: XRReferenceSpace | null = null;
  protected _isPlaced = false;
  /** How far the seat was moved as they were last put in it */
  protected readonly _seat = seatOffset(new Vector3());
  protected readonly _leaveSeat: () => void;

  constructor(renderer: WebGPURenderer, view: ViewName) {
    this._renderer = renderer;
    this._view = view;
    this._stance = stanceOf(view);
    this._leaveSeat = useSeatPlace.subscribe(this._followSeat);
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
    this._view = view;
    this._stand(stanceOf(view));
  }

  /** Has the way they look now be ahead, where the view has them. */
  readonly center = (): void => this._stand(stanceOf(this._view));

  /** Stands somewhere else on the floor, as high and looking the same way. */
  stepTo(x: number, z: number): void {
    eyelids.cutTo(0);
    eyelids.turnTo(1, BLINK_SECONDS);
    this._stand({
      eye: new Vector3(x, this._eye.y, z),
      yawRadians: this._yawRadians,
    });
  }

  /** Turns on the spot, to the left. */
  turnBy(radians: number): void {
    this._stand({
      eye: this._eye.clone(),
      yawRadians: this._yawRadians + radians,
    });
  }

  dispose(): void {
    this._leaveSeat();
    this._room?.removeEventListener("reset", this.center);
  }

  /**
   * Takes in where the head is, before a frame is worked out.
   * @hot
   */
  track(frame: XRFrame): void {
    if (this._isPlaced) return;

    const { xr } = this._renderer;

    if (!this._room) {
      this._room = xr.getReferenceSpace();
      // The headset's own button to look ahead moves the room under them
      this._room?.addEventListener("reset", this.center);
    }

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
    this._eye.copy(camera.position);
    this._yawRadians = yawAlong(camera.getWorldDirection(ahead));
    pictureEye.follow(camera);
  }

  /** Goes with the seat as it is moved, wherever they lean or look. */
  protected readonly _followSeat = (): void => {
    const { xr } = this._renderer;
    const space = xr.getReferenceSpace()!;
    const { x, y, z } = this._seat.clone().sub(seatOffset(place));

    this._seat.copy(place);
    if (this._view !== "cockpit" || !this._isPlaced) return;

    xr.setReferenceSpace(
      space.getOffsetReferenceSpace(new XRRigidTransform({ x, y, z })),
    );
  };

  protected _stand(stance: Stance): void {
    this._stance = stance;
    this._isPlaced = false;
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
