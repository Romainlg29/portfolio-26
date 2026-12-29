import { Quaternion, Vector3 } from "three";
import { type Item, ITEMS } from "@/deck/arrangement";
import { NO_DAMAGE } from "../../combat/parts";
import type { WarnedJet } from "../cautions";
import { breakWords, lettersAcross } from "../breakWords";
import { paintCautions } from "../paintCautions";
import { paintCondition } from "../paintCondition";
import {
  type ArmsPicture,
  paintStores,
  paintTimeLeft,
  paintWarning,
} from "../paintFight";
import { type FlownJet, paintHeading, paintNumbers } from "../paintFlight";
import { tapeY } from "../layout";
import { aimPixels } from "../paintLock";
import { paintZone } from "../paintZone";
import { boxOf } from "../placeItem";
import type { Scope } from "../Scope";
import { CIRCLE_RADIANS } from "./Arranger";
import { SUBJECT_NAMES } from "./arrangeKeys";
import { useArranging } from "./useArranging";

/** Some flight, for each item to have as much to say as it ever has. */
const FLOWN: FlownJet = {
  own: {
    position: new Vector3(0, 4572, 0),
    velocity: new Vector3(20, 25, -230),
    attitude: new Quaternion(),
    loadFactor: 4.2,
    angleOfAttackRadians: 0.12,
    stamina: 0.8,
  } as FlownJet["own"],
  input: { controls: { throttle: 0.85, airbrake: 0, isLimiterOff: false } },
  shown: { own: { wind: new Vector3(6, 0, 4) } },
} as FlownJet;
const LOOK = { acceleration: 3, isAside: false } as const;
const TARGET = new Vector3(0.25, 0, -1);
const WARNED: WarnedJet = {
  you: {
    airframe: [1, 0.5, 1, 1, 1],
    damage: {
      systems: [...NO_DAMAGE.systems],
      fires: [0.6, 0, 0],
      leaks: [0, 0.6, 0],
    },
    fuelKilograms: 800,
  },
};
const ARMS: ArmsPicture = {
  combat: {
    isGunsOnly: false,
    isPlayground: false,
    downed: 0,
    input: { trigger: "gun" },
  },
  view: {
    you: {
      stores: { bay: "aam_long_range_2" },
      weapon: "aam_long_range",
      rounds: 480,
      decoys: 24,
      chaff: 24,
      lockOn: { by: "helmet", sensor: "radar", progress: 1 },
      isBayOpen: false,
    },
  },
  isAside: false,
};
const ZONE = { least: 0.1, target: 0.45, most: 0.8 } as const;
const CLOSING = 180;
const SECONDS_LEFT = 154;
const HINT = "What the instructor says in the school is written here";
const HINT_SIZE = 12;
/** One that is hidden is still there to be found. */
const HIDDEN_SHARE = 0.3;

/** Where a lesson has its words, and as large. */
const paintHint = (scope: Scope): void => {
  const { middleX, scale } = scope;
  const top = tapeY(scope) + 44 * scale;
  const lines = breakWords(HINT, lettersAcross(scope, HINT_SIZE));

  scope.text(
    "HINTS",
    { x: middleX, y: top + 22 * scale },
    { size: 20, ink: "bright", align: "center" },
  );
  for (const [index, line] of lines.entries()) {
    scope.text(
      line,
      { x: middleX, y: top + (43 + index * 16) * scale },
      { size: HINT_SIZE, align: "center" },
    );
  }
};

/** Nothing blinks meanwhile. */
const paintAll = (scope: Scope): void => {
  paintHeading(scope, FLOWN, TARGET);
  paintNumbers(scope, FLOWN, LOOK);
  if (!scope.isCompact) {
    scope.placed("weapons", () => paintZone(scope, ZONE, CLOSING));
  }
  paintStores(scope, ARMS);
  paintTimeLeft(scope, SECONDS_LEFT);
  paintCautions(scope, WARNED, true);
  paintCondition(scope, WARNED, true);
  paintWarning(
    scope,
    { words: "MISSILE", isUrgent: true },
    { isAside: false, isCalm: true },
  );
  scope.placed("hints", () => paintHint(scope));
};

/** The edge of what can be taken, and the name of what is chosen. */
const paintEdge = (scope: Scope, item: Item, isChosen: boolean): void => {
  const { left, right, top, bottom } = boxOf(item, scope);
  const { scale } = scope;
  const isHidden = scope.arrangement.items[item]?.isHidden === true;

  scope.faded(isChosen ? 1 : HIDDEN_SHARE, () =>
    scope.shape(
      [
        [left, top],
        [right, top],
        [right, bottom],
        [left, bottom],
      ],
      isChosen ? "bright" : "dim",
      { dashes: isChosen ? [] : [4, 4] },
    ),
  );
  if (!isChosen && !isHidden) return;

  scope.text(
    `${SUBJECT_NAMES[item].toUpperCase()}${isHidden ? " HIDDEN" : ""}`,
    {
      x: (left + right) / 2,
      // Over it, or in it where there is no room
      y: top > 20 * scale ? top - 9 * scale : bottom + 9 * scale,
    },
    { size: 11, ink: "bright", align: "center" },
  );
};

const paintCircle = (scope: Scope, isChosen: boolean): void => {
  const { middleX, middleY, scale } = scope;
  const y = middleY + aimPixels(scope);
  const arm = 7 * scale;

  scope.ring(
    { x: middleX, y },
    scope.pixelsOff(CIRCLE_RADIANS) / scale,
    isChosen ? "bright" : "dim",
  );
  // Where the pilot looks, for the circle to be put under it
  scope.strokes(
    [
      [middleX - arm, middleY, middleX + arm, middleY],
      [middleX, middleY - arm, middleX, middleY + arm],
    ],
    "dim",
  );
  if (!isChosen) return;

  scope.text(
    SUBJECT_NAMES.circle.toUpperCase(),
    { x: middleX, y: y - scope.pixelsOff(CIRCLE_RADIANS) - 9 * scale },
    { size: 11, ink: "bright", align: "center" },
  );
};

/** The display with something in each place, for the pilot to lay it out. */
export const paintArranging = (scope: Scope): void => {
  const { subject } = useArranging.getState();

  paintCircle(scope, subject === "circle");
  paintAll(scope);
  for (const item of ITEMS) paintEdge(scope, item, item === subject);
};
