import type { BoardKey } from "./board";
import {
  canBeShown,
  type Chapter,
  chapterOf,
  chapters,
  chapterWith,
  type Lesson,
  type LessonId,
  lessonOf,
  MOST_STARS,
} from "./lessons";
import { askKey, backTo, stepKey, type StepPage } from "./stepKeys";
import { isOpen, nextLesson, readRank, starsIn, starsOf } from "./useRecords";
import { chapterUnder, lessonUnder, type SchoolStep } from "./useStep";

/** On a chapter that is shut. It leads nowhere. */
const LOCKED = "locked-";

const chapterKey = (chapter: Chapter): BoardKey => {
  const { id, name, lessons, picture } = chapter;

  if (!isOpen(chapter)) {
    return {
      id: `${LOCKED}${id}`,
      name,
      note: "Pass the checkride before",
      picture: "locked",
    };
  }

  return stepKey(`chapter-${id}`, {
    name,
    note: `${starsIn(chapter)} of ${lessons.length * MOST_STARS} stars`,
    picture,
  });
};

const lessonKey = ({ id, name, note, picture }: Lesson): BoardKey =>
  stepKey(`lesson-${id}`, { name, note, picture, stars: starsOf(id) });

/** Straight to the lesson that comes next. */
const nextKeys = (): readonly BoardKey[] => {
  const next = nextLesson();

  if (next === null) return [];

  const { name, picture } = lessonOf(next);

  return [
    stepKey(`lesson-${next}`, {
      name: "Next lesson",
      note: name,
      picture,
      isMain: true,
    }),
  ];
};

const describeRank = (): string => {
  const { name, stars, next } = readRank();
  const now = `${name}, ${stars} ${stars === 1 ? "star" : "stars"}.`;

  return next ? `${now} ${next.missing} more to ${next.name}.` : now;
};

const readChapters = (): StepPage => ({
  title: "Dogfight school",
  back: backTo("home"),
  progress: null,
  lines: [describeRank()],
  keys: [
    ...nextKeys(),
    ...chapters.map((chapter) => chapterKey(chapter)),
    stepKey("locker", {
      name: "Locker",
      note: "Paint and helmet",
      spoken: "Your locker: paint and helmet",
      picture: "locker",
    }),
  ],
});

const readChapter = (chapter: Chapter): StepPage => ({
  title: chapter.name,
  back: backTo("school"),
  progress: null,
  keys: chapter.lessons.map((lesson) => lessonKey(lesson)),
});

const readLesson = (id: LessonId): StepPage => {
  const { name, picture, lines } = lessonOf(id);

  return {
    title: chapterWith(id).name,
    back: backTo(`chapter-${chapterWith(id).id}`),
    progress: null,
    hero: { picture, text: name },
    lines,
    keys: [
      askKey({ type: "lesson", lesson: id }, { name: "Fly", isMain: true }),
      ...(canBeShown(id)
        ? [
            askKey(
              { type: "lesson", lesson: id, isShown: true },
              { name: "Show me first" },
            ),
          ]
        : []),
    ],
  };
};

/** The pages of the school. */
export const readSchool = (step: SchoolStep): StepPage => {
  const chapter = chapterUnder(step);
  const lesson = lessonUnder(step);

  if (lesson !== null) return readLesson(lesson);

  return chapter === null ? readChapters() : readChapter(chapterOf(chapter));
};
