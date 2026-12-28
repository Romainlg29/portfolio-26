import type { Dogfight } from "../combat/Dogfight";
import { isEmbedded, useEmbed } from "../embed/useEmbed";
import { isInVr } from "../vr/useVr";
import { readLayout } from "./keyNames";
import type { BoardContext } from "./liveBoard";

/** Less than this either way, and a key has to take up more of the screen. */
export const SMALL_QUERY = "(max-width: 699px), (max-height: 699px)";

export const SIDEWAYS_QUERY = "(orientation: landscape)";

/** What the menu is made for now. In the hangar it is the hangar's to fit. */
export const boardContext = (dogfight: Dogfight): BoardContext => ({
  dogfight,
  isWorn: isInVr(),
  isCompact:
    !isInVr() &&
    !(isEmbedded && useEmbed.getState().view === "rest") &&
    matchMedia(SMALL_QUERY).matches,
  isSideways: matchMedia(SIDEWAYS_QUERY).matches,
  layout: readLayout(),
});
