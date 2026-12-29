import type { Condition, JetCondition } from "@/jet/cockpit/seat";
import {
  type Airframe,
  type Damage,
  isLost,
  systemOf,
  wholenessOf,
} from "../combat/parts";
import type { View } from "../net/messages";
import { FIRE_SENSED, LEAK_SENSED } from "./cautions";

/** Less whole than this, a part is told apart from a sound one. */
const WEAK = 0.8;
/** Of both rudders, what one of them is. */
const ONE_RUDDER = 0.5;

const LEFT = {
  wing: "leftWing",
  engine: "leftEngine",
  elevon: "leftElevon",
  tank: 0,
  fire: 0,
} as const;
const RIGHT = {
  wing: "rightWing",
  engine: "rightEngine",
  elevon: "rightElevon",
  tank: 1,
  fire: 1,
} as const;
const BODY = 2;

type SideOfJet = typeof LEFT | typeof RIGHT;

const conditionAt = (wholeness: number): Condition =>
  wholeness <= 0 ? "lost" : wholeness < WEAK ? "weak" : "whole";

const isLeaking = (damage: Damage, tank: number): boolean =>
  damage.leaks[tank]! >= LEAK_SENSED;

const isBurning = (damage: Damage, fire: number): boolean =>
  damage.fires[fire]! >= FIRE_SENSED;

const wingOf = (
  airframe: Airframe,
  damage: Damage,
  { wing, elevon, tank }: SideOfJet,
): Condition => {
  if (isLost(airframe, wing)) return "lost";

  const isSound =
    Math.min(wholenessOf(airframe, wing), systemOf(damage, elevon)) >= WEAK &&
    !isLeaking(damage, tank);

  return isSound ? "whole" : "weak";
};

/** A wing that breaks off takes its rudder along, and leaves the other whole. */
const rudderOf = (
  airframe: Airframe,
  damage: Damage,
  { wing }: SideOfJet,
): Condition => {
  if (isLost(airframe, wing)) return "lost";

  const isOnlyOne = isLost(
    airframe,
    wing === "leftWing" ? "rightWing" : "leftWing",
  );
  const left = systemOf(damage, "rudders") / (isOnlyOne ? ONE_RUDDER : 1);

  return conditionAt(left);
};

const engineOf = (
  airframe: Airframe,
  damage: Damage,
  { engine, fire }: SideOfJet,
): Condition =>
  isBurning(damage, fire)
    ? "burning"
    : conditionAt(wholenessOf(airframe, engine));

const bodyOf = (damage: Damage): Condition => {
  if (isBurning(damage, BODY)) return "burning";

  const isSound =
    systemOf(damage, "hydraulics") >= WEAK && !isLeaking(damage, BODY);

  return isSound ? "whole" : "weak";
};

const noseOf = (airframe: Airframe, damage: Damage): Condition => {
  if (isLost(airframe, "nose")) return "lost";

  return Math.min(
    wholenessOf(airframe, "nose"),
    systemOf(damage, "avionics"),
  ) >= WEAK
    ? "whole"
    : "weak";
};

/** How each part of a jet is, as its own sensors have it: for its pictures. */
export const conditionOf = (
  airframe: Airframe,
  damage: Damage,
): JetCondition => ({
  nose: noseOf(airframe, damage),
  body: bodyOf(damage),
  leftWing: wingOf(airframe, damage, LEFT),
  rightWing: wingOf(airframe, damage, RIGHT),
  leftRudder: rudderOf(airframe, damage, LEFT),
  rightRudder: rudderOf(airframe, damage, RIGHT),
  leftEngine: engineOf(airframe, damage, LEFT),
  rightEngine: engineOf(airframe, damage, RIGHT),
});

/** What of a view tells how the visitor's jet is. */
export type HurtJet = { you: Pick<View["you"], "airframe" | "damage"> };

/** The visitor's own, by the last word of the server. */
export const conditionAboard = ({ you }: HurtJet): JetCondition =>
  conditionOf(you.airframe, you.damage);

/** Whether there is a fire that the pilot can put out. */
export const isEngineBurning = ({ damage }: Pick<View["you"], "damage">) =>
  isBurning(damage, LEFT.fire) || isBurning(damage, RIGHT.fire);
