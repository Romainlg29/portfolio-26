import type { PageId } from "./useCockpit";

type Tab = { name: string; spoken: string };

/** What each page is called: on its tab, and when it is read out. */
export const TABS: Readonly<Record<PageId, Tab>> = {
  overview: { name: "ALL", spoken: "Overview" },
  systems: { name: "SYS", spoken: "Systems" },
  checklist: { name: "CHECK", spoken: "Checklist" },
  tactical: { name: "TAC", spoken: "Tactical" },
  radar: { name: "RADAR", spoken: "Radar" },
  infrared: { name: "IRST", spoken: "Infrared search and track" },
  defence: { name: "DEF", spoken: "Defence" },
  stores: { name: "STORES", spoken: "Stores" },
  lights: { name: "LIGHTS", spoken: "Lights" },
  setup: { name: "SCREENS", spoken: "Screens of a fight" },
  dogfight: { name: "FIGHT", spoken: "Dogfight" },
};
