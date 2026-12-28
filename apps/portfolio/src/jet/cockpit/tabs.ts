import type { PageId } from "./useCockpit";

type Tab = {
  name: string;
  spoken: string;
  /** Over the page, on the ground */
  title: string;
};

/** What each page is called: on its tab, and when it is read out. */
export const TABS: Readonly<Record<PageId, Tab>> = {
  home: { name: "HOME", spoken: "Home", title: "Your jet" },
  overview: { name: "ALL", spoken: "Overview", title: "Overview" },
  systems: { name: "SYS", spoken: "Systems", title: "Systems" },
  checklist: { name: "CHECK", spoken: "Checklist", title: "Start-up" },
  tactical: { name: "TAC", spoken: "Tactical", title: "Map" },
  radar: { name: "RADAR", spoken: "Radar", title: "Radar" },
  infrared: {
    name: "IRST",
    spoken: "Infrared search and track",
    title: "Infrared",
  },
  defence: { name: "DEF", spoken: "Defence", title: "Defence" },
  stores: { name: "STORES", spoken: "Stores", title: "Weapons" },
  lights: { name: "LIGHTS", spoken: "Lights", title: "Lights" },
  setup: {
    name: "SCREENS",
    spoken: "Screens of a fight",
    title: "Screens in a fight",
  },
  dogfight: { name: "FIGHT", spoken: "Dogfight", title: "Dogfight" },
};

/** Pages that belong together: each has the others beside its title. */
export const GROUPS: readonly (readonly PageId[])[] = [
  ["tactical", "radar", "infrared", "defence"],
  ["overview", "systems", "lights", "setup"],
];
