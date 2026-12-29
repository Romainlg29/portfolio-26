import {
  Box3,
  type Intersection,
  MathUtils,
  Matrix4,
  type Object3D,
  type PerspectiveCamera,
  Ray,
  type Raycaster,
  Vector3,
} from "three";
import { CONSOLE_WIDTH, type Region } from "@/consoles/regions";
import { playCue } from "@/sound/cues";
import { PANEL_AT } from "@/sound/places";
import { isCovered } from "./actions";
import {
  type Control,
  type ControlId,
  type ControlKind,
  controlNamed,
  isOnLever,
  controls,
} from "./controls";
import { touchBoxOf } from "./joinControls";
import { boxOnScreen, type Pickable, pickNear, pickUnder } from "./pickControl";
import { type CockpitScreen, type ScreenPoint, screenPointAt } from "./screens";
import { useCockpit } from "./useCockpit";

/** The least a target is across, for a mouse and for a finger. */
const MOUSE_PIXELS = 20;
const FINGER_PIXELS = 44;
/** How much larger than itself a control is to a hand that reaches for it. */
const HAND_METERS = 0.008;

const inverse = new Matrix4();
const inNode = new Ray();
const grown = new Box3();
const hit = new Vector3();
const middle = new Vector3();
const ahead = new Vector3();
/** How far a control is from a hand, and how far that counts as. */
const span = { meters: 0, counted: 0 };

/** So much nearer another one has to be for a hand to be at that instead. */
const STAYS_METERS = 0.008;

/**
 * How near a finger has to be to a control for its hand to close on that. A
 * switch is meant from farther off than a button, which goes in at once.
 */
const MOST_METERS: Readonly<Record<ControlKind, number>> = {
  toggle: 0.1,
  guard: 0.1,
  lever: 0.1,
  knob: 0.1,
  button: 0.04,
  handle: 0.03,
  // A foot's, and what a hand has its own way to hold
  pedal: -1,
  stick: -1,
  throttle: -1,
};
/** From the finger's end back to where it and the thumb meet, and ahead of it. */
const BEHIND_METERS = 0.08;
const AHEAD_METERS = 0.25;
/** What of each of those metres counts. */
const AHEAD_COUNTS = 0.12;
const BEHIND_COUNTS = 0.35;
/** And of how far off its middle is, for one that is in two of them. */
const MIDDLE_COUNTS = 0.1;

/** What a hand is nearest to, and by how much. To be written into. */
export type Nearest = {
  control: Control | null;
  meters: number;
  /** The same, by how much it is what is meant: less for what it points at */
  counted: number;
};

/** A place of the picture, in pixels from its corner. */
export type Point = { x: number; y: number };

/** What there is at a place: a control, or a point of a screen, or neither. */
export type Aimed = { control: Control | null; point: ScreenPoint | null };

/** What a hand's ray meets, and how far off, in metres. To be written into. */
export type Reached = {
  control: Control | null;
  /** The point of a screen, when it is no control: `spot`, or null */
  point: ScreenPoint | null;
  readonly spot: ScreenPoint;
  distance: number;
};

/** One that nothing was written into yet. */
export const createReached = (): Reached => ({
  control: null,
  point: null,
  spot: { screen: null as never, across: 0, down: 0 },
  distance: 0,
});

const met: Intersection[] = [];

/**
 * Finds what is at a place of the picture, in the hangar and in the air. It
 * works out boxes, and never the meshes but for the two screens'.
 */
export class CockpitAim {
  protected readonly _canvas: HTMLCanvasElement;
  protected readonly _camera: PerspectiveCamera;
  protected readonly _nodes: ReadonlyMap<ControlId, Object3D>;
  protected readonly _screens: readonly CockpitScreen[];
  /** Where the model has a hand hold the stick, and the throttle */
  readonly grips: Readonly<Record<"left" | "right", Object3D | null>>;

  constructor(
    canvas: HTMLCanvasElement,
    camera: PerspectiveCamera,
    model: Object3D,
    screens: readonly CockpitScreen[],
  ) {
    this._canvas = canvas;
    this._camera = camera;
    this._screens = screens;
    this.grips = {
      left: model.getObjectByName("VR_Grip_Throttle_L") ?? null,
      right: model.getObjectByName("VR_Grip_Stick_R") ?? null,
    };
    this._nodes = new Map(
      controls.flatMap(({ id, node, isOutOfSight }) => {
        const found = model.getObjectByName(node);

        return found && isOutOfSight !== true ? [[id, found]] : [];
      }),
    );
  }

  /** The screen that has a mark for a thumb to move, if one has. */
  get markedScreen(): CockpitScreen | null {
    return this._screens.find(({ mark }) => mark !== undefined) ?? null;
  }

  get size(): { width: number; height: number } {
    const { clientWidth: width, clientHeight: height } = this._canvas;

    return { width, height };
  }

  /** How far the picture reaches from its middle, at a metre. */
  get tangents(): { across: number; up: number } {
    const up = Math.tan(MathUtils.degToRad(this._camera.fov / 2));

    return { across: up * this._camera.aspect, up };
  }

  /** The control and the point of a screen at a place of the window. */
  reach({ x, y }: Point, isFinger: boolean): Aimed {
    const pickables = this._pickables();
    const under = pickUnder(pickables, x, y);
    const point = under ? null : this.screenPoint({ x, y });
    const size = isFinger ? FINGER_PIXELS : MOUSE_PIXELS;
    const id = under ?? (point ? null : pickNear(pickables, x, y, size));

    return { control: id === null ? null : controlNamed(id), point };
  }

  /**
   * The nearest control or point of a screen on a ray, no farther than its far,
   * whatever the camera sees: what a hand reaches in a headset. The levers and
   * their buttons are not among them, nor the handle that ejects.
   * @returns Whether there is something, which is written into `into`
   * @hot
   */
  reachAlong(raycaster: Raycaster, into: Reached): boolean {
    into.control = null;
    into.point = null;
    into.distance = raycaster.far;
    for (const id of this._nodes.keys()) {
      if (!isOnLever(id) && id !== "eject") {
        this._meetControl(id, raycaster, into);
      }
    }
    for (const screen of this._screens) {
      met.length = 0;

      const hit = raycaster.intersectObject(screen.mesh, false, met)[0];

      if (!hit?.uv || hit.distance > into.distance) continue;
      // There is nothing to press on a bare patch of glass
      if (!screen.console.regionAt(hit.uv.x, hit.uv.y)) continue;

      into.control = null;
      into.spot.screen = screen;
      into.spot.across = hit.uv.x;
      into.spot.down = hit.uv.y;
      into.point = into.spot;
      into.distance = hit.distance;
    }

    return into.control !== null || into.point !== null;
  }

  /**
   * The point of a screen on a ray, and none of the controls: for a menu.
   * @returns Whether there is one, which is written into `into`
   * @hot
   */
  screenAlong(raycaster: Raycaster, into: Reached): boolean {
    into.control = null;
    into.point = null;
    into.distance = raycaster.far;
    for (const screen of this._screens) {
      this._meetScreen(screen, raycaster, into);
    }

    return into.point !== null;
  }

  /** Its node, or null for one that this jet has not, or that is not seen. */
  nodeOf(id: ControlId): Object3D | null {
    return this._nodes.get(id) ?? null;
  }

  /**
   * What a hand would take: what its first finger is on or points at, or else the
   * nearest to that finger. The levers and their buttons are not among them.
   * @param finger From the finger's end, the way it points
   * @param into What it was at, where a hand that trembles stays, and is at now
   * @hot
   */
  nearestTo(finger: Ray, into: Nearest): void {
    const { control: before } = into;
    let least = Infinity;

    into.control = null;
    into.meters = Infinity;
    into.counted = Infinity;
    for (const id of this._nodes.keys()) {
      const control = controlNamed(id);

      if (isOnLever(id) || isCovered(id)) continue;
      if (!this._measure(finger, this._nodes.get(id)!)) continue;
      if (span.counted > MOST_METERS[control.kind]) continue;

      const stays = control === before ? STAYS_METERS : 0;

      if (span.counted - stays >= least) continue;

      least = span.counted - stays;
      into.control = control;
      into.meters = span.meters;
      into.counted = span.counted;
    }
  }

  /**
   * Finds how far a control is from a finger, or from the hand behind it. What it
   * points at counts as nearer than what is aside of it.
   * @returns Whether it has a place at all, and is written into `span`
   * @hot
   */
  protected _measure(finger: Ray, node: Object3D): boolean {
    const box = touchBoxOf(node);

    if (!box) return false;

    inNode.copy(finger).applyMatrix4(inverse.copy(node.matrixWorld).invert());
    box.getCenter(middle);

    const along = MathUtils.clamp(
      ahead.copy(middle).sub(inNode.origin).dot(inNode.direction),
      -BEHIND_METERS,
      AHEAD_METERS,
    );

    hit.copy(inNode.origin).addScaledVector(inNode.direction, along);

    const aside = box.distanceToPoint(hit);

    span.meters = aside + Math.max(along, 0);
    span.counted =
      aside +
      hit.distanceTo(middle) * MIDDLE_COUNTS +
      along * (along > 0 ? AHEAD_COUNTS : -BEHIND_COUNTS);

    return true;
  }

  /** @hot */
  protected _meetScreen(
    screen: CockpitScreen,
    raycaster: Raycaster,
    into: Reached,
  ): void {
    met.length = 0;

    const found = raycaster.intersectObject(screen.mesh, false, met)[0];

    if (!found?.uv || found.distance > into.distance) return;

    into.spot.screen = screen;
    into.spot.across = found.uv.x;
    into.spot.down = found.uv.y;
    into.point = into.spot;
    into.distance = found.distance;
  }

  /** @hot */
  protected _meetControl(
    id: ControlId,
    raycaster: Raycaster,
    into: Reached,
  ): void {
    const node = this._nodes.get(id)!;
    const box = isCovered(id) ? null : touchBoxOf(node);

    if (!box) return;

    inverse.copy(node.matrixWorld).invert();
    inNode.copy(raycaster.ray).applyMatrix4(inverse);
    grown.copy(box).expandByScalar(HAND_METERS);
    if (!inNode.intersectBox(grown, hit)) return;

    const distance = hit
      .applyMatrix4(node.matrixWorld)
      .distanceTo(raycaster.ray.origin);

    if (distance > into.distance) return;

    into.control = controlNamed(id);
    into.distance = distance;
  }

  screenPoint({ x, y }: Point): ScreenPoint | null {
    const { width, height } = this.size;

    return screenPointAt(this._screens, this._camera, x / width, y / height);
  }

  /**
   * Lights what is pointed at on a screen, or nothing.
   * @returns Whether there is something to press there
   */
  hover(point: ScreenPoint | null): boolean {
    let isOverTile = false;

    for (const screen of this._screens) {
      const region =
        point?.screen === screen
          ? screen.console.hover(point.across, point.down)
          : screen.console.hover(null);

      isOverTile ||= region !== null;
    }

    return isOverTile;
  }

  /** Lights a control, or the one that is pointed out when there is none. */
  light(control: Control | null): void {
    const { active: before, pointedOut } = useCockpit.getState();
    const active = control?.id ?? pointedOut;

    if (before !== active) useCockpit.setState({ active });
  }

  regionAt({ screen, across, down }: ScreenPoint): Region | null {
    return screen.console.regionAt(across, down);
  }

  /** Presses what a screen has at a point. */
  pressScreen(point: ScreenPoint): void {
    const { across, down, screen } = point;

    playCue("tile", PANEL_AT);
    this.regionAt(point)?.activate({
      x: across * CONSOLE_WIDTH,
      y: down * screen.console.height,
    });
  }

  protected _pickables(): Pickable<ControlId>[] {
    const { size } = this;
    const pickables: Pickable<ControlId>[] = [];

    for (const [id, node] of this._nodes) {
      const touchBox = isCovered(id) ? null : touchBoxOf(node);
      const box =
        touchBox === null
          ? null
          : boxOnScreen(touchBox, node, this._camera, size);

      if (box) pickables.push({ id, box });
    }

    return pickables;
  }
}
