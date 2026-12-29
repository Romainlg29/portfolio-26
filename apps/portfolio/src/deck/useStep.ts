import { create } from "zustand";
import {
  CHAPTER_IDS,
  type ChapterId,
  LESSON_IDS,
  type LessonId,
} from "./lessons";
import { hasSky, readWish, type WishUnderSky, writeWish } from "./protocol";

const STEP = "step-";
/** Whom a battle is asked against, as a wish without its battle is written. */
const OPPONENTS = ["queue", "host", "rookie", "veteran", "ace", "ai"] as const;

export type Opponent = (typeof OPPONENTS)[number];

/** Under what sky, for a fight whose every other question was answered. */
export type SkyStep = `sky-${string}`;

/** A chapter of the school, and one lesson before it is flown. */
export type ChapterStep = `chapter-${ChapterId}`;
export type LessonStep = `lesson-${LessonId}`;

/** Where one chooses from what the ranks have brought. */
export type LockerStep = "locker" | "paints" | "visors";

const LOCKER_STEPS: readonly LockerStep[] = ["locker", "paints", "visors"];

export type SchoolStep = "school" | ChapterStep | LessonStep;

const CHAPTER = "chapter-";
const LESSON = "lesson-";

/** How far one is in choosing a fight: one question each. */
export type Step =
  | "home"
  | "people"
  | "bots"
  | "drills"
  | SchoolStep
  | LockerStep
  | Opponent
  | SkyStep;

const SKY = "sky-";

const STEPS: readonly Step[] = [
  "home",
  "people",
  "bots",
  "drills",
  "school",
  ...CHAPTER_IDS.map((id): ChapterStep => `${CHAPTER}${id}`),
  ...LESSON_IDS.map((id): LessonStep => `${LESSON}${id}`),
  ...LOCKER_STEPS,
  ...OPPONENTS,
];

/**
 * The question that is asked now. The hangar and the dogfight in its frame have
 * one each: the hangar's goes on in the frame once that answers.
 */
export const useStep = create<{ step: Step }>()(() => ({ step: "home" }));

export const stepKeyId = (step: Step): string => `${STEP}${step}`;

/** The step that a key leads to, or null for one that leads to none. */
export const stepOn = (id: string): Step | null =>
  STEPS.find((step) => id === stepKeyId(step)) ?? skyStepOn(id);

const skyStepOn = (id: string): SkyStep | null => {
  const step = id.slice(STEP.length) as SkyStep;

  return id.startsWith(`${STEP}${SKY}`) && wishUnder(step) ? step : null;
};

/** The step that asks for the sky of a fight. */
export const skyStepOf = (wish: WishUnderSky): SkyStep =>
  `${SKY}${writeWish(wish)}`;

export const isSkyStep = (step: Step): step is SkyStep => step.startsWith(SKY);

/** The fight that a step asks for the sky of. */
export const wishUnder = (step: SkyStep): WishUnderSky | null => {
  const wish = readWish(step.slice(SKY.length));

  return wish && hasSky(wish) ? wish : null;
};

/** Whether a step is a page of the school. */
export const isSchoolStep = (step: Step): step is SchoolStep =>
  step === "school" ||
  chapterUnder(step) !== null ||
  lessonUnder(step) !== null;

/** The chapter that a step shows, or null. */
export const chapterUnder = (step: Step): ChapterId | null =>
  CHAPTER_IDS.find((id) => step === `${CHAPTER}${id}`) ?? null;

/** The lesson that a step tells of, or null. */
export const lessonUnder = (step: Step): LessonId | null =>
  LESSON_IDS.find((id) => step === `${LESSON}${id}`) ?? null;

export const isLockerStep = (step: Step): step is LockerStep =>
  LOCKER_STEPS.some((one) => one === step);

export const goToStep = (step: Step): void => useStep.setState({ step });

export const isOpponent = (step: Step): step is Opponent =>
  OPPONENTS.some((opponent) => opponent === step);
