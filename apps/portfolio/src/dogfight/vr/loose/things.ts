import { type Mesh, Plane, Ray, Vector3 } from "three";
import type { Hung, Item, LoosePage } from "@/deck/arrangement";
import { cockpitInReach } from "@/headset/cockpitInReach";
import { meetObject } from "@/headset/panel";
import type { CockpitScreen } from "@/jet/cockpit/screens";
import { paneAt } from "@/jet/cockpit/pages/panes";
import { LOOSE_PAGES } from "@/deck/arrangement";
import { CONSOLE_WIDTH } from "@/consoles/regions";
import type { Raycaster } from "three";
import type { Scope } from "../../hud/Scope";
import { placeItem } from "../../hud/placeItem";
import { STILL_METERS } from "../VrVisor";
import { middleOf } from "./HungItems";

export type ScreenHit = {
  screen: CockpitScreen;
  /** The page there, or null for the rows round it */
  page: LoosePage | null;
  point: Vector3;
  distance: number;
};

/** What of the wide screen a ray meets. */
export const meetWideScreen = (raycaster: Raycaster): ScreenHit | null => {
  const screen = cockpitInReach()?.markedScreen;
  const hit = screen && meetObject(raycaster, screen.mesh);

  if (!screen || !hit?.uv) return null;

  const page = paneAt(
    hit.uv.x * CONSOLE_WIDTH,
    hit.uv.y * screen.console.height,
  );

  return {
    screen,
    page: LOOSE_PAGES.find((loose) => loose === page) ?? null,
    point: hit.point,
    distance: hit.distance,
  };
};

const display = new Plane(new Vector3(0, 0, 1), STILL_METERS);
const met = new Vector3();

/**
 * Where a ray meets the display while it is laid out, in the units it is drawn in.
 * @param ray In the cockpit
 */
export const pointOnDisplay = (
  ray: Ray,
  { side, meters }: { side: number; meters: number },
): { x: number; y: number } | null => {
  if (!ray.intersectPlane(display, met)) return null;

  return {
    x: (met.x / meters + 0.5) * side,
    y: (0.5 - met.y / meters) * side,
  };
};

/** Where an item of the display would hang, for it to look as it does there. */
export const liftedFrom = (
  item: Item,
  scope: Scope,
  { side, meters }: { side: number; meters: number },
): Hung => {
  const { x, y, size } = placeItem(item, scope);
  const middle = middleOf(item);
  const grown = size * scope.scale;

  return {
    x: ((x + middle.x * grown) / side - 0.5) * meters,
    y: (0.5 - (y + middle.y * grown) / side) * meters,
    z: -STILL_METERS,
    turn: [0, 0, 0, 1],
    isFixed: false,
  };
};

const flat = new Ray();
const middle = new Vector3();
const normal = new Vector3();
const across = new Plane();

/** How far from the middle of something a ray meets it, in the world. */
export const reachOver = ({ ray }: Raycaster, thing: Mesh): number | null => {
  thing.getWorldPosition(middle);
  thing.getWorldDirection(normal);
  across.setFromNormalAndCoplanarPoint(normal, middle);
  flat.copy(ray);

  const hit = flat.intersectPlane(across, met);

  return hit ? hit.distanceTo(middle) : null;
};
