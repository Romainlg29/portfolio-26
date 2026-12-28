import { useCallback, useRef } from "react";
import { openEyes, shutEyes } from "@/headset/eyelids";
import { isCameraStill } from "./isCameraStill";
import type { ViewName } from "./stations";

const FADE_MILLISECONDS = 260;

/**
 * Lets the picture back once it is the new one: the first frame of a place can
 * be long, and is drawn in the dark.
 */
const liftDark = (): void => {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      delete document.documentElement.dataset.cut;
      openEyes();
    }),
  );
};

/**
 * How the camera goes from a view to another: not at all, in a straight flight,
 * by climbing into the jet or out of it, or by a cut.
 */
export type Passage = "stay" | "fly" | "climb" | "cut";

/** Beside the jet, where one can climb from. */
const BESIDE_THE_JET: ReadonlySet<ViewName> = new Set([
  "jet",
  "jet-rear",
  "jet-flames",
  "jet-nozzles",
]);

/** The views of the tail. */
const AFT: ReadonlySet<ViewName> = new Set([
  "jet-rear",
  "jet-flames",
  "jet-nozzles",
]);

/** Whether a straight flight between two views goes through the jet. */
const isThroughJet = (from: ViewName, to: ViewName): boolean => {
  const ends = new Set([from, to]);

  if (ends.has("cockpit")) return true;
  // Up the nozzles from the nose is under the whole wing
  if (ends.has("jet") && ends.has("jet-nozzles")) return true;

  return ends.has("jet-bay") && [...ends].some((end) => AFT.has(end));
};

const isClimb = (from: ViewName, to: ViewName): boolean =>
  (to === "cockpit" && BESIDE_THE_JET.has(from)) ||
  (from === "cockpit" && BESIDE_THE_JET.has(to));

/** How to go between two views. The first view of all is cut to. */
export const passageBetween = (
  from: ViewName | null,
  to: ViewName,
  isStill: boolean,
): Passage => {
  if (from === to) return "stay";
  if (from === null || isStill) return "cut";
  if (isClimb(from, to)) return "climb";

  return isThroughJet(from, to) ? "cut" : "fly";
};

/**
 * Takes the camera to a view, in the dark when it can be neither flown nor
 * climbed to.
 */
export const useCut = () => {
  const last = useRef<ViewName | null>(null);
  const pending = useRef(0);

  return useCallback((view: ViewName, move: (passage: Passage) => void) => {
    const from = last.current;
    const isWaiting = pending.current !== 0;
    // Resized in the dark, before the cut: it is still to be made
    const passage =
      isWaiting && from === view
        ? "cut"
        : passageBetween(from, view, isCameraStill());

    last.current = view;
    if (passage === "stay") {
      move(passage);

      return;
    }

    window.clearTimeout(pending.current);
    pending.current = 0;

    if (from === null || passage !== "cut") {
      delete document.documentElement.dataset.cut;
      move(passage);

      return;
    }

    document.documentElement.dataset.cut = "";
    shutEyes();
    pending.current = window.setTimeout(() => {
      pending.current = 0;
      move("cut");
      liftDark();
    }, FADE_MILLISECONDS);
  }, []);
};
