import type { Object3D, PerspectiveCamera } from "three";
import { TOUCH_DRAG_PIXELS } from "@/access/touches";
import { useLook } from "@/camera";
import { CONSOLE_WIDTH, type Region } from "@/consoles/regions";
import { playCue } from "@/sound/cues";
import { PANEL_AT } from "@/sound/places";
import { flight } from "../settings";
import { hold, isCovered, letGo, press, turnTo } from "./actions";
import {
  type Control,
  type ControlId,
  controlNamed,
  controls,
} from "./controls";
import { touchBoxOf } from "./joinControls";
import { dropHandle, pullHandle, takeHandle } from "./ejectPull";
import { boxOnScreen, type Pickable, pickNear, pickUnder } from "./pickControl";
import { type CockpitScreen, type ScreenPoint, screenPointAt } from "./screens";
import { useCockpit } from "./useCockpit";

/** The least a target is across, for a mouse and for a finger. */
const MOUSE_PIXELS = 20;
const FINGER_PIXELS = 44;
/** Past this many pixels a press of a mouse is a drag. */
const DRAG_PIXELS = 7;
/** How far the stick, the throttle and a knob are pulled for all they have. */
const STICK_PIXELS = 130;
const THROTTLE_PIXELS = 220;
const KNOB_PIXELS = 200;
const RADIANS_PER_PIXEL = 0.0032;
const ZOOM_PER_WHEEL = 0.0012;
/** What a press on a small screen of a phone leans in to. */
const LEANT_IN = 2.3;
const SMALL_PIXELS = 700;

type Point = { x: number; y: number };

type Held = {
  start: Point;
  last: Point;
  control: Control | null;
  /** The control's share of travel when it was taken */
  from: number;
  isDragging: boolean;
  isFinger: boolean;
  /** Where on a screen it is, and what a drag there moves */
  at: ScreenPoint | null;
  pan?: Region["pan"];
};

const DRAGGED_KINDS = new Set(["stick", "throttle", "knob", "handle"]);

const shareOf = ({ id, kind }: Control): number =>
  kind === "throttle"
    ? flight.values.throttle
    : (useCockpit.getState().knobs[id] ?? 0);

/**
 * What a mouse or fingers do in the cockpit: press a control or a screen, pull
 * the stick, or turn the head by dragging whatever else there is. It works out
 * boxes, and never the meshes but for the two screens'.
 */
export class CockpitPointer {
  protected readonly _canvas: HTMLCanvasElement;
  protected readonly _camera: PerspectiveCamera;
  protected readonly _nodes: ReadonlyMap<ControlId, Object3D>;
  protected readonly _screens: readonly CockpitScreen[];
  protected readonly _fingers = new Map<number, Point>();
  protected _held: Held | null = null;
  protected _pinch = 0;

  constructor(
    canvas: HTMLCanvasElement,
    camera: PerspectiveCamera,
    model: Object3D,
    screens: readonly CockpitScreen[],
  ) {
    this._canvas = canvas;
    this._camera = camera;
    this._screens = screens;
    this._nodes = new Map(
      controls.flatMap(({ id, node, isOutOfSight }) => {
        const found = model.getObjectByName(node);

        return found && isOutOfSight !== true ? [[id, found]] : [];
      }),
    );
  }

  /** Listens to the canvas. Returns how to stop. */
  connect(): () => void {
    const listeners = new AbortController();
    const { signal } = listeners;
    const canvas = this._canvas;

    canvas.addEventListener("pointerdown", this._onDown, { signal });
    canvas.addEventListener("pointermove", this._onMove, { signal });
    canvas.addEventListener("pointerup", this._onUp, { signal });
    canvas.addEventListener("pointercancel", this._onCancel, { signal });
    canvas.addEventListener("pointerleave", this._onLeave, { signal });
    canvas.addEventListener("wheel", this._onWheel, { signal, passive: true });

    return () => {
      listeners.abort();
      this._onLeave();
      if (this._held?.control) letGo();
      if (this._held?.control?.kind === "handle") dropHandle();
    };
  }

  /** The control and the point of a screen at a place of the window. */
  protected _find({ x, y }: Point, isFinger: boolean) {
    const { clientWidth: width, clientHeight: height } = this._canvas;
    const pickables = this._pickables({ width, height });
    const under = pickUnder(pickables, x, y);
    const point = under ? null : this._screenPoint({ x, y });
    const size = isFinger ? FINGER_PIXELS : MOUSE_PIXELS;
    const id = under ?? (point ? null : pickNear(pickables, x, y, size));

    return { control: id === null ? null : controlNamed(id), point };
  }

  protected _screenPoint({ x, y }: Point): ScreenPoint | null {
    const { clientWidth: width, clientHeight: height } = this._canvas;

    return screenPointAt(this._screens, this._camera, x / width, y / height);
  }

  protected _pickables(size: {
    width: number;
    height: number;
  }): Pickable<ControlId>[] {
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

  protected _pointFrom({ clientX, clientY }: MouseEvent): Point {
    const { left, top } = this._canvas.getBoundingClientRect();

    return { x: clientX - left, y: clientY - top };
  }

  protected _hoverScreens(point: ScreenPoint | null): boolean {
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

  protected _light(control: Control | null): void {
    const { active: before, pointedOut } = useCockpit.getState();
    const active = control?.id ?? pointedOut;

    if (before !== active) {
      useCockpit.setState({ active });
    }
  }

  protected readonly _onDown = (event: PointerEvent): void => {
    const place = this._pointFrom(event);
    const isFinger = event.pointerType === "touch";
    const { control, point } = this._find(place, isFinger);

    this._canvas.setPointerCapture(event.pointerId);
    this._fingers.set(event.pointerId, place);
    this._light(control);

    if (this._fingers.size > 1) {
      this._held = null;
      this._pinch = this._fingerSpread();

      return;
    }

    this._held = {
      start: place,
      last: place,
      control,
      from: control ? shareOf(control) : 0,
      isDragging: false,
      isFinger,
      at: point,
      pan: point?.screen.console.regionAt(point.across, point.down)?.pan,
    };
    if (control?.kind === "handle") takeHandle();
  };

  protected readonly _onMove = (event: PointerEvent): void => {
    const place = this._pointFrom(event);

    if (this._fingers.has(event.pointerId)) {
      this._fingers.set(event.pointerId, place);
    }
    if (this._fingers.size > 1) {
      this._pinchTo(this._fingerSpread());

      return;
    }
    if (this._held) {
      this._drag(this._held, place);

      return;
    }

    const { control, point } = this._find(place, false);
    const isOverTile = this._hoverScreens(point);

    this._light(control);
    this._canvas.style.cursor = this._cursorFor(control, isOverTile);
  };

  protected _cursorFor(control: Control | null, isOverTile: boolean): string {
    if (control) return DRAGGED_KINDS.has(control.kind) ? "grab" : "pointer";

    return isOverTile ? "pointer" : "";
  }

  protected _drag(held: Held, place: Point): void {
    const across = place.x - held.start.x;
    const down = place.y - held.start.y;

    if (!held.isDragging) {
      const least = held.isFinger ? TOUCH_DRAG_PIXELS : DRAG_PIXELS;

      if (Math.hypot(across, down) < least) return;

      held.isDragging = true;
      this._canvas.style.cursor = "grabbing";
    }

    const { control } = held;

    if (control?.kind === "stick") {
      hold({ roll: across / STICK_PIXELS, pitch: down / STICK_PIXELS });
    } else if (control?.kind === "throttle") {
      turnTo(control, held.from - down / THROTTLE_PIXELS);
    } else if (control?.kind === "handle") {
      pullHandle(-down);
    } else if (control?.kind === "knob") {
      turnTo(control, held.from + (across - down) / KNOB_PIXELS);
    } else if (held.pan) {
      const point = this._screenPoint(place);

      if (!point || !held.at) return;

      held.pan(
        (point.across - held.at.across) * CONSOLE_WIDTH,
        (point.down - held.at.down) * point.screen.console.height,
      );
      held.at = point;
    } else {
      // The head goes the other way, as what is dragged follows the hand
      const { zoom, turnBy } = useLook.getState();
      const turn = RADIANS_PER_PIXEL / zoom;

      turnBy((place.x - held.last.x) * turn, (place.y - held.last.y) * turn);
    }
    held.last = place;
  }

  protected readonly _onUp = (event: PointerEvent): void => {
    const held = this._held;

    this._fingers.delete(event.pointerId);
    this._held = null;
    this._canvas.style.cursor = "";
    if (!held) return;
    if (held.control?.kind === "stick") letGo();
    if (held.control?.kind === "handle") dropHandle();
    if (!held.isDragging) this._press(held);
    if (held.isFinger) this._light(null);
  };

  protected _press({ start, control, isFinger }: Held): void {
    if (control) {
      if (!["stick", "throttle", "handle"].includes(control.kind)) {
        press(control.id);
      }

      return;
    }

    const { point } = this._find(start, isFinger);
    const { zoom, turnTo: turnHead } = useLook.getState();
    const { clientWidth, clientHeight } = this._canvas;
    const isSmall = Math.min(clientWidth, clientHeight) < SMALL_PIXELS;

    if (point && isFinger && isSmall && zoom === 1) {
      this._leanInTo(start);
    } else if (point) {
      const { across, down, screen } = point;
      const { height } = screen.console;

      playCue("tile", PANEL_AT);
      screen.console
        .regionAt(across, down)
        ?.activate({ x: across * CONSOLE_WIDTH, y: down * height });
    } else if (zoom > 1) {
      turnHead({ yawRadians: 0, pitchRadians: 0, zoom: 1 });
    }
  }

  /** On a phone the screens' tiles are small: a first press brings them near. */
  protected _leanInTo({ x, y }: Point): void {
    const { clientWidth: width, clientHeight: height } = this._canvas;
    const tangent = Math.tan((this._camera.fov * Math.PI) / 360);
    const { yawRadians, pitchRadians, turnTo: turnHead } = useLook.getState();

    turnHead({
      yawRadians:
        yawRadians -
        Math.atan(((x / width) * 2 - 1) * tangent * this._camera.aspect),
      pitchRadians: pitchRadians + Math.atan((1 - (y / height) * 2) * tangent),
      zoom: LEANT_IN,
    });
  }

  protected readonly _onCancel = (event: PointerEvent): void => {
    this._fingers.delete(event.pointerId);
    if (this._held?.control?.kind === "stick") letGo();
    if (this._held?.control?.kind === "handle") dropHandle();
    this._held = null;
  };

  protected readonly _onLeave = (): void => {
    this._hoverScreens(null);
    this._light(null);
    this._canvas.style.cursor = "";
  };

  protected readonly _onWheel = (event: WheelEvent): void => {
    const { zoom, turnTo: turnHead } = useLook.getState();

    turnHead({ zoom: zoom * Math.exp(-event.deltaY * ZOOM_PER_WHEEL) });
  };

  protected _fingerSpread(): number {
    const [first, second] = [...this._fingers.values()];

    return first && second
      ? Math.hypot(first.x - second.x, first.y - second.y)
      : 0;
  }

  protected _pinchTo(spread: number): void {
    const { zoom, turnTo: turnHead } = useLook.getState();

    if (this._pinch > 0) turnHead({ zoom: (zoom * spread) / this._pinch });
    this._pinch = spread;
  }
}
