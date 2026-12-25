import { create } from "zustand";
import type { FrameView } from "@/deck/protocol";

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
};

export const useEmbed = create<Embed>()(() => ({
  view: isEmbedded ? "rest" : "flight",
  isReady: false,
}));
