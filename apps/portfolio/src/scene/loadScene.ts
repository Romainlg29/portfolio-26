import { loadDesk } from "@/desk";
import { loadCables, loadHangar } from "@/hangar";
import { loadFirstJet } from "@/jet";
import { once } from "./once";

/**
 * Loads all of the first picture side by side. The scene is only made once it
 * is all here: made part by part, React would hold each part back.
 */
export const loadScene = once(async (): Promise<void> => {
  await Promise.all([loadHangar(), loadCables(), loadDesk(), loadFirstJet()]);
});
