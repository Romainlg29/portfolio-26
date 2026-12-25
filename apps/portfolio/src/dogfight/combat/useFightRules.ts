import { create } from "zustand";

const STORAGE_KEY = "dogfight-fire-held";

type FightRules = {
  /** Nobody can fire before the jets have passed each other */
  isFireHeld: boolean;
};

/** A browser can refuse its storage: the choice is then for this visit. */
const readSaved = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
};

/** By which rules the visitor trains and invites, kept between visits. */
export const useFightRules = create<FightRules>()(() => ({
  isFireHeld: readSaved(),
}));

useFightRules.subscribe(({ isFireHeld }) => {
  try {
    localStorage.setItem(STORAGE_KEY, String(isFireHeld));
  } catch {
    // Kept for this visit only
  }
});
