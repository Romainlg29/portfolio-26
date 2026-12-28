import {
  type HardpointId,
  hardpointOf,
  summarize,
  useLoadout,
} from "../../hardpoints";
import type { Page } from "../tile";
import { useCockpit } from "../useCockpit";
import { choiceTiles } from "./storeChoices";
import { paintPlan, placeTiles } from "./storePlaces";

/** From above, nose up: a wing, the bay's three across, and the other wing. */
export const ROWS: readonly (readonly HardpointId[])[] = [
  ["left-wing-1", "bay-3", "bay-2", "bay-1", "right-wing-1"],
  ["left-wing-2", "bay-6", "bay-5", "bay-4", "right-wing-2"],
];

/** Beside the page's title. */
const HINT = { x: 222, y: 24.5, right: 700 } as const;

/** The jet with all that hangs on it, or what can hang on the place chosen. */
export const storesPage: Page = {
  tiles: () => {
    const { hardpoint } = useCockpit.getState();

    return hardpoint === null ? placeTiles() : choiceTiles(hardpoint);
  },
  paint: (painter) => {
    const { hardpoint } = useCockpit.getState();
    const { assignment, arePylonsFitted } = useLoadout.getState();
    const { massKilograms, isStealth } = summarize(assignment, arePylonsFitted);

    if (hardpoint === null) paintPlan(painter);
    painter.text(
      hardpoint === null
        ? "Press a place on the jet"
        : hardpointOf(hardpoint).name,
      HINT.x,
      HINT.y,
      { size: 12 },
    );
    painter.text(
      `${massKilograms} kg, ${isStealth ? "stealth" : "seen by radar"}`,
      HINT.right,
      HINT.y,
      { size: 12, shade: "bright", align: "right" },
    );
    painter.text("RELEASE INHIBITED", HINT.right, 211, {
      size: 10,
      align: "right",
    });
  },
};
