import { Group, type Intersection, type Raycaster, Vector3 } from "three";
import { turnRound } from "@/access/useJetTurns";
import { currentRoute, navigate, parentPath, type Route } from "@/router";
import { Plate } from "./Plate";
import type { Stance } from "./stances";

const HEIGHT_METERS = 0.045;
const UP = new Vector3(0, 1, 0);

/** Where a plate hangs, from the eyes and the way ahead. */
type Hung = { leftRadians: number; downMeters: number; aheadMeters: number };

const BACK: Hung = { leftRadians: 0.5, downMeters: 0.42, aheadMeters: 1 };
/** In the seat that is where the switches are: it hangs over the sill there. */
const BACK_FROM_SEAT: Hung = {
  leftRadians: 1.25,
  downMeters: -0.02,
  aheadMeters: 0.8,
};
const ROUND: Hung = { ...BACK, leftRadians: -BACK.leftRadians };

type Way = { plate: Plate; words: string; go: () => void };

const met: Intersection[] = [];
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

/**
 * The ways out of a place, which the page has as keys over its picture: back
 * where one came from, and round the jet.
 */
export class WayPlates extends Group {
  protected readonly _back: Way;
  protected readonly _round: Way;
  protected readonly _ways: readonly Way[];
  protected _lit: Way | null = null;

  /** @param leave Gives the page back, which is what is behind the desk */
  constructor(leave: () => void) {
    super();
    this._back = {
      plate: new Plate(HEIGHT_METERS),
      words: "",
      go: () => goBack(leave),
    };
    this._round = {
      plate: new Plate(HEIGHT_METERS),
      words: "Round the jet",
      go: () => turnRound(1),
    };
    this._ways = [this._back, this._round];
    this.add(this._back.plate, this._round.plate);
  }

  /** Hangs them round whoever has come somewhere. */
  hangBy(stance: Stance): void {
    const route = currentRoute();

    this._back.words = backWords(route);
    this._round.plate.visible = route.station === "jet";
    this._back.plate.visible = true;
    hang(
      this._back.plate,
      stance,
      route.station === "cockpit" ? BACK_FROM_SEAT : BACK,
    );
    hang(this._round.plate, stance, ROUND);
    this._paint();
  }

  /** @returns How far off the one is that a hand is on, or null */
  reach(raycaster: Raycaster): number | null {
    let lit: Way | null = null;
    let distance: number | null = null;

    for (const way of this._ways) {
      if (!way.plate.visible) continue;

      met.length = 0;
      raycaster.intersectObject(way.plate, false, met);
      if (met[0]) {
        lit = way;
        ({ distance } = met[0]);
      }
    }
    if (lit !== this._lit) {
      this._lit = lit;
      this._paint();
    }

    return distance;
  }

  /** Takes the way that a hand is on. */
  press(): void {
    this._lit?.go();
  }

  override dispose(): void {
    for (const { plate } of this._ways) plate.dispose();
  }

  protected _paint(): void {
    for (const way of this._ways) way.plate.say(way.words, way === this._lit);
  }
}

/** One level up, and from the first one back to the page. */
export const goBack = (leave: () => void): void => {
  const route = currentRoute();

  if (route.station === "desk") leave();
  else navigate(parentPath(route));
};
