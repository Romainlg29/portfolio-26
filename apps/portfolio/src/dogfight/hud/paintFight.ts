import { Vector3 } from "three";
import type { Combat, FlyingMissile } from "../combat/Combat";
import { isFireHeld } from "../combat/isFireHeld";
import { isLost, type Part, PARTS, wholenessOf } from "../combat/parts";
import type { View } from "../net/messages";
import { columnOffset } from "./paintFlight";
import type { Ink, Scope, Spot } from "./Scope";

const NAUTICAL_MILES = 1 / 1852;
const FEET = 3.280_84;
const GRAVITY = 9.80665;
/** As the server's gun and its missiles: `crates/combat/src`. */
const MUZZLE_METERS_PER_SECOND = 1050;
const GUN_METERS = 1300;
const LEAST_LAUNCH_METERS = {
  aam_long_range: 1200,
  aam_short_range: 300,
} as const;
const WEAPONS = { aam_long_range: "RADAR", aam_short_range: "HEAT" } as const;

/** What is said of a part that is gone, for as long as it is. */
const LOSSES: Readonly<Record<Part, string>> = {
  leftWing: "L WING OFF",
  rightWing: "R WING OFF",
  leftEngine: "L ENG OUT",
  rightEngine: "R ENG OUT",
  nose: "RADAR OUT",
};

/** And of one that is hit, but still there. */
const DAMAGES: Readonly<Record<Part, string>> = {
  leftWing: "L WING HIT",
  rightWing: "R WING HIT",
  leftEngine: "L ENG HIT",
  rightEngine: "R ENG HIT",
  nose: "NOSE HIT",
};

/** As `crates/combat/src/fight.rs` has it. */
const FULL_HEALTH = 100;
const CRITICAL_HEALTH = 40;

const MOST_SECONDS_OUTSIDE = 10;
const BLINKS_A_SECOND = 3;

const spot: Spot = { x: 0, y: 0, isAhead: false };
const lead = new Vector3();
const closing = new Vector3();
const toMissile = new Vector3();

/** Whether what blinks is on now. */
const isLit = (): boolean =>
  Math.floor((performance.now() / 1000) * BLINKS_A_SECOND * 2) % 2 === 0;

/** Points the way to what is out of the picture, from round the middle. */
const paintArrow = (scope: Scope, ink: Ink): void => {
  const { middleX, middleY, scale } = scope;
  const angle = Math.atan2(spot.y - middleY, spot.x - middleX);
  const radius = Math.min(scope.width, scope.height) * 0.3;
  const at = (reach: number, turn: number): [number, number] => [
    middleX + Math.cos(angle + turn) * (radius + reach * scale),
    middleY + Math.sin(angle + turn) * (radius + reach * scale),
  ];

  scope.line([...at(0, -0.05), ...at(16, 0), ...at(0, 0.05)], ink, 2.5);
};

/** Where to put the nose for the rounds to be there when the jet is. */
const paintLead = (scope: Scope, { own, foe, toFoe }: Combat): void => {
  const meters = toFoe.length();

  if (meters > GUN_METERS) return;

  const seconds = meters / MUZZLE_METERS_PER_SECOND;

  lead
    .subVectors(foe.velocity, own.velocity)
    .multiplyScalar(seconds)
    .add(toFoe);
  lead.y += (GRAVITY * seconds * seconds) / 2;
  scope.spotOf(lead, spot);
  if (!spot.isAhead) return;

  scope.ring(spot, 16, "green", 1 - meters / GUN_METERS);
  scope.ring(spot, 1.5);
};

const paintBox = (scope: Scope, view: View, meters: number) => {
  const { lock, weapon } = view.you;
  const { x, y } = spot;
  const size = 17 * scope.scale;
  const corner = size * 0.45;

  for (const [across, down] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    scope.line([
      x + across * (size - corner),
      y + down * size,
      x + across * size,
      y + down * size,
      x + across * size,
      y + down * (size - corner),
    ]);
  }
  if (lock > 0) scope.ring({ x, y }, 27, "green", lock);
  if (lock >= 1 && !isFireHeld(view) && isLit()) {
    scope.text(
      "SHOOT",
      { x, y: y - 40 * scope.scale },
      { size: 15, align: "center" },
    );
  } else if (meters < LEAST_LAUNCH_METERS[weapon]) {
    scope.text(
      "TOO CLOSE",
      { x, y: y - 40 * scope.scale },
      { size: 11, ink: "dim", align: "center" },
    );
  }
};

/** What aboard sees it: each missile needs its own sensor for a lock. */
const sensorsOf = ({ seenBy }: NonNullable<View["foe"]>): string => {
  if (seenBy.radar) return seenBy.infrared ? "RDR IR" : "RDR";

  return seenBy.infrared ? "IR" : "EYES";
};

/** The other jet: a box on it, how far it is, and how fast that shrinks. */
const paintFoe = (scope: Scope, combat: Combat, view: View): void => {
  const { own, foe, toFoe } = combat;

  if (!view.foe) return;

  const meters = toFoe.length();

  scope.spotOf(toFoe, spot);
  if (!scope.isOnPicture(spot, 24)) {
    paintArrow(scope, "green");

    return;
  }

  const { x, y } = spot;
  const speed =
    -closing.subVectors(foe.velocity, own.velocity).dot(toFoe) / (meters || 1);
  const { scale } = scope;

  paintBox(scope, view, meters);
  scope.text(
    `${(meters * NAUTICAL_MILES).toFixed(1)} NM`,
    { x: x + 26 * scale, y: y + 14 * scale },
    { size: 12 },
  );
  scope.text(
    `${speed >= 0 ? "+" : "−"}${Math.abs(Math.round(speed * 1.94384))}`,
    { x: x + 26 * scale, y: y + 29 * scale },
    { size: 11, ink: "dim" },
  );
  scope.text(
    sensorsOf(view.foe),
    { x: x + 26 * scale, y: y - 1 * scale },
    { size: 11, ink: "dim" },
  );
  paintLead(scope, combat);
};

const paintMissile = (
  scope: Scope,
  { own }: Combat,
  { follower, isYours, isGuided }: FlyingMissile,
): void => {
  scope.spotOf(toMissile.subVectors(follower.position, own.position), spot);

  if (isYours) {
    if (spot.isAhead && isGuided === true) scope.ring(spot, 5, "dim");

    return;
  }
  if (!scope.isOnPicture(spot, 24)) {
    paintArrow(scope, "threat");

    return;
  }

  const { x, y } = spot;
  const size = 13 * scope.scale;

  scope.line(
    [x, y - size, x + size, y + size, x - size, y + size, x, y - size],
    "threat",
    2,
  );
};

/** What a part that is holed or gone is called, and nothing for a whole one. */
const partRows = (
  airframe: View["you"]["airframe"],
  part: Part,
): readonly (readonly [string, boolean])[] => {
  if (isLost(airframe, part)) return [[LOSSES[part], true]];

  return wholenessOf(airframe, part) < 1 ? [[DAMAGES[part], false]] : [];
};

const paintStores = (
  scope: Scope,
  { isPlayground, downed }: Combat,
  { you }: View,
): void => {
  const { middleX, scale } = scope;
  const x = middleX + columnOffset(scope) + 37 * scale;
  const count = Object.values(you.stores).filter(
    (store) => store === you.weapon,
  ).length;
  const rows: (readonly [string, boolean])[] = [
    [`${WEAPONS[you.weapon]} ${count}`, count === 0],
    [`GUN ${you.rounds}`, you.rounds === 0],
    [`FLR ${you.decoys}`, you.decoys === 0],
    [`CHF ${you.chaff}`, you.chaff === 0],
    ...(you.isBayOpen ? [["BAY OPEN", false] as const] : []),
    ...PARTS.flatMap((part) => partRows(you.airframe, part)),
    // Also a hit on no part: said without a number, and in red once it is grave
    ...(you.health < FULL_HEALTH
      ? [["AIRFRAME HIT", you.health < CRITICAL_HEALTH] as const]
      : []),
  ];

  if (isPlayground && downed > 0) rows.push([`DOWN ${downed}`, false]);

  for (const [index, [value, isBad]] of rows.entries()) {
    scope.text(
      value,
      { x, y: scope.rowY(index + 1) },
      { ink: isBad ? "threat" : "green", align: "right" },
    );
  }
};

/** What would kill the pilot first. Only that one is said. */
const warningOf = (combat: Combat, view: View): string | null => {
  const { own, missiles } = combat;
  const { isTracked, secondsOutside } = view.you;
  const secondsToSea =
    own.velocity.y < 0 ? own.position.y / -own.velocity.y : Infinity;

  for (const { isYours } of missiles.values()) {
    if (!isYours) return "MISSILE";
  }
  if (secondsToSea < 6 || own.position.y * FEET < 300) return "PULL UP";
  if (secondsOutside > 0) {
    const left = Math.max(MOST_SECONDS_OUTSIDE - secondsOutside, 0);

    return `TURN BACK ${Math.ceil(left)}`;
  }

  return isTracked ? "TRACKED" : null;
};

const paintWarning = (scope: Scope, combat: Combat, view: View): void => {
  const warning = warningOf(combat, view);

  if (warning === null) return;

  const isUrgent = warning !== "TRACKED";

  if (isUrgent && !isLit()) return;

  scope.text(
    warning,
    { x: scope.middleX, y: scope.middleY + 120 * scope.scale },
    { size: isUrgent ? 24 : 15, ink: "threat", align: "center" },
  );
};

const paintClock = (scope: Scope, { phase, seconds }: View): void => {
  const { middleX, middleY, scale } = scope;
  const whole = Math.max(Math.ceil(seconds), 0);

  if (phase === "countdown") {
    scope.text(
      String(whole),
      { x: middleX, y: middleY - 130 * scale },
      { size: 46, align: "center" },
    );
  } else if (phase === "live") {
    const rest = String(whole % 60).padStart(2, "0");

    scope.text(
      `${Math.floor(whole / 60)}:${rest}`,
      { x: middleX, y: 24 * scale },
      { size: 13, ink: "dim", align: "center" },
    );
  }
};

/** What a fight adds: who is there, what is locked, and what is coming. */
export const paintFight = (scope: Scope, combat: Combat, view: View): void => {
  paintFoe(scope, combat, view);
  for (const missile of combat.missiles.values()) {
    paintMissile(scope, combat, missile);
  }
  paintStores(scope, combat, view);
  // The playground has no clock, but it counts down to its start like a fight
  if (!combat.isPlayground || view.phase === "countdown") {
    paintClock(scope, view);
  }
  if (view.phase === "live") paintWarning(scope, combat, view);
};
