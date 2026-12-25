/** How a control is moved, and so what a press or a drag does to it. */
export type ControlKind =
  | "button"
  | "guard"
  | "toggle"
  | "knob"
  | "lever"
  | "stick"
  | "throttle"
  | "pedal"
  | "handle";

/** What each control answers to. */
export type ControlId =
  | "menu"
  | "navigation"
  | "weapons"
  | "systems"
  | "brightness"
  | "panel-volume"
  | "gear"
  | "battery"
  | "external-power"
  | "first-engine"
  | "second-engine"
  | "engine-guard"
  | "engine-master"
  | "fuel-guard"
  | "fuel-dump"
  | "jettison-guard"
  | "jettison"
  | "arm-guard"
  | "master-arm"
  | "first-volume"
  | "second-volume"
  | "auxiliary-power"
  | "engine-start"
  | "all-lights"
  | "oxygen"
  | "air-conditioning"
  | "radar"
  | "throttle"
  | "air-brake"
  | "cursor"
  | "stick"
  | "trigger"
  | "release"
  | "trim"
  | "left-pedal"
  | "right-pedal"
  | "canopy"
  | "eject";

export type Control = {
  id: ControlId;
  /** Its node in the jet's models */
  node: string;
  label: string;
  kind: ControlKind;
  /** The switch under a guard, which cannot be reached while it is shut */
  guards?: ControlId;
  /** Out of the pilot's sight: only the keyboard finds it */
  isOutOfSight?: boolean;
};

const control = (
  id: ControlId,
  node: string,
  label: string,
  kind: ControlKind,
): Control => ({ id, node: `CTRL_${node}`, label, kind });

const guard = (
  id: ControlId,
  node: string,
  label: string,
  guards: ControlId,
): Control => ({
  ...control(id, `Guard_${node}`, label, "guard"),
  guards,
});

/**
 * Everything the pilot can touch but the screens, in the order the keyboard
 * goes through it: ahead, the left side, the right side, then the feet.
 */
export const controls: readonly Control[] = [
  control("menu", "Btn_Panel_C_01", "Menu", "button"),
  control("navigation", "Btn_Panel_C_02", "Navigation", "button"),
  control("weapons", "Btn_Panel_C_03", "Weapons", "button"),
  control("systems", "Btn_Panel_C_04", "Systems", "button"),
  control("brightness", "Knob_Panel_C_01", "Display brightness", "knob"),
  control("panel-volume", "Knob_Panel_C_02", "Radio volume", "knob"),
  control("gear", "Lever_Gear_L", "Landing gear", "lever"),
  control("battery", "Toggle_Battery_L", "Battery", "toggle"),
  control(
    "external-power",
    "Toggle_ExternalPower_L",
    "External power",
    "toggle",
  ),
  guard("engine-guard", "Console_L_03", "Engine master guard", "engine-master"),
  control("engine-master", "Toggle_Console_L_03", "Engine master", "toggle"),
  control("first-engine", "Toggle_Engine_01_L", "Engine 1", "toggle"),
  control("second-engine", "Toggle_Engine_02_L", "Engine 2", "toggle"),
  guard("fuel-guard", "Console_L_02", "Fuel dump guard", "fuel-dump"),
  control("fuel-dump", "Toggle_Console_L_02", "Fuel dump", "toggle"),
  guard("jettison-guard", "Console_L_01", "Jettison guard", "jettison"),
  control("jettison", "Toggle_Console_L_01", "Emergency jettison", "toggle"),
  control("throttle", "Throttle_C", "Throttle", "throttle"),
  control("air-brake", "Btn_Throttle_01", "Air brake", "button"),
  control("cursor", "Hat_Throttle_01", "Screen cursor", "button"),
  control("auxiliary-power", "Btn_Console_L_01", "Auxiliary power", "button"),
  control(
    "engine-start",
    "Btn_Console_L_02",
    "Automatic engine start",
    "button",
  ),
  control("all-lights", "Btn_Console_L_03", "Outside lights", "button"),
  guard("arm-guard", "MasterArm_R", "Master arm guard", "master-arm"),
  control("master-arm", "Toggle_MasterArm_R", "Master arm", "toggle"),
  control("first-volume", "Knob_Console_R_01", "Radio 1 volume", "knob"),
  control("second-volume", "Knob_Console_R_02", "Radio 2 volume", "knob"),
  control("stick", "Stick_Pitch", "Stick", "stick"),
  control("trigger", "Trigger_Stick_01", "Trigger", "button"),
  control("release", "Btn_Stick_01", "Weapon release", "button"),
  control("trim", "Hat_Stick_01", "Trim", "button"),
  control("oxygen", "Btn_Console_R_01", "Oxygen", "button"),
  control("air-conditioning", "Btn_Console_R_02", "Air conditioning", "button"),
  control("radar", "Btn_Console_R_03", "Radar", "button"),
  control("canopy", "Handle_Canopy_R", "Canopy handle", "lever"),
  control("eject", "Handle_Eject_C", "Eject", "handle"),
  {
    ...control("left-pedal", "Pedal_L", "Left pedal", "pedal"),
    isOutOfSight: true,
  },
  {
    ...control("right-pedal", "Pedal_R", "Right pedal", "pedal"),
    isOutOfSight: true,
  },
];

const byId = new Map(controls.map((entry) => [entry.id, entry]));
const byNode = new Map(controls.map((entry) => [entry.node, entry]));
const guardByToggle = new Map(
  controls.flatMap(({ id, guards }) => (guards ? [[guards, id]] : [])),
);

export const controlNamed = (id: ControlId): Control => byId.get(id)!;
export const controlAt = (node: string): Control | undefined =>
  byNode.get(node);
/** The guard over a switch, or null for one that has none. */
export const guardOver = (id: ControlId): ControlId | null =>
  guardByToggle.get(id) ?? null;
