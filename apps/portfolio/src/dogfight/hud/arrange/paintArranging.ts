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
import { boxOf, restingBoxOf } from "../placeItem";
import type { Box, Scope } from "../Scope";
import { type Arranger, CIRCLE_RADIANS } from "./Arranger";
import { SUBJECT_NAMES } from "./arrangeKeys";
import { paintCorners, paintOutline } from "./paintCard";
import type { Guides } from "./snap";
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
  approach: { isOnGround: false },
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
      oil: [...NO_DAMAGE.oil],
    },
    fuelKilograms: 800,
    overspeeds: [],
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

/** Over it, or under it where there is no room. */
const nameY = (
  { scale }: Scope,
  { top, bottom }: Pick<Box, "top" | "bottom">,
): number => (top > 28 * scale ? top - 15 * scale : bottom + 15 * scale);

type Marks = { isPointed: boolean; isChosen: boolean };

/** The outline of what is pointed at, and the corners and the name of what is chosen. */
const paintMarks = (
  scope: Scope,
  item: Item,
  { isPointed, isChosen }: Marks,
): void => {
  const isHung = scope.isHung(item);
  const box = isHung ? restingBoxOf(item, scope) : boxOf(item, scope);
  const isHidden = scope.arrangement.items[item]?.isHidden === true;

  if (isPointed) paintOutline(scope, box);
  // What hangs in the cockpit has its frame and its name there
  if (isHung) return;
  if (isChosen) paintCorners(scope, box);
  // One that is hidden has only its name to be found by
  if (!isChosen && !isHidden) return;

  scope.text(
    `${SUBJECT_NAMES[item]}${isHidden ? " (hidden)" : ""}`,
    {
      x: (box.left + box.right) / 2,
      y: isChosen ? nameY(scope, box) : (box.top + box.bottom) / 2,
    },
    { size: 12, ink: isChosen ? "bright" : "dim", align: "center" },
  );
};

/** What something that is dragged is in line with, right over the picture. */
const paintGuides = (scope: Scope, { x, y }: Guides): void => {
  const { width, height } = scope;

  scope.strokes(
    [
      ...(x === null ? [] : [[x, 0, x, height] as const]),
      ...(y === null ? [] : [[0, y, width, y] as const]),
    ],
    "friend",
    1,
  );
};

const paintCircle = (
  scope: Scope,
  isChosen: boolean,
  isPointed: boolean,
): void => {
  const { middleX, middleY, scale } = scope;
  const y = middleY + aimPixels(scope);
  const arm = 7 * scale;

  scope.ring(
    { x: middleX, y },
    scope.pixelsOff(CIRCLE_RADIANS) / scale,
    isChosen || isPointed ? "bright" : "dim",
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
    SUBJECT_NAMES.circle,
    { x: middleX, y: y - scope.pixelsOff(CIRCLE_RADIANS) - 12 * scale },
    { size: 12, ink: "bright", align: "center" },
  );
};

/** The display with something in each place, for the pilot to lay it out. */
export const paintArranging = (
  scope: Scope,
  { guides, pointed }: Pick<Arranger, "guides" | "pointed">,
): void => {
  const { subject } = useArranging.getState();

  paintCircle(scope, subject === "circle", pointed.includes("circle"));
  paintAll(scope);
  for (const item of ITEMS) {
    const paint = (): void =>
      paintMarks(scope, item, {
        isPointed: pointed.includes(item),
        isChosen: item === subject,
      });

    // They go where it is itself
    if (scope.isHung(item)) scope.placed(item, paint, true);
    else paint();
  }
  paintGuides(scope, guides);
};
