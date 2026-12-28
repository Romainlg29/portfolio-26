import { routes } from "@/router";
import type { OutlineName } from "./outlined";

/** What each thing is called: but for the button, which says what it does next. */
export const OUTLINE_NAMES: ReadonlyMap<OutlineName, string> = new Map([
  ...routes.flatMap(({ page, title }) =>
    page === null ? [] : [[page, title] as const],
  ),
  ["jet", "Jet"],
  ["canopy", "Cockpit"],
]);
