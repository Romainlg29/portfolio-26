import { create } from "zustand";
import type { Frequency } from "../net/messages";

/**
 * Whether this browser is told of who looks for a fight. `needsHomeScreen` is
 * an iPhone or iPad, where only what was put on the Home Screen may be.
 */
export type NoticeStatus =
  | "unavailable"
  | "needsHomeScreen"
  | "blocked"
  | "off"
  | "asking"
  | "failed"
  | "on";

export const useNotices = create<{
  status: NoticeStatus;
  /** As the server keeps it */
  frequency: Frequency;
}>()(() => ({
  status: "unavailable",
  frequency: "hourly",
}));
