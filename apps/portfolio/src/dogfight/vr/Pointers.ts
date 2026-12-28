import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
} from "three";
import { createReached, type Reached } from "@/jet/cockpit/CockpitAim";
import { guardOver } from "@/jet/cockpit/controls";
import { ORDER, OVER_ALL } from "./overlay";
import type { Side } from "./VrHands";

/** How far a ray is drawn that meets nothing. */
const REACH_METERS = 1.2;
const THICKNESS_METERS = 0.0025;
/** How far a hand reaches past its controller in flight: no farther. */
const TOUCH_METERS = 0.25;
const GRIP = 1;
const PRESSED = 0.5;
const TICK = { strength: 0.25, milliseconds: 12 };

/** What presses the cockpit: the pilot's hand. */
export type CockpitHand = {
  reachAlong: (ray: Raycaster, into: Reached) => boolean;
  pointAlong: (ray: Raycaster, into: Reached) => boolean;
  lightReached: (found: Reached | null) => void;
  pressReached: (found: Reached) => void;
};

type Pointer = {
  readonly ray: Mesh<BoxGeometry, MeshBasicMaterial>;
  source: XRInputSource | null;
  /** What of the cockpit it is on */
  reached: Reached | null;
  /** Where that is written, frame after frame */
  readonly found: Reached;
  name: string | null;
  /** Whether it is on the missile's picture, to put it away */
  isOnPicture: boolean;
};

/** What a hand can put away. */
export type ReachedPicture = {
  distanceAlong: (ray: Raycaster) => number | null;
  close: () => void;
};

/** A hand that squeezes its grip flies with it, and reaches for nothing. */
const canTouch = ({ gamepad, hand }: XRInputSource): boolean =>
  gamepad !== undefined &&
  !hand &&
  (gamepad.buttons[GRIP]?.value ?? 0) < PRESSED;

const isGuarded = ({ control }: Reached): boolean =>
  control !== null &&
  (control.kind === "handle" ||
    control.guards !== undefined ||
    guardOver(control.id) !== null);

const nameOf = (reached: Reached | null): string | null =>
  reached &&
  (reached.control?.id ??
    reached.point!.screen.console.regionAt(
      reached.point!.across,
      reached.point!.down,
    )?.id ??
    null);

const tick = ({ gamepad }: XRInputSource): void => {
  const motors = (
    gamepad as
      | {
          hapticActuators?: {
            pulse?: (value: number, time: number) => unknown;
          }[];
        }
      | undefined
  )?.hapticActuators;

  motors?.[0]?.pulse?.(TICK.strength, TICK.milliseconds);
};

/**
 * A ray from each hand, held or bare, to press the menu on the screen with, and in
 * flight a short one from a controller, to press the cockpit with. It is of the
 * wearer's room, as their hands are.
 */
export class Pointers extends Group {
  protected readonly _session: XRSession;
  protected readonly _picture: ReachedPicture;
  protected readonly _pointers: readonly Pointer[];
  protected readonly _geometry = new BoxGeometry(1, 1, 1).translate(0, 0, -0.5);
  protected readonly _material = new MeshBasicMaterial({
    ...OVER_ALL,
    opacity: 0.7,
  });
  protected readonly _raycaster = new Raycaster();
  protected readonly _direction = new Vector3();
  protected _cockpit: CockpitHand | null = null;
  protected _isMenu = false;

  constructor(session: XRSession, picture: ReachedPicture) {
    super();
    this._session = session;
    this._picture = picture;
    this._pointers = [0, 1].map(() => {
      const ray = new Mesh(this._geometry, this._material);

      ray.renderOrder = ORDER.ray;
      ray.frustumCulled = false;
      ray.scale.set(THICKNESS_METERS, THICKNESS_METERS, REACH_METERS);
      this.add(ray);

      return {
        ray,
        source: null,
        reached: null,
        found: createReached(),
        name: null,
        isOnPicture: false,
      };
    });
    session.addEventListener("select", this._select);
  }

  /**
   * Takes in where the hands point.
   * @hot
   */
  track(frame: XRFrame, space: XRReferenceSpace): void {
    const { inputSources } = this._session;

    for (let index = 0; index < this._pointers.length; index += 1) {
      const pointer = this._pointers[index]!;
      const source = inputSources[index] ?? null;
      const pose = source && frame.getPose(source.targetRaySpace, space);

      pointer.source = pose ? source : null;
      pointer.ray.visible = Boolean(pose);
      if (!pose) continue;

      const { position, orientation } = pose.transform;

      pointer.ray.position.set(position.x, position.y, position.z);
      pointer.ray.quaternion.set(
        orientation.x,
        orientation.y,
        orientation.z,
        orientation.w,
      );
    }
  }

  /**
   * Finds what of the cockpit each hand is on, and lights it. The cockpit must
   * still be where it was last drawn, as the jet's own parts are.
   * @param isMenu Whether the menu is up, which is pointed at from anywhere
   * @hot
   */
  reach(cockpit: CockpitHand | null, isMenu: boolean): void {
    let lit: Reached | null = null;

    for (const pointer of this._pointers) {
      this._reachWith(pointer, cockpit, isMenu);
      lit ??= pointer.reached;
    }
    // As it is taken away, what was lit goes out
    (cockpit ?? this._cockpit)?.lightReached(lit);
    this._cockpit = cockpit;
    this._isMenu = isMenu;
  }

  /**
   * Presses what a hand is on.
   * @returns Whether there was something, and the trigger is spent
   */
  press(side: Side, isSure: boolean): boolean {
    const pointer = this._pointers.find(
      ({ source }) => source?.handedness === side,
    );

    if (!this._cockpit || this._isMenu) return false;
    if (pointer?.isOnPicture === true) {
      if (!isSure) this._picture.close();

      return true;
    }
    if (!pointer?.reached) return false;
    // What is guarded, and the handle, only by a trigger held on it
    // A left hand on a guard has not asked for a lock: it may be holding
    if (isGuarded(pointer.reached) !== isSure) return side === "left";

    this._cockpit.pressReached(pointer.reached);

    return true;
  }

  override dispose(): void {
    this._session.removeEventListener("select", this._select);
    this._geometry.dispose();
    this._material.dispose();
  }

  /** @hot */
  protected _aimAlong(ray: Mesh, far: number): Raycaster {
    const { _raycaster: raycaster, _direction: direction } = this;

    ray.updateWorldMatrix(true, false);
    raycaster.far = far;
    raycaster.ray.origin.setFromMatrixPosition(ray.matrixWorld);
    raycaster.ray.direction.copy(
      direction.set(0, 0, -1).transformDirection(ray.matrixWorld),
    );

    return raycaster;
  }

  /** @hot */
  protected _reachWith(
    pointer: Pointer,
    cockpit: CockpitHand | null,
    isMenu: boolean,
  ): void {
    const { ray, source, found } = pointer;
    const toPicture = isMenu || !cockpit ? null : this._toPicture(pointer);
    const isReaching =
      cockpit !== null &&
      source !== null &&
      // It hangs before all that is of the cockpit
      toPicture === null &&
      (isMenu
        ? cockpit.pointAlong(this._aimAlong(ray, Infinity), found)
        : canTouch(source) &&
          cockpit.reachAlong(this._aimAlong(ray, TOUCH_METERS), found));

    pointer.reached = isReaching ? found : null;
    pointer.isOnPicture = toPicture !== null;
    this._showRay(pointer, toPicture, isMenu);

    const name = pointer.isOnPicture ? "picture" : nameOf(pointer.reached);

    // A tick as the hand comes to something else
    if (source && name !== null && name !== pointer.name) tick(source);
    pointer.name = name;
  }

  /**
   * How far the missile's picture is from a hand that is by it, or null.
   * @hot
   */
  protected _toPicture({ ray, source }: Pointer): number | null {
    if (!source || !canTouch(source)) return null;

    return this._picture.distanceAlong(this._aimAlong(ray, TOUCH_METERS));
  }

  /** @hot */
  protected _showRay(
    { ray, source, reached }: Pointer,
    toPicture: number | null,
    isMenu: boolean,
  ): void {
    const meters = reached?.distance ?? toPicture;

    ray.visible = meters !== null || (isMenu && source !== null);
    ray.scale.z = meters ?? REACH_METERS;
  }

  /** A press of the trigger, or two fingertips of a bare hand together. */
  protected readonly _select = ({ inputSource }: XRInputSourceEvent): void => {
    // In flight the trigger is the hands' own: see `VrHands`
    if (!this._isMenu) return;

    const pointer = this._pointers.find(({ source }) => source === inputSource);

    if (pointer?.reached) this._cockpit?.pressReached(pointer.reached);
  };
}
