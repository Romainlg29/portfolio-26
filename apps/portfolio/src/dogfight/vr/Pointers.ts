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
import type { MenuKey } from "./pages";
import { ORDER, OVER_ALL } from "./overlay";
import type { VrMenu } from "./VrMenu";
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
  lightReached: (found: Reached | null) => void;
  pressReached: (found: Reached) => void;
};

type Pointer = {
  readonly ray: Mesh<BoxGeometry, MeshBasicMaterial>;
  source: XRInputSource | null;
  key: MenuKey | null;
  /** What of the cockpit it is on, in flight */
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
 * A ray from each hand, held or bare, to choose from the menu with, and in
 * flight a short one from a controller, to press the cockpit with. It is of the
 * wearer's room, as their hands are.
 */
export class Pointers extends Group {
  protected readonly _session: XRSession;
  protected readonly _menu: VrMenu;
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

  constructor(session: XRSession, menu: VrMenu, picture: ReachedPicture) {
    super();
    this._session = session;
    this._menu = menu;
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
        key: null,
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

  /** Finds what each points at, once the cockpit is where it is to be drawn. */
  point(): void {
    for (const pointer of this._pointers) pointer.key = this._keyOf(pointer);
    this._menu.mark(this._pointers.map(({ key }) => key));
  }

  /**
   * Finds what of the cockpit each hand is on, and lights it. The cockpit must
   * still be where it was last drawn, as the jet's own parts are.
   * @param cockpit None while the menu is up
   * @hot
   */
  reach(cockpit: CockpitHand | null): void {
    let lit: Reached | null = null;

    for (const pointer of this._pointers) {
      this._reachWith(pointer, cockpit);
      lit ??= pointer.reached;
    }
    // As the menu comes up, what was lit goes out
    (cockpit ?? this._cockpit)?.lightReached(lit);
    this._cockpit = cockpit;
  }

  /**
   * Presses what a hand is on.
   * @returns Whether there was something, and the trigger is spent
   */
  press(side: Side, isSure: boolean): boolean {
    const pointer = this._pointers.find(
      ({ source }) => source?.handedness === side,
    );

    if (this._cockpit && pointer?.isOnPicture === true) {
      if (!isSure) this._picture.close();

      return true;
    }
    if (!this._cockpit || !pointer?.reached) return false;
    // What is guarded, and the handle, only by a trigger held on it
    if (isGuarded(pointer.reached) !== isSure) return false;

    this._cockpit.pressReached(pointer.reached);

    return true;
  }

  override dispose(): void {
    this._session.removeEventListener("select", this._select);
    this._geometry.dispose();
    this._material.dispose();
  }

  protected _keyOf({ ray, source }: Pointer): MenuKey | null {
    ray.scale.z = REACH_METERS;
    if (!source) return null;

    const [hit] = this._aimAlong(ray, Infinity).intersectObject(
      this._menu,
      false,
    );

    if (!hit?.uv) return null;

    ray.scale.z = hit.distance;

    return this._menu.keyAt(hit.uv);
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
  protected _reachWith(pointer: Pointer, cockpit: CockpitHand | null): void {
    const { ray, source, found } = pointer;
    const canReach = cockpit !== null && source !== null && canTouch(source);
    // It hangs before all that is of the cockpit
    const toPicture = canReach
      ? this._picture.distanceAlong(this._aimAlong(ray, TOUCH_METERS))
      : null;
    const isReaching =
      canReach &&
      toPicture === null &&
      cockpit.reachAlong(this._aimAlong(ray, TOUCH_METERS), found);

    pointer.reached = isReaching ? found : null;
    if (cockpit) {
      ray.visible = isReaching || toPicture !== null;
      if (isReaching) ray.scale.z = found.distance;
      else if (toPicture !== null) ray.scale.z = toPicture;
    }
    pointer.isOnPicture = toPicture !== null;

    const name = pointer.isOnPicture ? "picture" : nameOf(pointer.reached);

    // A tick as the hand comes to something else
    if (source && name !== null && name !== pointer.name) tick(source);
    pointer.name = name;
  }

  /** A press of the trigger, or two fingertips of a bare hand together. */
  protected readonly _select = ({ inputSource }: XRInputSourceEvent): void => {
    // In flight the trigger is the hands' own: see `VrHands`
    if (this._cockpit) return;

    const pointer = this._pointers.find(({ source }) => source === inputSource);

    pointer?.key?.press();
  };
}
