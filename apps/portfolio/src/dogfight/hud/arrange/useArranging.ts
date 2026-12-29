import { create } from "zustand";
import {
  type Item,
  ITEMS,
  LOOSE_PAGES,
  type LoosePage,
} from "@/deck/arrangement";

/** A page that is out of the wide screen: only a headset has any. */
export type PageSubject = `page-${LoosePage}`;

/** What the keys change: one item, the lock's circle, a page, or all of it. */
export type Subject = Item | "circle" | "all" | PageSubject;

export const pageSubject = (page: LoosePage): PageSubject => `page-${page}`;

export const pageOfSubject = (subject: Subject): LoosePage | null =>
  LOOSE_PAGES.find((page) => subject === pageSubject(page)) ?? null;

export const isItem = (subject: Subject): subject is Item =>
  ITEMS.some((item) => item === subject);

type Arranging = {
  /** Whether the display is laid out now: the menu makes room for it */
  isOn: boolean;
  subject: Subject;
};

export const useArranging = create<Arranging>()(() => ({
  isOn: false,
  subject: "all",
}));

export const startArranging = (): void =>
  useArranging.setState({ isOn: true, subject: "all" });

/** Goes back to the menu, if there was anything to go back from. */
export const stopArranging = (): void => {
  if (useArranging.getState().isOn) useArranging.setState({ isOn: false });
};

export const choose = (subject: Subject): void => {
  if (useArranging.getState().subject !== subject) {
    useArranging.setState({ subject });
  }
};
