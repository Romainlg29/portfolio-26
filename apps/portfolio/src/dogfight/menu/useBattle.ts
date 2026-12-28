import { create } from "zustand";
import type { Battle } from "../net/messages";

const STORAGE_KEY = "dogfight-battle";

const readBattle = (): Battle => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "bvr" ? "bvr" : "dogfight";
  } catch {
    return "dogfight";
  }
};

/** Keeps the choice for the next visit, if the browser lets it. */
const remember = (battle: Battle): void => {
  try {
    localStorage.setItem(STORAGE_KEY, battle);
  } catch {
    // It then lasts for this visit
  }
};

type BattleChoice = { battle: Battle; choose: (battle: Battle) => void };

/** Which battle is asked for from the menu, against people and in training. */
export const useBattle = create<BattleChoice>()((set) => ({
  battle: readBattle(),
  choose: (battle) => {
    remember(battle);
    set({ battle });
  },
}));
