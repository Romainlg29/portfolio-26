import type { Paint } from "@/deck/useLook";
import type { Skill } from "./messages";

/** What each of the page's own bots goes by. */
export const BOT_CALLSIGNS: Readonly<Record<Skill, string>> = {
  rookie: "Rookie",
  veteran: "Veteran",
  ace: "Ace",
  ai: "AI",
};

/** The best of them are painted as those who play the enemy. */
const BOT_PAINTS: ReadonlyMap<string, Paint> = new Map([
  [BOT_CALLSIGNS.ace, "aggressor"],
  [BOT_CALLSIGNS.ai, "aggressor"],
]);

/** How whoever goes by a callsign is painted, if it is one of the bots. */
export const botPaintOf = (callsign: string): Paint =>
  BOT_PAINTS.get(callsign) ?? "grey";
