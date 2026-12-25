import {
  ABOARD,
  dispense,
  type MeasureName,
  restock,
  useMeasures,
} from "../sensors";
import type { ControlId } from "./controlRow";
import { isWorking, refuseHeld } from "./heldSwitches";
import { isOn, say, showPage } from "./useCockpit";

const NAMES: Readonly<Record<MeasureName, string>> = {
  chaff: "Chaff",
  flares: "Flares",
};

/** Off again, what the exercise has thrown out is seen to be aboard still. */
const arm = (name: MeasureName) => (): void => {
  if (refuseHeld(name)) showPage("defence");
  else if (isOn(name)) {
    showPage("defence");
    say(`${NAMES[name]} automatic: out by themselves at a missile`);
  } else {
    restock(name);
    say(`${NAMES[name]} off: all ${ABOARD[name]} still aboard`);
  }
};

const transmit = (): void => {
  if (isOn("jammer")) showPage("defence");
  if (refuseHeld("jammer")) return;

  say(isOn("jammer") ? "Jammer transmitting: exercise" : "Jammer on standby");
};

const armLaser = (): void => {
  if (isOn("laser")) showPage("infrared");
  if (refuseHeld("laser")) return;

  say(
    isOn("laser")
      ? "Laser armed: ranges what the infrared looks at"
      : "Laser safe",
  );
};

/** Throws a salvo out by hand, if its switch lets it. */
export const throwOut = (name: MeasureName): void => {
  if (refuseHeld(name)) return;

  const count = dispense(name);
  const left = useMeasures.getState()[name];

  say(
    count === 0
      ? `${NAMES[name]}: none left in the exercise`
      : `${NAMES[name]}: ${count} out, ${left} left, exercise`,
  );
};

/** What is on automatic goes out by itself as a missile is seen. */
export const answerMissile = (): void => {
  const thrown = (["chaff", "flares"] as const).filter(
    (name) => isWorking(name) && dispense(name) > 0,
  );

  if (thrown.length > 0) {
    say(`Missile: ${thrown.join(" and ")} out, exercise`);
  }
};

export const defenceActions: readonly (readonly [ControlId, () => void])[] = [
  ["chaff", arm("chaff")],
  ["flares", arm("flares")],
  ["jammer", transmit],
  ["laser", armLaser],
];
