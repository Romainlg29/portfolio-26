import type { Combat } from "../combat/Combat";
import { placeOf } from "../combat/seats";
import { callsignOf } from "../combat/useDogfight";
import type { View } from "../net/messages";
import { tapeY } from "./layout";
import type { Scope } from "./Scope";

/** What a pilot reads who is lost, and watches the others fight on. */
export const paintSpectator = (
  scope: Scope,
  { spectator, side }: Combat,
  { others, foe, seconds }: View,
): void => {
  const { middleX, scale } = scope;
  const { watched } = spectator;
  const flying = others.length + (foe ? 1 : 0);
  const name = watched === null ? null : callsignOf(placeOf(watched, side));
  const whole = Math.max(Math.ceil(seconds), 0);
  const rest = String(whole % 60).padStart(2, "0");
  const top = tapeY(scope);

  scope.text(
    "YOU ARE OUT",
    { x: middleX, y: top },
    { size: 18, ink: "threat", align: "center" },
  );
  scope.text(
    `${flying} STILL FLY   ${Math.floor(whole / 60)}:${rest}`,
    { x: middleX, y: top + 24 * scale },
    { size: 13, align: "center" },
  );
  if (name === null) return;

  scope.text(
    `WATCHING ${name}`,
    { x: middleX, y: top + 44 * scale },
    { size: 13, align: "center" },
  );
  scope.text(
    "MISSILE KEY: NEXT JET",
    { x: middleX, y: top + 62 * scale },
    { size: 11, ink: "dim", align: "center" },
  );
};
