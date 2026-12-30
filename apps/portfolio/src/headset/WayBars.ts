import { Group, type Raycaster, Vector3 } from "three";
import { turnRound } from "@/access/useJetTurns";
import { useLabels } from "@/jet/hardpoints/useLabels";
import { currentRoute, navigate, parentPath, type Route } from "@/router";
import { GlassBar } from "./GlassBar";
import type { GlassGroup, GlassKey } from "./glassKeys";
import { type Item, meetFirst, type Met, type Panel } from "./panel";
import { moveSeat } from "./seatPlace";
import type { Stance } from "./stances";

const BAR_WIDTH = 620;
const UP = new Vector3(0, 1, 0);

/** Where a bar hangs, from the eyes and the way ahead. */
type Hung = { leftRadians: number; downMeters: number; aheadMeters: number };

const LOW: Hung = { leftRadians: 0, downMeters: 0.42, aheadMeters: 1 };
/** In the seat that is where the switches are: they hang over the sills there. */
const SILL = { downMeters: -0.02, aheadMeters: 0.8 } as const;
const LEFT_SILL: Hung = { ...SILL, leftRadians: 1.25 };
const RIGHT_SILL: Hung = { ...SILL, leftRadians: -1.25 };

type WayBarsOptions = {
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
  bar: GlassBar,
  { eye, yawRadians }: Stance,
  { leftRadians, downMeters, aheadMeters }: Hung,
): void => {
  ahead.set(0, 0, -aheadMeters).applyAxisAngle(UP, yawRadians + leftRadians);
  bar.position.copy(eye).add(ahead);
  bar.position.y -= downMeters;
  bar.lookAt(eye);
};

const ROUND: GlassKey = {
  id: "round",
  name: "Round the jet",
  icon: "round",
  press: () => turnRound(1),
};

/** The seat is moved as in the jet, a little at a time. */
const SEAT: readonly GlassGroup[] = [
  [
    {
      id: "lower",
      name: "Seat lower",
      icon: "down",
      press: () => moveSeat("lower"),
    },
    { label: "Seat" },
    {
      id: "higher",
      name: "Seat higher",
      icon: "up",
      press: () => moveSeat("higher"),
    },
  ],
  [
    {
      id: "closer",
      name: "Closer",
      icon: "less",
      press: () => moveSeat("closer"),
    },
    { label: "Distance" },
    {
      id: "farther",
      name: "Farther",
      icon: "greater",
      press: () => moveSeat("farther"),
    },
  ],
];

/**
 * The ways out of a place, which the page has as keys over its picture: back
 * where one came from, to its middle again, and round the jet, all on one bar. In
 * the seat it is on the sill, and the other sill has the keys that move the seat.
 */
export class WayBars extends Group implements Panel {
  protected readonly _options: WayBarsOptions;
  protected readonly _ways = new GlassBar(BAR_WIDTH);
  protected readonly _seat = new GlassBar(BAR_WIDTH);

  constructor(options: WayBarsOptions) {
    super();
    this._options = options;
    this.add(this._ways, this._seat);
  }

  /** Hangs them round whoever has come somewhere. */
  hangBy(stance: Stance): void {
    const route = currentRoute();
    const { leave, center } = this._options;
    const isSeated = route.station === "cockpit";
    const name = backWords(route);
    const ways: GlassKey[] = [
      {
        id: "back",
        name,
        icon: route.station === "desk" ? "close" : "frameBack",
        press: () => goBack(leave),
      },
      { id: "center", name: "Recentre", icon: "center", press: center },
    ];

    if (route.station === "jet") ways.push(ROUND);
    this._ways.say([ways]);
    this._seat.say(isSeated ? SEAT : []);
    hang(this._ways, stance, isSeated ? LEFT_SILL : LOW);
    hang(this._seat, stance, RIGHT_SILL);
  }

  meet(raycaster: Raycaster): Met | null {
    return meetFirst(raycaster, [this._ways, this._seat]);
  }

  light(items: readonly (Item | null)[]): void {
    this._ways.light(items);
    this._seat.light(items);
  }

  override dispose(): void {
    this._ways.dispose();
    this._seat.dispose();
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
