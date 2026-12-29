import { Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import { placeOf, SEATS } from "../combat/seats";
import { callsignOf, useDogfight } from "../combat/useDogfight";
import { useSpectator } from "../combat/useSpectator";
import { type Player, SIDES, type View } from "../net/messages";
import { tapeY } from "./layout";
import type { Ink } from "./inks";
import type { Scope, Spot } from "./Scope";

/** Over a jet, for its name not to be on it. */
const NAME_OVER_PIXELS = 16;

const spot: Spot = { x: 0, y: 0, isAhead: false };
const towards = new Vector3();

/** One team blue and the other red. Where each flies for itself all are alike. */
const inkOf = (place: number, players: readonly Player[]): Ink => {
  const [first] = players;
  const player = players.find(({ side }) => side === SIDES[place]);
  const hasTeams = players.some(({ side, team }) => side !== team);

  if (!hasTeams || !first || !player) return "green";

  return player.team === first.team ? "friend" : "threat";
};

/** Who is who. The one that is watched has its name at the top. */
const paintNames = (
  scope: Scope,
  { shown, spectator, side }: Combat,
  eye: Vector3,
): void => {
  const { players } = useDogfight.getState();
  const isAbove = useSpectator.getState().angle === "above";

  for (const who of SEATS) {
    const jet = shown[spectator.seatNow(who)];
    // One who is lost has nothing left in their own seat
    const isNobody = who === "own" && !spectator.isApart;

    // From high above it is one of many
    const isPlain = who === spectator.watched && !isAbove;

    if (!jet.isSeen || isNobody || isPlain) continue;

    const place = placeOf(who, side);

    towards.subVectors(jet.position, shown.own.position).sub(eye);
    scope.spotOf(towards, spot);
    if (!scope.isOnPicture(spot, 24)) continue;

    scope.text(
      callsignOf(place) ?? "JET",
      { x: spot.x, y: spot.y - NAME_OVER_PIXELS * scope.scale },
      { size: 10, ink: inkOf(place, players), align: "center" },
    );
  }
};

const timeOf = ({ phase, seconds }: View): string => {
  if (phase !== "live") return phase === "over" ? "" : "ABOUT TO BEGIN";

  const whole = Math.max(Math.ceil(seconds), 0);

  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

/**
 * What somebody reads who is lost or only came to watch, while others fight.
 * @param eye Where the camera is, from the jet that is watched
 */
export const paintSpectator = (
  scope: Scope,
  combat: Combat,
  view: View,
  eye: Vector3,
): void => {
  const { spectator, side } = combat;
  const { middleX, scale } = scope;
  const { watched, isApart } = spectator;
  const flying = view.others.length + (view.foe ? 1 : 0);
  const name = watched === null ? null : callsignOf(placeOf(watched, side));
  const top = tapeY(scope);

  paintNames(scope, combat, eye);
  scope.text(
    isApart ? "WATCHING LIVE" : "YOU ARE OUT",
    { x: middleX, y: top },
    { size: 18, ink: isApart ? "green" : "threat", align: "center" },
  );
  scope.text(
    `${flying} STILL FLY   ${timeOf(view)}`,
    { x: middleX, y: top + 24 * scale },
    { size: 13, align: "center" },
  );
  if (name === null) return;

  scope.text(
    isApart ? name : `WATCHING ${name}`,
    { x: middleX, y: top + 44 * scale },
    { size: 13, align: "center" },
  );
};
