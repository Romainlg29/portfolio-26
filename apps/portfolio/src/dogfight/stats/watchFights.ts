import { isInPage } from "@/deck/protocol";
import { record } from "@/stats/record";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight, type Wish } from "../combat/useDogfight";
import type { Mode } from "../net/messages";
import { FightTally } from "./FightTally";

/** How a wait ended: a bot is flown against while it goes on. */
const endOfWait = (): string => {
  const { stage, lastWish } = useDogfight.getState();

  if (lastWish && isInPage(lastWish)) return "bot";

  return stage === "fight" ? "matched" : "given-up";
};

const secondsSince = (milliseconds: number): number =>
  Math.round((performance.now() - milliseconds) / 1000);

/** How well the bot flies, or what the playground puts up. */
const botOf = (mode: Mode | null, wish: Wish | null): string => {
  if (mode !== "training") return "none";
  if (wish?.type === "train") return wish.skill;
  if (wish?.type === "daily") return "daily";
  if (wish?.type === "lesson") return `lesson-${wish.lesson}`;

  return wish?.type === "playground" ? `playground-${wish.drill}` : "none";
};

/** Which fight it is: against whom, and how well the bot flies. */
const kindOfFight = (): { mode: string; bot: string } => {
  const { mode, lastWish } = useDogfight.getState();

  return {
    mode: mode ?? "none",
    bot: botOf(mode, lastWish),
  };
};

/** Where one is, for who leaves the page there. */
export const readPlace = (): string => {
  const { stage, queue, inviteCode, room } = useDogfight.getState();

  if (stage !== "lobby") return stage;

  return queue || room || inviteCode !== null ? "waiting" : "lobby";
};

/** Fights as they begin and end, how long one waits, and where one leaves. */
export const watchFights = ({ combat }: Dogfight): (() => void) => {
  const tally = new FightTally();
  const cameAt = performance.now();
  let beganAt = 0;
  let waitsSince = 0;
  let fights = 0;
  let isOver = false;

  const onLeave = (): void => {
    if (isOver) return;

    isOver = true;
    record("dogfight-left", {
      place: readPlace(),
      minutes: Math.round(secondsSince(cameAt) / 6) / 10,
      fights,
    });
  };

  const stops = [
    combat.onEvent((event, { side }) => tally.take(event, side)),
    useDogfight.subscribe(({ queue, stage, result, watching }, before) => {
      if (queue && !before.queue) waitsSince = performance.now();
      if (!queue && before.queue) {
        record("dogfight-wait", {
          seconds: secondsSince(waitsSince),
          outcome: endOfWait(),
        });
      }
      // Whoever only watches fights nobody
      if (watching !== null) return;
      if (stage === "fight" && before.stage !== "fight") {
        beganAt = performance.now();
        fights += 1;
        tally.clear();
        record("dogfight-started", kindOfFight());
      }
      if (result && result !== before.result) {
        record("dogfight-ended", {
          ...kindOfFight(),
          score: result.score,
          ending: result.ending,
          seconds: secondsSince(beganAt),
          ...tally.read(),
        });
      }
    }),
  ];

  addEventListener("pagehide", onLeave);

  return () => {
    for (const stop of stops) stop();
    removeEventListener("pagehide", onLeave);
  };
};
