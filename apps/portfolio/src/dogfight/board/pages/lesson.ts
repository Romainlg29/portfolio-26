import {
  chapterWith,
  lessonAfter,
  type LessonId,
  lessonOf,
  MOST_STARS,
} from "@/deck/lessons";
import { isOpen } from "@/deck/useRecords";
import type { PictureName } from "@/deck/board";
import type { Dogfight } from "../../combat/Dogfight";
import { flownLesson, useDogfight } from "../../combat/useDogfight";
import { ENDINGS } from "../../menu/endings";
import type { Mark } from "../../school/LessonRun";
import { type LessonResult, useSchool } from "../../school/useSchool";
import type { LiveKey, LivePage } from "../liveBoard";

const PICTURES: readonly PictureName[] = [
  "lost",
  "oneStar",
  "twoStars",
  "threeStars",
];
const PRAISES = ["Not this time", "Passed", "Well flown", "Flawless"] as const;

const flyKey = (
  dogfight: Dogfight,
  lesson: LessonId,
  key: Omit<LiveKey, "press">,
): LiveKey => ({
  ...key,
  press: () =>
    dogfight.boot.leave(() => {
      dogfight.returnToLobby();
      dogfight.ask({ type: "lesson", lesson });
    }),
});

/** On to the next one, if this one opens it, and the same again. */
const nextKeys = (
  dogfight: Dogfight,
  { lesson, isPassed, isAssisted }: LessonResult,
): readonly LiveKey[] => {
  const next = lessonAfter(lesson);
  const hasNext =
    isPassed && !isAssisted && next !== null && isOpen(chapterWith(next));

  return [
    ...(hasNext
      ? [
          flyKey(dogfight, next, {
            id: "next-lesson",
            name: `Next: ${lessonOf(next).name}`,
            isMain: true,
          }),
        ]
      : []),
    flyKey(dogfight, lesson, {
      id: "again",
      name: isAssisted
        ? "Fly it yourself"
        : isPassed
          ? "Fly it better"
          : "Try again",
      isMain: !hasNext,
    }),
  ];
};

const describeMark = ({ title, grade, points }: Mark): string =>
  `${title}: ${grade.toLowerCase()}, ${points}`;

const describePoints = ({ points, isBest }: LessonResult): string =>
  `${points.toLocaleString("en")} points${isBest ? ", your best so far" : ""}.`;

/** Only what the server has seen flown counts. */
const SERVER_WORDS: Readonly<
  Record<NonNullable<LessonResult["server"]>, readonly string[]>
> = {
  asking: ["The server flies it again to give you the stars."],
  kept: [],
  refused: ["The server did not take it in, so the stars do not count."],
  later: ["The server cannot be asked now. It gets this flight later."],
  uncounted: ["It began without the server, so the stars do not count."],
};

/** Why it is not passed: the jet was lost, or the visitor had enough. */
const describeEnd = (): string => {
  const ending = useDogfight.getState().result?.ending ?? "forfeited";

  return ending === "forfeited"
    ? "You stopped before the end."
    : ENDINGS[ending].lost;
};

/** How a lesson went, or null after anything else. */
export const readLessonDebrief = (
  dogfight: Dogfight,
  others: readonly LiveKey[],
): LivePage | null => {
  const { result } = useSchool.getState();

  if (!result || flownLesson(useDogfight.getState()) === null) return null;

  const { stars, isPassed, isAssisted, marks, promotion, server } = result;
  const next = nextKeys(dogfight, result);

  return {
    title: `School: ${lessonOf(result.lesson).name}`,
    hero: isAssisted
      ? { picture: "school", text: "That is how" }
      : { picture: PICTURES[stars]!, text: PRAISES[stars]!, isBad: !isPassed },
    alert: null,
    lines: [
      ...(promotion
        ? [
            `You are now ${promotion.name}! A new paint and visor are in your locker.`,
          ]
        : []),
      isAssisted
        ? "The instructor flew some of it, so it brings no stars. Now you."
        : isPassed
          ? `${stars} of ${MOST_STARS} stars. ${describePoints(result)}`
          : describeEnd(),
      ...(server === null ? [] : SERVER_WORDS[server]),
      ...(marks.length > 0
        ? [`${marks.map((mark) => describeMark(mark)).join(". ")}.`]
        : []),
    ],
    groups: [
      { columns: next.length, keys: next },
      { columns: others.length, keys: others },
    ],
  };
};
