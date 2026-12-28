import { Group, type Raycaster, Vector3 } from "three";
import { turnRound } from "@/access/useJetTurns";
import { useLabels } from "@/jet/hardpoints/useLabels";
import { currentRoute, navigate, parentPath, type Route } from "@/router";
import { type Item, meetObject, type Met, type Panel } from "./panel";
import { Plate } from "./Plate";
import { moveSeat } from "./seatPlace";
import type { Stance } from "./stances";

const HEIGHT_METERS = 0.045;
const UP = new Vector3(0, 1, 0);

/** Where a plate hangs, from the eyes and the way ahead. */
type Hung = { leftRadians: number; downMeters: number; aheadMeters: number };

const LOW = { downMeters: 0.42, aheadMeters: 1 } as const;
const BACK: Hung = { ...LOW, leftRadians: 0.5 };
const CENTER: Hung = { ...LOW, leftRadians: 0 };
const ROUND: Hung = { ...LOW, leftRadians: -0.5 };
/** In the seat that is where the switches are: they hang over the sills there. */
const SILL = { downMeters: -0.02, aheadMeters: 0.8 } as const;
const BACK_FROM_SEAT: Hung = { ...SILL, leftRadians: 1.25 };
const CENTER_FROM_SEAT: Hung = { ...SILL, leftRadians: -1.25 };
/** The seat's own are over that one, each so much higher. */
const ROW_METERS = 0.065;

type Way = Item & { plate: Plate; words: string };

type WayPlatesOptions = {
  /** Gives the page back, which is what is behind the desk */
  leave: () => void;
  /** Puts the visitor where the station has them, looking ahead */
  center: () => void;
};

const ahead = new Vector3();

const backWords = ({ station, slug }: Route): string => {
  if (station === "desk") return "Leave VR";
  if (station === "cockpit") return "Climb out";

  return slug === null ? "Back to the desk" : "Back to the list";
};

const hang = (
  plate: Plate,
  { eye, yawRadians }: Stance,
  { leftRadians, downMeters, aheadMeters }: Hung,
): void => {
  ahead.set(0, 0, -aheadMeters).applyAxisAngle(UP, yawRadians + leftRadians);
  plate.position.copy(eye).add(ahead);
  plate.position.y -= downMeters;
  plate.lookAt(eye);
};

const createWay = (words: string, press: () => void): Way => ({
  plate: new Plate(HEIGHT_METERS),
  words,
  name: null,
  press,
});

/**
 * The ways out of a place, which the page has as keys over its picture: back
 * where one came from, to its middle again, and round the jet. In the seat they
 * also move it.
 */
export class WayPlates extends Group implements Panel {
  protected readonly _back: Way;
  protected readonly _center: Way;
  protected readonly _round: Way;
  /** From the lowest up */
  protected readonly _seat: readonly Way[];
  protected readonly _ways: readonly Way[];

  constructor({ leave, center }: WayPlatesOptions) {
    super();
    this._back = createWay("", () => goBack(leave));
    this._center = createWay("Recentre", center);
    this._round = createWay("Round the jet", () => turnRound(1));
    this._seat = [
      createWay("Seat lower", () => moveSeat("lower")),
      createWay("Seat higher", () => moveSeat("higher")),
      createWay("Farther", () => moveSeat("farther")),
      createWay("Closer", () => moveSeat("closer")),
    ];
    this._ways = [this._back, this._center, this._round, ...this._seat];
    this.add(...this._ways.map(({ plate }) => plate));
  }

  /** Hangs them round whoever has come somewhere. */
  hangBy(stance: Stance): void {
    const route = currentRoute();
    const isSeated = route.station === "cockpit";

    this._back.words = backWords(route);
    this._back.plate.visible = true;
    this._center.plate.visible = true;
    this._round.plate.visible = route.station === "jet";
    hang(this._back.plate, stance, isSeated ? BACK_FROM_SEAT : BACK);
    hang(this._center.plate, stance, isSeated ? CENTER_FROM_SEAT : CENTER);
    hang(this._round.plate, stance, ROUND);
    for (const [index, { plate }] of this._seat.entries()) {
      plate.visible = isSeated;
      hang(plate, stance, {
        ...CENTER_FROM_SEAT,
        downMeters: SILL.downMeters - (index + 1) * ROW_METERS,
      });
    }
    this.light([]);
  }

  meet(raycaster: Raycaster): Met | null {
    for (const way of this._ways) {
      const hit = way.plate.visible ? meetObject(raycaster, way.plate) : null;

      if (hit) return { item: way, distance: hit.distance };
    }

    return null;
  }

  light(items: readonly (Item | null)[]): void {
    for (const way of this._ways) way.plate.say(way.words, items.includes(way));
  }

  override dispose(): void {
    for (const { plate } of this._ways) plate.dispose();
  }
}

/**
 * One level up, and from the first one back to the page. A choice that is open
 * is shut before anything else.
 */
export const goBack = (leave: () => void): void => {
  const route = currentRoute();
  const { choosing, choose } = useLabels.getState();

  if (choosing !== null && route.station === "jet") choose(null);
  else if (route.station === "desk") leave();
  else navigate(parentPath(route));
};
