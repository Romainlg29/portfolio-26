import { MathUtils, type Object3D, type PerspectiveCamera } from "three";
import { CONSOLE_WIDTH, type Region } from "@/consoles/regions";
import { playCue } from "@/sound/cues";
import { PANEL_AT } from "@/sound/places";
import { isCovered } from "./actions";
import {
  type Control,
  type ControlId,
  controlNamed,
  controls,
} from "./controls";
import { touchBoxOf } from "./joinControls";
import { boxOnScreen, type Pickable, pickNear, pickUnder } from "./pickControl";
import { type CockpitScreen, type ScreenPoint, screenPointAt } from "./screens";
import { useCockpit } from "./useCockpit";

/** The least a target is across, for a mouse and for a finger. */
const MOUSE_PIXELS = 20;
const FINGER_PIXELS = 44;

/** A place of the picture, in pixels from its corner. */
export type Point = { x: number; y: number };

/** What there is at a place: a control, or a point of a screen, or neither. */
export type Aimed = { control: Control | null; point: ScreenPoint | null };

/**
 * Finds what is at a place of the picture, in the hangar and in the air. It
 * works out boxes, and never the meshes but for the two screens'.
 */
export class CockpitAim {
  protected readonly _canvas: HTMLCanvasElement;
  protected readonly _camera: PerspectiveCamera;
  protected readonly _nodes: ReadonlyMap<ControlId, Object3D>;
  protected readonly _screens: readonly CockpitScreen[];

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
