import {
  type Control,
  button,
  type ControlId,
  type ControlPanel,
  knob,
} from "./controlRow";
import { leftPanels } from "./leftControls";
import { rightPanels } from "./rightControls";

export type {
  Control,
  ControlId,
  ControlKind,
  ControlPanel,
} from "./controlRow";

const display: ControlPanel = {
  id: "display",
  name: "Displays",
  controls: [
    button("menu", "Panel_C_01", "Menu"),
    button("navigation", "Panel_C_02", "Navigation"),
    button("weapons", "Panel_C_03", "Weapons"),
    button("systems", "Panel_C_04", "Systems"),
    knob("brightness", "Panel_C_01", "Display brightness"),
    knob("panel-volume", "Panel_C_02", "Radio volume"),
  ],
};

/**
 * Everything the pilot can touch but the screens, panel by panel in the order
 * the keyboard goes through them: ahead, the left side, the right side, then
 * the feet.
 */
export const panels: readonly ControlPanel[] = [
  display,
  ...leftPanels,
  ...rightPanels,
];

export const controls: readonly Control[] = panels.flatMap(
  (panel) => panel.controls,
);

const byId = new Map(controls.map((entry) => [entry.id, entry]));
const byNode = new Map(controls.map((entry) => [entry.node, entry]));
const guardByToggle = new Map(
  controls.flatMap(({ id, guards }) => (guards ? [[guards, id]] : [])),
);

export const controlNamed = (id: ControlId): Control => byId.get(id)!;
export const controlAt = (node: string): Control | undefined =>
  byNode.get(node);
const onLevers = new Set(
  panels
    .filter(({ id }) => id === "stick" || id === "throttle")
    .flatMap((panel) => panel.controls.map(({ id }) => id)),
);

/**
 * Whether it is the stick, the throttle, or a button on one of them. A hand has
 * its own controller for those, and presses none of them by what it touches.
 */
export const isOnLever = (id: ControlId): boolean => onLevers.has(id);
/** The guard over a switch, or null for one that has none. */
export const guardOver = (id: ControlId): ControlId | null =>
  guardByToggle.get(id) ?? null;
