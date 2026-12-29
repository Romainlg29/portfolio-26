import type { Hung } from "@/deck/arrangement";
import {
  arrangementOf,
  changeItem,
  changePage,
  placeNow,
} from "./changeDisplay";
import { isItem, pageOfSubject, type Subject } from "./useArranging";

/** Where something hangs, or null for what is on the display itself. */
export const hungOf = (subject: Subject): Hung | null => {
  const page = pageOfSubject(subject);

  if (page) return arrangementOf().pages[page]?.hung ?? null;

  return isItem(subject) ? placeNow(subject).hung : null;
};

export const sizeOf = (subject: Subject): number => {
  const page = pageOfSubject(subject);

  if (page) return arrangementOf().pages[page]?.size ?? 1;

  return isItem(subject) ? placeNow(subject).size : 1;
};

/** Hangs an item, or a page, somewhere. While it is held that is not kept yet. */
export const hangSubject = (
  subject: Subject,
  hung: Hung,
  isKept = false,
): void => {
  const page = pageOfSubject(subject);

  if (page) changePage(page, { size: sizeOf(subject), hung }, isKept);
  else if (isItem(subject)) changeItem(subject, { hung }, isKept);
};

export const resizeSubject = (
  subject: Subject,
  size: number,
  isKept = false,
): void => {
  const page = pageOfSubject(subject);
  const hung = hungOf(subject);

  if (page && hung) changePage(page, { size, hung }, isKept);
  else if (isItem(subject)) changeItem(subject, { size }, isKept);
};
