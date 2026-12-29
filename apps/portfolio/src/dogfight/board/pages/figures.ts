import type { BoardEntry } from "@/deck/board";
import type { Ended } from "../../net/messages";
import type { Tally } from "../../stats/FightTally";

/** The new rating, and in its name by how much it is another one. */
const figureOf = ({
  before,
  after,
}: NonNullable<Ended["rating"]>): BoardEntry => {
  const [old, now] = [Math.round(before), Math.round(after)];
  const sign = now < old ? "\u2212" : "+";

  return { name: `Rating ${sign}${Math.abs(now - old)}`, value: `${now}` };
};

const describeLength = (seconds: number): string => {
  const whole = Math.round(seconds);

  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

type Rest = {
  rating: Ended["rating"];
  /** How long was flown, or null while there is no recording to tell */
  seconds: number | null;
};

/** What a fight came to in numbers, the ones that matter most first. */
export const readFigures = (
  tally: Readonly<Tally>,
  { rating, seconds }: Rest,
): readonly BoardEntry[] => {
  const hits = tally.gun_hits + tally.long_range_hits + tally.short_range_hits;
  const missiles = tally.long_range_launched + tally.short_range_launched;

  return [
    ...(rating ? [figureOf(rating)] : []),
    { name: "Hits landed", value: `${hits}` },
    { name: "Hits taken", value: `${tally.hits_taken}` },
    { name: "Missiles fired", value: `${missiles}` },
    ...(seconds !== null && !rating
      ? [{ name: "Time flown", value: describeLength(seconds) }]
      : []),
  ];
};
