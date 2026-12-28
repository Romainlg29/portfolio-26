import type { PictureName } from "./board";

/*
 * What the menu says of the dogfight's school. How a lesson is flown is in
 * `dogfight/school`, which the hangar does not load.
 */

/** Every lesson, in the order that they are taught. */
export const LESSON_IDS = [
  "gates",
  "hard-turn",
  "over-the-top",
  "gun-pass",
  "first-checkride",
] as const;

export type LessonId = (typeof LESSON_IDS)[number];

export const CHAPTER_IDS = ["basics"] as const;

export type ChapterId = (typeof CHAPTER_IDS)[number];

/** As many as one lesson can bring. */
export const MOST_STARS = 3;

export type Lesson = {
  id: LessonId;
  name: string;
  /** A few words, under its name */
  note: string;
  picture: PictureName;
  /** What it is for, before it is flown */
  lines: readonly string[];
};

export type Chapter = {
  id: ChapterId;
  name: string;
  note: string;
  picture: PictureName;
  /** The last one is the checkride, which opens the next chapter */
  lessons: readonly Lesson[];
};

export const chapters: readonly Chapter[] = [
  {
    id: "basics",
    name: "Basics",
    note: "Make the jet yours",
    picture: "gates",
    lessons: [
      {
        id: "gates",
        name: "Gates",
        note: "Stick and throttle",
        picture: "gates",
        lines: [
          "Fly through the rings in the sky, the bright one first.",
          "Roll towards where you want to go, then pull. That is how every jet turns.",
        ],
      },
      {
        id: "hard-turn",
        name: "Hard turn",
        note: "Seven g, and what it costs",
        picture: "hardTurn",
        lines: [
          "The harder you pull, the tighter you turn.",
          "Over five and a half g you tire. Pull too long and you black out, so ease off in time.",
        ],
      },
      {
        id: "over-the-top",
        name: "Over the top",
        note: "Loop, Immelmann, split S",
        picture: "loop",
        lines: [
          "A turn need not be flat. Going up trades speed for height, and going down gives it back.",
          "Three figures that every fight is made of.",
        ],
      },
      {
        id: "gun-pass",
        name: "Gun pass",
        note: "Close in, lead, fire",
        picture: "gunPass",
        lines: [
          "Rounds take their time. Aim where the target will be, not where it is.",
          "The ring shows where to put the nose. It comes up within 1,300 m.",
        ],
      },
      {
        id: "first-checkride",
        name: "Checkride",
        note: "Beat the rookie",
        picture: "checkride",
        lines: [
          "A real fight, against a rookie who shoots back.",
          "Bring it down however you like. This opens the next chapter.",
        ],
      },
    ],
  },
];

const lessons: readonly Lesson[] = chapters.flatMap((chapter) => [
  ...chapter.lessons,
]);

export const lessonOf = (id: LessonId): Lesson =>
  lessons.find((lesson) => lesson.id === id)!;

export const chapterOf = (id: ChapterId): Chapter =>
  chapters.find((chapter) => chapter.id === id)!;

/** The chapter that a lesson is part of. */
export const chapterWith = (id: LessonId): Chapter =>
  chapters.find((chapter) =>
    chapter.lessons.some((lesson) => lesson.id === id),
  )!;

export const isLesson = (word: string): word is LessonId =>
  LESSON_IDS.some((id) => id === word);

/** The one that is taught after another, or null after the last. */
export const lessonAfter = (id: LessonId): LessonId | null =>
  LESSON_IDS[LESSON_IDS.indexOf(id) + 1] ?? null;
