/** What can be put on a key, a mouse's button or its wheel. */
export const commands = [
  "pitchUp",
  "pitchDown",
  "rollLeft",
  "rollRight",
  "yawLeft",
  "yawRight",
  "throttleUp",
  "throttleDown",
  "fire",
  "launch",
  "switchWeapon",
  "releaseDecoy",
  "releaseChaff",
  "switchRadar",
  "toggleBrake",
  "toggleMasterArm",
  "lookAtFoe",
  "centerLook",
  "toggleLimiter",
  "lookLeft",
  "lookRight",
  "lookUp",
  "lookDown",
  "lookBehind",
  "zoomIn",
  "showPage1",
  "showPage2",
  "showPage3",
  "showPage4",
  "showPage5",
  "showPage6",
  "nextPage",
  "nextSmallPage",
  "shorterRange",
  "longerRange",
  "eject",
  "seeThrough",
  "nightView",
  "helmetMarks",
  "watchMissile",
  "openMenu",
] as const;

export type Command = (typeof commands)[number];

/**
 * What each command is on: a key by its place, as `KeyboardEvent.code` has it,
 * `Mouse0` for a button by its number, `WheelUp` or `WheelDown`.
 */
export type Bindings = Readonly<Record<Command, readonly string[]>>;

/** As many as a command can be on. */
export const MOST_CODES = 3;

/**
 * Places, not letters: WASD is ZQSD on a French keyboard. The stick's own way
 * up: down pulls.
 */
export const defaultBindings: Bindings = {
  pitchUp: ["KeyS", "ArrowDown"],
  pitchDown: ["KeyW", "ArrowUp"],
  rollLeft: ["KeyA", "ArrowLeft"],
  rollRight: ["KeyD", "ArrowRight"],
  yawLeft: ["KeyQ"],
  yawRight: ["KeyE"],
  throttleUp: ["ShiftLeft", "KeyR"],
  throttleDown: ["KeyF"],
  fire: ["Space"],
  launch: ["Enter", "KeyC"],
  switchWeapon: ["KeyZ"],
  releaseDecoy: ["KeyX"],
  releaseChaff: ["KeyG"],
  switchRadar: ["KeyT"],
  toggleBrake: ["KeyH"],
  toggleMasterArm: ["KeyM"],
  lookAtFoe: ["KeyV"],
  centerLook: ["KeyB"],
  toggleLimiter: ["KeyL"],
  lookLeft: ["Numpad4"],
  lookRight: ["Numpad6"],
  lookUp: ["Numpad8"],
  lookDown: ["Numpad2"],
  lookBehind: ["KeyY", "Numpad5"],
  zoomIn: ["Mouse2", "KeyK"],
  showPage1: ["Digit1"],
  showPage2: ["Digit2"],
  showPage3: ["Digit3"],
  showPage4: ["Digit4"],
  showPage5: ["Digit5"],
  showPage6: ["Digit6"],
  nextPage: ["Digit7"],
  nextSmallPage: ["Digit8"],
  shorterRange: ["Minus", "NumpadSubtract"],
  longerRange: ["Equal", "NumpadAdd"],
  eject: ["KeyJ"],
  seeThrough: ["KeyU"],
  nightView: ["KeyN"],
  helmetMarks: ["KeyI"],
  watchMissile: ["KeyO"],
  openMenu: [],
};

/** Always opens the menu, for there to be a way to it whatever is changed. */
export const MENU_KEY = "Escape";

/**
 * Kept for the system and the Tab that goes through the menus. While a Mac's
 * command key is down, no other key says that it is let go of.
 */
const RESERVED = /^(?:Escape|Tab|Meta|OS|ContextMenu|$)/;

export const canBind = (code: string): boolean => !RESERVED.test(code);

export const commandOn = (bindings: Bindings, code: string): Command | null =>
  commands.find((command) => bindings[command].includes(code)) ?? null;

/**
 * Puts a command on a key, in the place of another of its keys or after them.
 * Whatever was on that key before is taken off it.
 */
export const bind = (
  bindings: Bindings,
  command: Command,
  { code, place }: { code: string; place: number },
): Bindings => {
  if (!canBind(code)) return bindings;

  const owner = commandOn(bindings, code);
  const freed =
    owner !== null && owner !== command
      ? {
          ...bindings,
          [owner]: bindings[owner].filter((other) => other !== code),
        }
      : bindings;
  const codes = [...freed[command]];

  codes[Math.min(place, codes.length)] = code;

  return {
    ...freed,
    [command]: [...new Set(codes)].slice(0, MOST_CODES),
  };
};

export const unbind = (
  bindings: Bindings,
  command: Command,
  code: string,
): Bindings => ({
  ...bindings,
  [command]: bindings[command].filter((other) => other !== code),
});
