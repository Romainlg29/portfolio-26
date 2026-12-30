import type { Command } from "../input/bindings";

/** What the commands are for, each kind a page of its own. */
export const sections = [
  "flying",
  "jet",
  "fighting",
  "view",
  "utility",
] as const;

export type Section = (typeof sections)[number];

export const SECTION_NAMES: Readonly<Record<Section, string>> = {
  flying: "Flying",
  jet: "Jet",
  fighting: "Fighting",
  view: "View",
  utility: "Utility",
};

type CommandRow = {
  section: Section;
  command: Command;
  name: string;
  controller: string;
};

/** Every command in the order it is read, and where a controller has it. */
export const commandRows: readonly CommandRow[] = [
  {
    section: "flying",
    command: "pitchUp",
    name: "Nose up",
    controller: "Left stick, back",
  },
  {
    section: "flying",
    command: "pitchDown",
    name: "Nose down",
    controller: "Left stick, forward",
  },
  {
    section: "flying",
    command: "rollLeft",
    name: "Roll left",
    controller: "Left stick",
  },
  {
    section: "flying",
    command: "rollRight",
    name: "Roll right",
    controller: "Left stick",
  },
  {
    section: "flying",
    command: "yawLeft",
    name: "Rudder left",
    controller: "Left shoulder",
  },
  {
    section: "flying",
    command: "yawRight",
    name: "Rudder right",
    controller: "Right shoulder",
  },
  {
    section: "flying",
    command: "throttleUp",
    name: "Throttle up",
    controller: "Right trigger",
  },
  {
    section: "flying",
    command: "throttleDown",
    name: "Throttle down",
    controller: "Left trigger",
  },
  {
    section: "jet",
    command: "toggleBrake",
    name: "Air brake",
    controller: "Press the left stick",
  },
  {
    section: "jet",
    command: "toggleGear",
    name: "Landing gear",
    controller: "Hold the pad's down",
  },
  {
    section: "jet",
    command: "toggleLimiter",
    name: "AoA limiter",
    controller: "Back or select",
  },
  {
    section: "jet",
    command: "putOutFire",
    name: "Put out engine fire",
    controller: "Back or select, held",
  },
  { section: "jet", command: "eject", name: "Eject, twice", controller: "" },
  {
    section: "fighting",
    command: "fire",
    name: "Gun",
    controller: "A or cross",
  },
  {
    section: "fighting",
    command: "launch",
    name: "Missile",
    controller: "B or circle",
  },
  {
    section: "fighting",
    command: "switchWeapon",
    name: "Other missile",
    controller: "Up",
  },
  {
    section: "fighting",
    command: "lock",
    name: "Lock",
    controller: "Right stick, a tap",
  },
  {
    section: "fighting",
    command: "nextTarget",
    name: "Next target",
    controller: "Left",
  },
  {
    section: "fighting",
    command: "nearestTarget",
    name: "Nearest target",
    controller: "",
  },
  {
    section: "fighting",
    command: "watchMissile",
    name: "Watch missile",
    controller: "Y or triangle, held",
  },
  {
    section: "fighting",
    command: "releaseDecoy",
    name: "Flares",
    controller: "X or square",
  },
  {
    section: "fighting",
    command: "releaseChaff",
    name: "Chaff",
    controller: "Down",
  },
  {
    section: "fighting",
    command: "toggleMasterArm",
    name: "Master arm",
    controller: "",
  },
  {
    section: "fighting",
    command: "switchRadar",
    name: "Radar",
    controller: "Right",
  },
  {
    section: "fighting",
    command: "lookAtFoe",
    name: "Look at foe",
    controller: "Y or triangle",
  },
  {
    section: "view",
    command: "centerLook",
    name: "Look ahead",
    controller: "",
  },
  {
    section: "view",
    command: "lookBehind",
    name: "Look behind",
    controller: "",
  },
  {
    section: "view",
    command: "lookLeft",
    name: "Look left",
    controller: "Right stick",
  },
  {
    section: "view",
    command: "lookRight",
    name: "Look right",
    controller: "Right stick",
  },
  {
    section: "view",
    command: "lookUp",
    name: "Look up",
    controller: "Right stick",
  },
  {
    section: "view",
    command: "lookDown",
    name: "Look down",
    controller: "Right stick",
  },
  {
    section: "view",
    command: "zoomIn",
    name: "Zoom in",
    controller: "Press the right stick",
  },
  {
    section: "view",
    command: "seeThrough",
    name: "DAS view",
    controller: "Up, held",
  },
  {
    section: "view",
    command: "nightView",
    name: "Night vision",
    controller: "Left, held",
  },
  {
    section: "view",
    command: "thermalView",
    name: "Thermal view",
    controller: "Left, held twice",
  },
  {
    section: "view",
    command: "helmetMarks",
    name: "Helmet symbology",
    controller: "Right, held",
  },
  {
    section: "view",
    command: "nextSmallPage",
    name: "Small screen",
    controller: "",
  },
  ...([1, 2, 3, 4, 5, 6] as const).map((place): CommandRow => ({
    section: "utility",
    command: `showPage${place}`,
    name: `Screen tab ${place}`,
    controller: "",
  })),
  {
    section: "utility",
    command: "nextPage",
    name: "Next tab",
    controller: "Start, held",
  },
  {
    section: "utility",
    command: "splitScreen",
    name: "Split screen",
    controller: "",
  },
  {
    section: "utility",
    command: "nextPane",
    name: "Next screen part",
    controller: "",
  },
  {
    section: "utility",
    command: "shorterRange",
    name: "Range shorter",
    controller: "",
  },
  {
    section: "utility",
    command: "longerRange",
    name: "Range longer",
    controller: "",
  },
  {
    section: "utility",
    command: "openMenu",
    name: "Menu",
    controller: "Start",
  },
];

export const nameOfCommand = (command: Command): string =>
  commandRows.find((row) => row.command === command)!.name;
