import { create } from "zustand";
import type { Board } from "@/deck/board";
import type { FrameView } from "@/deck/protocol";
import type { Wish } from "../combat/useDogfight";

/** Whether this page is in the hangar's frame, not on its own. */
export const isEmbedded =
  typeof window !== "undefined" &&
  window.parent !== window &&
  new URLSearchParams(location.search).has("embed");

type Embed = {
  /** On its own the page is all there is to see */
  view: FrameView;
  /** Whether the picture is made */
  isReady: boolean;
  /** Asked before the server answered, and sent once it does */
  held: Wish | null;
  /** The menu, for the hangar to show */
  board: Board | null;
};

export const useEmbed = create<Embed>()(() => ({
  view: isEmbedded ? "rest" : "flight",
  isReady: false,
  held: null,
  board: null,
}));

/** Whether a picture that is made is out of sight in the hangar's frame. */
export const isAtRest = (): boolean => {
  const { isReady, view } = useEmbed.getState();

  return isEmbedded && isReady && view !== "flight";
};
