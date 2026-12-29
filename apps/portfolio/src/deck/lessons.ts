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
  "break-turn",
  "yo-yos",
  "two-circle",
  "one-circle",
  "flares",
  "second-checkride",
  "scissors",
  "over-the-shoulder",
  "notch",
  "long-shot",
  "third-checkride",
  "cobra",
  "canyon",
  "guns-only",
  "final-exam",
] as const;

export type LessonId = (typeof LESSON_IDS)[number];

export const CHAPTER_IDS = ["basics", "advanced", "expert", "legend"] as const;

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
  {
    id: "advanced",
    name: "Advanced",
    note: "Win the turn",
    picture: "yoYo",
    lessons: [
      {
        id: "break-turn",
        name: "Break turn",
        note: "Get it off your tail",
        picture: "breakTurn",
        lines: [
          "Somebody behind you wins, unless you make them miss.",
          "Turn across their nose as hard as you can. They cannot turn inside you, and fly wide.",
        ],
      },
      {
        id: "yo-yos",
        name: "Yo-yos",
        note: "High and low",
        picture: "yoYo",
        lines: [
          "Too fast to follow a turn? Go up over it, and come down behind. That is the high yo-yo.",
          "Too slow to catch up? Dive inside it, and come up behind. That is the low one.",
        ],
      },
      {
        id: "two-circle",
        name: "Two-circle",
        note: "Win on turn rate",
        picture: "twoCircle",
        lines: [
          "You pass head-on, and both turn the same way, each on a circle of your own.",
          "Whoever comes round first wins. Keep your speed up, and six g on.",
        ],
      },
      {
        id: "one-circle",
        name: "One-circle",
        note: "Win on radius",
        picture: "oneCircle",
        lines: [
          "You pass head-on, and turn towards the same side. Both are on one circle.",
          "Whoever turns tighter wins. Slow down, and pull all you have.",
        ],
      },
      {
        id: "flares",
        name: "Flares",
        note: "Dodge, then launch",
        picture: "flares",
        lines: [
          "A heat missile goes for your engines. Break, throttle back and drop flares.",
          "Then turn round and send one back.",
        ],
      },
      {
        id: "second-checkride",
        name: "Checkride",
        note: "Beat the veteran",
        picture: "checkride",
        lines: [
          "A veteran breaks, dives for speed and looks beside the nose to lock.",
          "Bring it down, and the next chapter opens.",
        ],
      },
    ],
  },
  {
    id: "expert",
    name: "Expert",
    note: "Fight dirty",
    picture: "scissors",
    lessons: [
      {
        id: "scissors",
        name: "Scissors",
        note: "Flat and rolling",
        picture: "scissors",
        lines: [
          "It is right behind you, and too fast. Weave across its way, slower each time, and it flies past.",
          "In the rolling scissors you do it round its path, like a corkscrew.",
        ],
      },
      {
        id: "over-the-shoulder",
        name: "Over the shoulder",
        note: "Shoot backwards",
        picture: "overShoulder",
        lines: [
          "The cameras round the jet see all round, and so can your missile.",
          "Pass it, look back, lock it and launch. You need not turn at all.",
        ],
      },
      {
        id: "notch",
        name: "Notch and chaff",
        note: "Hide from a radar",
        picture: "notch",
        lines: [
          "A radar finds what comes nearer or goes away. Fly square to it, and you fade into the ground.",
          "That is the notch. Chaff gives the missile something else to look at.",
        ],
      },
      {
        id: "long-shot",
        name: "Long shot",
        note: "Fire, then crank",
        picture: "longShot",
        lines: [
          "The radar missile gets there from far beyond what you can see.",
          "Your radar has to lead it. Turn as far away as that allows: the crank.",
        ],
      },
      {
        id: "third-checkride",
        name: "Checkride",
        note: "Beat the ace",
        picture: "checkride",
        lines: [
          "The ace knows yo-yos, brakes to have you overshoot, and seldom wastes a missile.",
          "Bring it down, and only the legends are left.",
        ],
      },
    ],
  },
  {
    id: "legend",
    name: "Legend",
    note: "Nothing is forbidden",
    picture: "cobra",
    lessons: [
      {
        id: "cobra",
        name: "Cobra",
        note: "Limiter off",
        picture: "cobra",
        lines: [
          "With the limiter off, the nose goes where you pull, and the jet does not follow.",
          "It stops you in the air. Use it once, at the right moment, or you fall.",
        ],
      },
      {
        id: "canyon",
        name: "Canyon",
        note: "Low and fast",
        picture: "canyon",
        lines: [
          "The rings hug the ground, over ridges and down valleys.",
          "Look one ring ahead. The ground does not forgive.",
        ],
      },
      {
        id: "guns-only",
        name: "Guns only",
        note: "An ace, no missiles",
        picture: "gunPass",
        lines: [
          "An ace, and neither of you has a missile.",
          "All that you have learned, at two hundred metres.",
        ],
      },
      {
        id: "final-exam",
        name: "Final exam",
        note: "Beat the AI",
        picture: "ai",
        lines: [
          "The AI pilot learned to fight by itself, over and over.",
          "Beat it, and there is nothing left to teach you.",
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

/** Fights are for the visitor to win: the instructor shows only how to fly. */
const FIGHTS: ReadonlySet<LessonId> = new Set([
  "first-checkride",
  "second-checkride",
  "third-checkride",
  "guns-only",
  "final-exam",
]);

/** Whether the instructor can show how a lesson is flown. */
export const canBeShown = (id: LessonId): boolean => !FIGHTS.has(id);
