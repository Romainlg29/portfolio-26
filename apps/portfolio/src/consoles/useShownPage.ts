import { useRef } from "react";
import type { MonitorSide } from "@/desk";
import { type PageName, useRoute } from "@/router";
import { monitorPages, sideOf } from "./pages";

/** The page a monitor shows: the address's when it is on it, or its last. */
export const useShownPage = (side: MonitorSide): PageName => {
  const { page } = useRoute();
  const last = useRef(monitorPages[side][0]!);

  if (page !== null && sideOf(page) === side) last.current = page;

  return last.current;
};
