import type { Ended, Side, Standing } from "../net/messages";

export const TITLES: Readonly<Record<Ended["score"], string>> = {
  won: "You won",
  drawn: "A draw",
  lost: "You lost",
};

type Told = Readonly<Record<Ended["score"], string>>;

/** Nor does who only watched win or lose. */
export const WATCHED_TITLE = "Fight over";

/** The playground is not won or lost. It only ends. */
export const PLAYGROUND_TITLE = "Flight over";

export const describeDowned = (downed: number): string =>
  `You brought down ${downed} ${downed === 1 ? "target" : "targets"}.`;

export const ENDINGS: Readonly<Record<Ended["ending"], Told>> = {
  shotDown: {
    won: "The other jet is down.",
    drawn: "Both jets are down.",
    lost: "You were shot down.",
  },
  crashed: {
    won: "The other jet flew into the ground.",
    drawn: "Both jets flew into the ground.",
    lost: "You flew into the ground.",
  },
  collided: {
    won: "You ran into each other.",
    drawn: "You ran into each other.",
    lost: "You ran into each other.",
  },
  leftArena: {
    won: "The other jet left the fight's airspace.",
    drawn: "Both left the fight's airspace.",
    lost: "You left the fight's airspace.",
  },
  timeUp: {
    won: "Time is up, and your jet is in the better state.",
    drawn: "Time is up, and neither is worse off.",
    lost: "Time is up, and your jet is in the worse state.",
  },
  forfeited: {
    won: "The other pilot gave up.",
    drawn: "Nobody went on.",
    lost: "You gave up.",
  },
};

/** How it ended, in words. The playground is only ever left. */
export const describeEnding = (
  { ending, score }: Pick<Ended, "ending" | "score">,
  isAlone: boolean,
): string =>
  isAlone && ending === "forfeited"
    ? "You stopped flying."
    : ENDINGS[ending][score];

/** Among many the last side in the air wins, or the one with the least damage. */
export const describeGroupEnding = (
  { ending, score, standings }: Pick<Ended, "ending" | "score" | "standings">,
  own: Side,
): string => {
  const fallen = standings?.find(({ side }) => side === own)?.fallen ?? null;
  const isTimeUp = ending === "timeUp";

  if (score === "won") {
    return isTimeUp
      ? "Time is up, and your side is in the best state."
      : "No enemy is left in the air.";
  }
  if (score === "drawn") {
    return isTimeUp
      ? "Time is up, and nobody is ahead."
      : "Nobody is left in the air.";
  }
  if (fallen) return ENDINGS[fallen].lost;

  return isTimeUp
    ? "Time is up, and another side is in a better state."
    : ENDINGS[ending].lost;
};

const FATES: Readonly<Record<Ended["ending"], string>> = {
  shotDown: "shot down",
  crashed: "crashed",
  collided: "collided",
  leftArena: "flew off",
  timeUp: "home",
  forfeited: "gave up",
};

/** What one jet has done among many, in a few words. */
export const describeStanding = ({
  kills,
  damageTaken,
  fallen,
}: Pick<Standing, "kills" | "damageTaken" | "fallen">): string =>
  [
    `${kills} ${kills === 1 ? "kill" : "kills"}`,
    fallen ? FATES[fallen] : `${Math.round(damageTaken)}% damage`,
  ].join(", ");
