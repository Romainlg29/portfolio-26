import type { BoardEntry, BoardHero, PictureName } from "@/deck/board";
import { bestOf, streakOn, todayIs } from "@/deck/useDaily";
import type { Dogfight } from "../../combat/Dogfight";
import { flownDay, useDogfight } from "../../combat/useDogfight";
import { askWhenAble } from "../../embed/askWhenAble";
import { ENDINGS } from "../../menu/endings";
import type { Sky } from "../../net/messages";
import { type Daily, readDaily } from "../../school/daily";
import { formatSeconds } from "../../school/formatSeconds";
import { type DayResult, useSchool } from "../../school/useSchool";
import type { LiveKey, LivePage, ReadPage } from "../liveBoard";
import { useBoard } from "../useBoard";

/** How many of the fastest there is room for. */
const MOST_SHOWN = 5;
const MOST_SHOWN_COMPACT = 3;

const SKY_WORDS: Readonly<Record<Sky, string>> = {
  day: "on a clear day",
  night: "at night",
  storm: "in a storm",
  nightStorm: "in a stormy night",
};

const heroOf = ({ task }: Daily): BoardHero => {
  if (task.type === "drones") {
    return { picture: "drones", text: `${task.count} drones` };
  }

  return task.isLow
    ? { picture: "canyon", text: "Low course" }
    : { picture: "gates", text: "High course" };
};

const describeTask = ({ task, sky }: Daily): string =>
  task.type === "drones"
    ? `Shoot down ${task.count} drones with the gun, ${SKY_WORDS[sky]}.`
    : `Fly through ${task.places.length} rings, ${SKY_WORDS[sky]}.`;

const describeStreak = (streak: number): string =>
  streak === 1 ? "1 day in a row" : `${streak} days in a row`;

/** The visitor's own day so far. */
const describeOwn = (today: number): string => {
  const best = bestOf(today);
  const streak = streakOn(today);

  if (best !== null) {
    return `Your best today: ${formatSeconds(best)}. ${describeStreak(streak)}.`;
  }

  return streak > 0
    ? `${describeStreak(streak)}. Fly today to keep it.`
    : "It is the same for everybody, and there is a new one each day.";
};

const readFastest = (most: number): readonly BoardEntry[] => {
  const { pilot } = useDogfight.getState();

  return (useBoard.getState().fastest ?? [])
    .slice(0, most)
    .map(({ place, callsign, seconds }) => ({
      name: `${place}. ${callsign}`,
      value: formatSeconds(seconds),
      isOwn: callsign === pilot?.callsign,
    }));
};

/** What is to be done today, and who was the fastest at it. */
export const readDailyPage: ReadPage = ({ dogfight, isCompact }) => {
  const today = todayIs();
  const daily = readDaily(dogfight.rules.daily(today));

  return {
    title: "Daily challenge",
    hero: heroOf(daily),
    lines: [describeTask(daily), describeOwn(today)],
    entries: readFastest(isCompact ? MOST_SHOWN_COMPACT : MOST_SHOWN),
    groups: [
      {
        columns: 1,
        keys: [
          {
            id: "fly-daily",
            name: bestOf(today) === null ? "Fly" : "Fly it faster",
            isMain: true,
            press: () => askWhenAble(dogfight, { type: "daily", day: today }),
          },
        ],
      },
    ],
  };
};

/** What the server made of it. */
const describeStanding = ({ standing }: DayResult): readonly string[] => {
  if (standing === null) return [];
  if (standing === "asking") return ["The server flies it again to time it."];
  if (standing === "uncounted") {
    return ["It began without the server, so it does not count."];
  }
  if (standing === "failed") return ["The server did not take it in."];

  const { place, seconds } = standing;

  return [
    place === 1
      ? `Nobody was faster than your ${formatSeconds(seconds)} today!`
      : `Your ${formatSeconds(seconds)} is number ${place} today.`,
  ];
};

const describeFlight = ({ day, seconds, isBest }: DayResult): string => {
  const best = bestOf(day);
  const streak = describeStreak(streakOn(day));

  if (isBest || best === null) return `Your best of the day. ${streak}.`;

  return `${(seconds - best).toFixed(1)} s slower than your best. ${streak}.`;
};

/** Why it was not done: the jet was lost, or the visitor had enough. */
const describeEnd = (): string => {
  const ending = useDogfight.getState().result?.ending ?? "forfeited";

  return ending === "forfeited"
    ? "You stopped before the end."
    : ENDINGS[ending].lost;
};

/** How the challenge of a day went, or null after anything else. */
export const readDayDebrief = (
  dogfight: Dogfight,
  others: readonly LiveKey[],
): LivePage | null => {
  const { day: flown } = useSchool.getState();

  if (!flown || flownDay(useDogfight.getState()) === null) return null;

  const { day, isPassed, seconds } = flown;
  const picture: PictureName = isPassed ? "won" : "lost";

  return {
    title: "Daily challenge",
    hero: {
      picture,
      text: isPassed ? formatSeconds(seconds) : "Not this time",
      isBad: !isPassed,
    },
    lines: isPassed
      ? [describeFlight(flown), ...describeStanding(flown)]
      : [describeEnd()],
    groups: [
      {
        columns: 1,
        keys: [
          {
            id: "again",
            name: isPassed ? "Fly it faster" : "Try again",
            isMain: true,
            press: () =>
              dogfight.boot.leave(() => {
                dogfight.returnToLobby();
                dogfight.ask({ type: "daily", day });
              }),
          },
        ],
      },
      { columns: others.length, keys: others },
    ],
  };
};
