import type { Command } from "../input/bindings";

type CommandRow = { command: Command; name: string; controller: string };

/** Every command in the order it is read, and where a controller has it. */
export const commandRows: readonly CommandRow[] = [
  { command: "pitchUp", name: "Nose up", controller: "Left stick, back" },
  {
    command: "pitchDown",
    name: "Nose down",
    controller: "Left stick, forward",
  },
  { command: "rollLeft", name: "Roll left", controller: "Left stick" },
  { command: "rollRight", name: "Roll right", controller: "Left stick" },
  { command: "yawLeft", name: "Rudder left", controller: "Left shoulder" },
  { command: "yawRight", name: "Rudder right", controller: "Right shoulder" },
  {
    command: "throttleUp",
    name: "Throttle up, then reheat",
    controller: "Right trigger",
  },
  {
    command: "throttleDown",
    name: "Throttle down, then brake",
    controller: "Left trigger",
  },
  { command: "fire", name: "Gun", controller: "A or cross" },
  {
    command: "launch",
    name: "Missile, once locked",
    controller: "B or circle",
  },
  { command: "switchWeapon", name: "Other missile", controller: "Up" },
  { command: "releaseDecoy", name: "Flares", controller: "X or square" },
  { command: "releaseChaff", name: "Chaff", controller: "Down" },
  { command: "switchRadar", name: "Radar on or silent", controller: "Right" },
  {
    command: "toggleBrake",
    name: "Air brake",
    controller: "Press the left stick",
  },
  { command: "toggleMasterArm", name: "Master arm", controller: "" },
  {
    command: "lookAtFoe",
    name: "Look at the foe",
    controller: "Y or triangle",
  },
  {
    command: "centerLook",
    name: "Look ahead, as a double click",
    controller: "",
  },
  {
    command: "toggleLimiter",
    name: "Angle limiter off and on",
    controller: "Back or select",
  },
  { command: "lookLeft", name: "Look left", controller: "Right stick" },
  { command: "lookRight", name: "Look right", controller: "Right stick" },
  { command: "lookUp", name: "Look up", controller: "Right stick" },
  { command: "lookDown", name: "Look down", controller: "Right stick" },
  { command: "lookBehind", name: "Look behind", controller: "" },
  {
    command: "zoomIn",
    name: "Zoom in, while held",
    controller: "Press the right stick",
  },
  ...([1, 2, 3, 4, 5, 6] as const).map((place): CommandRow => ({
    command: `showPage${place}`,
    name: `Screen: tab ${place}`,
    controller: "",
  })),
  { command: "nextPage", name: "Screen: next tab", controller: "Left" },
  { command: "nextSmallPage", name: "Small screen: next", controller: "" },
  { command: "shorterRange", name: "Radar range, shorter", controller: "" },
  { command: "longerRange", name: "Radar range, longer", controller: "" },
  { command: "eject", name: "Eject, pressed twice", controller: "" },
  {
    command: "seeThrough",
    name: "Helmet: see through the jet",
    controller: "Up, held",
  },
  {
    command: "nightView",
    name: "Helmet: night view",
    controller: "Left, held",
  },
  {
    command: "thermalView",
    name: "Helmet: thermal view",
    controller: "Left, held twice",
  },
  {
    command: "helmetMarks",
    name: "Helmet: marks on tracks",
    controller: "Right, held",
  },
  {
    command: "watchMissile",
    name: "Watch your missile, and back",
    controller: "Y or triangle, held",
  },
  { command: "openMenu", name: "Menu, as Escape", controller: "Start" },
];

export const nameOfCommand = (command: Command): string =>
  commandRows.find((row) => row.command === command)!.name;
