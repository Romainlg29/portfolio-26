import type { Command } from "../../input/bindings";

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
  { command: "releaseChaff", name: "Chaff", controller: "" },
  { command: "switchRadar", name: "Radar on or silent", controller: "" },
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
  { command: "openMenu", name: "Menu, as Escape", controller: "Start" },
];

export const nameOfCommand = (command: Command): string =>
  commandRows.find((row) => row.command === command)!.name;
