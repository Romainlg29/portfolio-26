import { MathUtils, Vector3 } from "three";
import { countLeft } from "@/jet/hardpoints";
import type { Combat } from "../combat/Combat";
import { isFireHeld } from "../combat/isFireHeld";
import type { View } from "../net/messages";
import { isLit } from "./isLit";
import { type Launch, launchOf, type LaunchZone } from "./launchZone";
import { columnEdge, tapeY } from "./layout";
import { lockWords, paintHelmetCircle, refusalWords } from "./paintLock";
import { paintFriends } from "./paintFriends";
import { paintOthers } from "./paintOthers";
import type { Situation, Target, Warning } from "./readSituation";
import type { Ink, Scope, Spot } from "./Scope";

const NAUTICAL_MILES = 1 / 1852;
const KNOTS = 1.943_84;
const GRAVITY = 9.80665;
/** As the server's gun: `crates/combat/src/gun.rs`. */
const MUZZLE_METERS_PER_SECOND = 1050;
const GUN_METERS = 1300;
/** With the nose farther off, no round goes near the target. */
const GUN_RADIANS = MathUtils.degToRad(25);
/** Before what the trigger lets go, where one trigger is all there is. */
const CHOSEN = "> ";
const WEAPONS = { aam_long_range: "RADAR", aam_short_range: "HEAT" } as const;

const ZONE_PIXELS = 84;
/** Round the middle, in shares of the shorter side. */
const LOCATOR = 0.15;
const THREATS = 0.27;
/** From the middle of a missile's diamond to its points. */
const THREAT_PIXELS = 8;

type Place = Pick<Spot, "x" | "y">;

const spot: Spot = { x: 0, y: 0, isAhead: false };
const pipper: Spot = { x: 0, y: 0, isAhead: false };
const lead = new Vector3();
const nose = new Vector3();

/** What a fight's symbols are drawn from. */
export type FightPicture = {
  combat: Combat;
  view: View;
  situation: Situation;
  /** Whether the pilot looks away from where the nose points */
  isAside: boolean;
  /** Whether the helmet marks the tracks */
  isMarking: boolean;
  /** How far the mark of a new target has closed in on its jet, 0 to 1 */
  markShare: number;
  /** Whether the visitor asked for less movement: then nothing blinks */
  isCalm: boolean;
};

const signed = (value: number): string =>
  `${value >= 0 ? "+" : "−"}${Math.abs(Math.round(value))}`;

/**
 * Points the way to what is out of the picture, from round the middle.
 * @param radius Where the point is, in shares of the shorter side
 */
const paintArrow = (scope: Scope, ink: Ink, radius: number): number => {
  const { middleX, middleY, scale } = scope;
  const angle = Math.atan2(spot.y - middleY, spot.x - middleX);
  const far = Math.min(scope.width, scope.height) * radius;
  const at = (reach: number, side: number): [number, number] => [
    middleX +
      Math.cos(angle) * (far + reach * scale) -
      Math.sin(angle) * side * scale,
    middleY +
      Math.sin(angle) * (far + reach * scale) +
      Math.cos(angle) * side * scale,
  ];

  scope.line([...at(0, -8), ...at(13, 0), ...at(0, 8)], ink, 2.2);

  return angle;
};

/**
 * The line to a target out of the picture, and how far to turn for it.
 * @returns Where there is room for a word over that
 */
const paintLocator = (scope: Scope, { towards }: Target): Place => {
  const { middleX, middleY, scale } = scope;
  const angle = paintArrow(scope, "green", LOCATOR);
  const far = Math.min(scope.width, scope.height) * LOCATOR + 11 * scale;
  const near = 58 * scale;
  const [x, y] = [Math.cos(angle), Math.sin(angle)];
  const degrees = MathUtils.radToDeg(scope.radiansFromSight(towards));

  scope.line([
    middleX + x * near,
    middleY + y * near,
    middleX + x * far,
    middleY + y * far,
  ]);

  // Beside the line and over it: past its point are the columns of numbers
  const half = (near + far) / 2;
  const side = x < 0 ? -1 : 1;

  const place = {
    x: middleX + x * half + y * side * 24 * scale,
    y: middleY + y * half - x * side * 15 * scale,
  };

  scope.text(`${Math.round(degrees)}°`, place, { size: 14, align: "center" });

  return { x: place.x, y: place.y - 18 * scale };
};

/**
 * Where to put the nose for the rounds to be there when the jet is. It shows
 * only when a burst can hit, which takes knowing how far the jet is.
 */
const paintPipper = (scope: Scope, target: Target, view: View): void => {
  const { drift, meters, towards } = target;

  if (drift === null || meters === null || meters >= GUN_METERS) return;
  if (nose.angleTo(towards) >= GUN_RADIANS) return;
  if (view.you.rounds === 0 || isFireHeld(view)) return;

  const seconds = meters / MUZZLE_METERS_PER_SECOND;

  lead.copy(drift).multiplyScalar(seconds).add(towards);
  lead.y += (GRAVITY * seconds * seconds) / 2;
  scope.spotOf(lead, pipper);
  if (!pipper.isAhead) return;

  const { x, y } = pipper;
  const { scale } = scope;
  const radius = 21;

  scope.ring(pipper, radius, "dim");
  // What is left of the gun's reach runs back to the top as it closes
  scope.ring(pipper, radius, "green", {
    share: meters / GUN_METERS,
    thickness: 3,
  });
  scope.ring(pipper, 1.4, "green", { thickness: 2.4 });
  scope.strokes([
    [x - (radius + 5) * scale, y, x - radius * scale, y],
    [x + radius * scale, y, x + (radius + 5) * scale, y],
    [x, y + radius * scale, x, y + (radius + 5) * scale],
  ]);
};

/** How many times larger than the jet's own mark a new one begins. */
const FIRST_WIDE = 9;

/** Corners round a jet that is seen now. */
const paintBrackets = (
  scope: Scope,
  { x, y }: Spot,
  { isLocked, share }: { isLocked: boolean; share: number },
): void => {
  const size = 15 * scope.scale * (1 + FIRST_WIDE * (1 - share) ** 3);
  const corner = 7.5 * scope.scale;

  for (const [across, down] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    scope.line(
      [
        x + across * (size - corner),
        y + down * size,
        x + across * size,
        y + down * size,
        x + across * size,
        y + down * (size - corner),
      ],
      "green",
      isLocked ? 2.4 : 1.5,
    );
  }
};

/** A broken diamond where a jet that no sensor has was last known to fly. */
const paintMemory = (scope: Scope, { x, y }: Spot): void => {
  const size = 14 * scope.scale;

  scope.context.setLineDash([4 * scope.scale, 4 * scope.scale]);
  scope.line(
    [x, y - size, x + size, y, x, y + size, x - size, y, x, y - size],
    "dim",
  );
  scope.context.setLineDash([]);
};

/** What there is to do with a lock, or why there is nothing to. */
const paintCue = (
  scope: Scope,
  view: View,
  { cue, refusal: reckoned }: Launch,
  place: Place,
): void => {
  if (view.you.lock >= 1 && !isFireHeld(view)) {
    // Only what calls for the trigger blinks
    if (cue !== "SHOOT") scope.text(cue, place, { size: 13, align: "center" });
    else if (isLit()) scope.text(cue, place, { size: 16, align: "center" });
    return;
  }

  const refusal = refusalWords(view.you, reckoned);

  if (refusal !== null) {
    scope.text(refusal, place, { size: 11, ink: "dim", align: "center" });
  }
};

/** What the seeker says over the box: how far its lock is, or why it has none. */
const paintSeeker = (scope: Scope, view: View, launch: Launch): void => {
  const { lock, lockOn } = view.you;
  // Held too where nothing can go yet. An older server only says the other
  const held = lockOn?.progress ?? lock;
  const { x, y } = spot;
  const { scale } = scope;

  if (held > 0) {
    const size = 24 * scale;
    // The diamond closes in on the box as the lock comes
    const reach = size * (1.9 - 0.9 * held);

    scope.faded(0.35 + 0.65 * held, () =>
      scope.line(
        [x, y - reach, x + reach, y, x, y + reach, x - reach, y, x, y - reach],
        "green",
        held >= 1 ? 2.2 : 1.4,
      ),
    );
  }
  paintCue(scope, view, launch, { x, y: y - 32 * scale });
};

/** From how near to how far the missile can be launched, and the target there. */
const paintZone = (
  scope: Scope,
  zone: LaunchZone,
  closing: number | null,
): void => {
  const { scale, middleX } = scope;
  const x = middleX + columnEdge(scope) - 96 * scale;
  const under = scope.floorUnder(x - 20, x + 20) - 8 * scale;
  const foot = Math.min(
    scope.rowY(1) - 7 * scale + ZONE_PIXELS * scale,
    scope.isOverThumbs ? scope.boxY - 24 * scale : under,
  );
  const yOf = (share: number): number => foot - share * ZONE_PIXELS * scale;
  const y = yOf(zone.target);
  const wide = 7 * scale;

  scope.strokes([[x, foot, x, yOf(1)]], "dim", 1.2);
  scope.line(
    [
      x + wide,
      yOf(zone.most),
      x,
      yOf(zone.most),
      x,
      yOf(zone.least),
      x + wide,
      yOf(zone.least),
    ],
    "green",
    2.4,
  );
  scope.line(
    [
      x - 9 * scale,
      y - 5 * scale,
      x - 2 * scale,
      y,
      x - 9 * scale,
      y + 5 * scale,
    ],
    "green",
    2,
  );
  if (closing === null) return;

  scope.text(
    signed(closing * KNOTS),
    { x: x - 13 * scale, y: y + 1 },
    { size: 11, align: "right" },
  );
};

/** Under the mark: who has the jet, and how far it is when that is known. */
const paintFigures = (
  scope: Scope,
  { words, meters, closing, ageSeconds }: Target,
  hasZone: boolean,
): void => {
  const { x, y } = spot;
  const { scale } = scope;
  const isLost = ageSeconds >= 1;
  const rows = [
    ...(meters === null ? [] : [`${(meters * NAUTICAL_MILES).toFixed(1)} NM`]),
    // The launch zone has it beside its mark
    ...(closing === null || hasZone ? [] : [signed(closing * KNOTS)]),
    isLost ? `LAST ${Math.round(ageSeconds)}S` : words,
  ].filter(Boolean);

  for (const [index, row] of rows.entries()) {
    scope.text(
      row,
      { x, y: y + (34 + index * 14) * scale },
      {
        size: index === 0 && meters !== null ? 12 : 10,
        ink: index === 0 && !isLost ? "green" : "dim",
        align: "center",
      },
    );
  }
};

/** The other jet: its mark, or the way to it, and what the weapons say. */
const paintTarget = (
  scope: Scope,
  target: Target,
  { view, combat, isAside, isMarking, markShare }: FightPicture,
): void => {
  const { you } = view;
  const { towards, ageSeconds } = target;
  const isArmed = countLeft(you.stores, you.weapon) > 0 && ageSeconds < 1;

  nose.set(0, 0, -1).applyQuaternion(combat.own.attitude);

  const launch = launchOf(
    you.weapon,
    { ...target, reach: combat.launchReach.current },
    nose.angleTo(towards),
  );
  // A phone has it in a word, not on a scale
  const zone = isAside || scope.isCompact || !isArmed ? null : launch.zone;

  if (zone) paintZone(scope, zone, target.closing);
  scope.spotOf(towards, spot);
  if (!scope.isOnPicture(spot, 24)) {
    if (isMarking) {
      const place = paintLocator(scope, target);

      // A missile that turns round goes at what is behind too
      if (isArmed) paintCue(scope, view, launch, place);
    }

    return;
  }

  if (isMarking) {
    const mark = { isLocked: you.lock >= 1, share: markShare };

    if (ageSeconds >= 1) paintMemory(scope, spot);
    else paintBrackets(scope, spot, mark);
    paintFigures(scope, target, zone !== null);
  }
  if (isArmed) paintSeeker(scope, view, launch);
  paintPipper(scope, target, view);
};

/** A missile that comes: a solid diamond where it is, or pointed at. */
const paintThreat = (scope: Scope, towards: Vector3): void => {
  scope.spotOf(towards, spot);
  if (!scope.isOnPicture(spot, 24)) {
    paintArrow(scope, "threat", THREATS);

    return;
  }

  const { x, y } = spot;
  const size = THREAT_PIXELS * scope.scale;

  scope.shape(
    [
      [x, y - size],
      [x + size, y],
      [x, y + size],
      [x - size, y],
    ],
    "threat",
    { fill: 1 },
  );
};

type StoreRow = readonly [words: string, isSpent: boolean];

/** What there is to fire, what the trigger lets go marked. */
const readArms = ({ combat, view, isAside }: FightPicture): StoreRow[] => {
  const { you } = view;
  const { trigger } = combat.input;

  if (combat.isGunsOnly) return [[`GUN ${you.rounds}`, you.rounds === 0]];

  const count = countLeft(you.stores, you.weapon);
  const missile = trigger === "missile" ? CHOSEN : "";
  const gun = trigger === "gun" ? CHOSEN : "";
  const locked = lockWords(you);
  const rows: StoreRow[] = [
    [`${missile}${WEAPONS[you.weapon]} ${count}`, count === 0],
  ];

  if (locked !== null) rows.push([locked, false]);
  if (!isAside) rows.push([`${gun}GUN ${you.rounds}`, you.rounds === 0]);
  // Wanted most while the pilot looks round at what comes
  rows.push(
    [`FLR ${you.decoys}`, you.decoys === 0],
    [`CHF ${you.chaff}`, you.chaff === 0],
  );

  return rows;
};

/** On a phone each count is on its own key, under the thumb. */
const readCompactArms = ({ combat, view }: FightPicture): StoreRow[] => {
  const locked = combat.isGunsOnly ? null : lockWords(view.you);

  return locked === null ? [] : [[locked, false]];
};

const paintStores = (scope: Scope, picture: FightPicture): void => {
  const { combat, view, isAside } = picture;
  const { isPlayground, downed } = combat;
  const x = scope.middleX + columnEdge(scope);
  const rows = scope.isCompact ? readCompactArms(picture) : readArms(picture);

  if (!isAside) {
    if (view.you.isBayOpen) rows.push(["BAY OPEN", false]);
    if (isPlayground && downed > 0) rows.push([`DOWN ${downed}`, false]);
  }

  for (const [index, [value, isSpent]] of rows.entries()) {
    scope.text(
      value,
      { x, y: scope.rowY(index + 1) },
      { size: 13, ink: isSpent ? "threat" : "green", align: "right" },
    );
  }
};

/** What would kill the pilot, under the middle and over the screens. */
export const paintWarning = (
  scope: Scope,
  { words, isUrgent }: Warning,
  { isAside, isCalm }: Pick<FightPicture, "isAside" | "isCalm">,
): void => {
  if (isUrgent && !isCalm && !isLit()) return;

  const { middleX, middleY, scale } = scope;
  // Aside of the nose the jet's own attitude is under the middle
  const low = scope.isOverThumbs
    ? middleY + 118 * scale
    : isAside
      ? middleY + 70 * scale
      : scope.rowY(1) + (ZONE_PIXELS + 17) * scale;
  const floor = scope.floorUnder(middleX - 80, middleX + 80) - 16 * scale;

  scope.text(
    words,
    { x: middleX, y: Math.max(Math.min(low, floor), middleY + 40 * scale) },
    { size: isUrgent ? 24 : 15, ink: "threat", align: "center", isUrgent },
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
      { x: middleX, y: tapeY(scope) - 42 * scale },
      { size: 12, ink: "dim", align: "center" },
    );
  }
};

/** What a fight adds: who is there, what is locked, and what is coming. */
export const paintFight = (scope: Scope, picture: FightPicture): void => {
  const { combat, view, situation, isMarking } = picture;

  if (!combat.isGunsOnly) paintHelmetCircle(scope, view);
  if (isMarking) {
    paintOthers(scope, situation.others);
    paintFriends(scope, combat, view);
  }
  if (situation.target) paintTarget(scope, situation.target, picture);
  if (isMarking) {
    for (const towards of situation.guided) {
      scope.spotOf(towards, spot);
      if (spot.isAhead) scope.ring(spot, 5, "dim");
    }
  }
  // What comes for the pilot is pointed at however the helmet is set
  for (const towards of situation.threats) paintThreat(scope, towards);
  paintStores(scope, picture);
  // The playground has no clock, but it counts down to its start like a fight
  if (!combat.isPlayground || view.phase === "countdown") {
    paintClock(scope, view);
  }
  if (situation.warning) paintWarning(scope, situation.warning, picture);
};
