import type { ListedFlight } from "../flights/flight";

const SECONDS_A_MINUTE = 60;
const NOBODY = "Nobody";

const SCORES: Readonly<Record<NonNullable<ListedFlight["score"]>, string>> = {
  won: "Won",
  drawn: "Drawn",
  lost: "Lost",
};

const moments = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** As a clock has it: 1:05. */
export const describeLength = (seconds: number): string => {
  const whole = Math.floor(seconds);
  const rest = `${whole % SECONDS_A_MINUTE}`.padStart(2, "0");

  return `${Math.floor(whole / SECONDS_A_MINUTE)}:${rest}`;
};

export const describeMoment = (milliseconds: number): string =>
  moments.format(milliseconds);

/** Whether nobody was there to be fought. */
export const isAlone = (opponent: string): boolean => opponent === NOBODY;

/** Who it was against. Nobody is in the way of a free flight. */
export const describeOpponent = (opponent: string): string =>
  isAlone(opponent) ? "Free flight" : `Against ${opponent}`;

/** The same of a flight that can be somebody else's. */
export const describeFlight = (opponent: string, pilot?: string): string => {
  if (pilot === undefined) return describeOpponent(opponent);

  return isAlone(opponent) ? pilot : `${pilot} against ${opponent}`;
};

/** How it went. One that was cut short was neither won nor lost. */
export const describeScore = ({
  score,
  ending,
}: Pick<ListedFlight, "score" | "ending">): string => {
  if (score === null || ending === null) return "Left";
  if (ending === "forfeited" && score !== "won") return "Left";

  return SCORES[score];
};
