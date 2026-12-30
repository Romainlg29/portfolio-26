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
  "putOutFire",
  "switchRadar",
  "toggleBrake",
  "toggleGear",
  "toggleMasterArm",
  "lock",
  "nextTarget",
  "nearestTarget",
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
  "splitScreen",
  "nextPane",
  "nextSmallPage",
  "shorterRange",
  "longerRange",
  "eject",
  "seeThrough",
  "nightView",
  "thermalView",
  "helmetMarks",
  "watchMissile",
  "openMenu",
] as const;

export type Command = (typeof commands)[number];

/**
 * What each command is on: a key by its place, as `KeyboardEvent.code` has it,
 * `Mouse0` for a button by its number, `WheelUp` or `WheelDown`. What is held
 * with it stands before it: `Alt+KeyX`, and `Long+Alt+KeyX` is the same, kept
 * down for a moment. Several commands can be on one press, which then does them
 * all.
 */
export type Bindings = Readonly<Record<Command, readonly string[]>>;

/** What can be held with a press, in the order it is written. */
export const modifiers = ["Control", "Alt", "Shift"] as const;

export type Modifier = (typeof modifiers)[number];

/** What a long press is written with, before all else. */
const LONG = "Long+";

export const isLongPress = (press: string): boolean => press.startsWith(LONG);

/** The same press, short. */
export const shortOf = (press: string): string =>
  isLongPress(press) ? press.slice(LONG.length) : press;

/** The same press, long. A notch of the wheel is over at once: it has none. */
export const longOf = (press: string): string =>
  canBeLong(press) ? `${LONG}${shortOf(press)}` : press;

export const canBeLong = (press: string): boolean => !press.includes("Wheel");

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
  putOutFire: ["Backspace"],
  switchRadar: ["KeyT"],
  toggleBrake: ["KeyH"],
  toggleGear: ["Alt+KeyG", "Semicolon"],
  toggleMasterArm: ["KeyM"],
  lock: ["KeyP", "Mouse1"],
  // The first is under the right hand, the other beside the 1 under the left
  nextTarget: ["Comma", "Backquote"],
  nearestTarget: ["Long+Comma", "Long+Backquote"],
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
  splitScreen: ["Digit9"],
  nextPane: ["Digit0"],
  nextSmallPage: ["Digit8"],
  shorterRange: ["Minus", "NumpadSubtract"],
  longerRange: ["Equal", "NumpadAdd"],
  eject: ["KeyJ"],
  seeThrough: ["KeyU"],
  nightView: ["KeyN"],
  thermalView: ["Alt+KeyN"],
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

/** Which modifier a key is, on either side of the keyboard. */
export const modifierOf = (code: string): Modifier | null =>
  modifiers.find((modifier) => code.startsWith(modifier)) ?? null;

/** A press as it is written: `Alt+KeyX`. */
export const writePress = (code: string, held: ReadonlySet<Modifier>): string =>
  [...modifiers.filter((modifier) => held.has(modifier)), code].join("+");

/** The key, the button or the wheel of a press, long or not, and what is held with it. */
export const readPress = (
  press: string,
): { code: string; held: ReadonlySet<Modifier> } => {
  const parts = shortOf(press).split("+");

  return {
    code: parts.at(-1)!,
    held: new Set(
      modifiers.filter((modifier) => parts.slice(0, -1).includes(modifier)),
    ),
  };
};

export const canBind = (press: string): boolean => {
  const { code, held } = readPress(press);

  return (
    !RESERVED.test(code) &&
    writePress(code, held) === shortOf(press) &&
    (!isLongPress(press) || canBeLong(press)) &&
    (held.size === 0 || modifierOf(code) === null)
  );
};

export const commandsOn = (
  bindings: Bindings,
  press: string,
): readonly Command[] =>
  commands.filter((command) => bindings[command].includes(press));

/** Whether a modifier is the pilot's: on its own, or held with another key. */
export const isModifierUsed = (
  bindings: Bindings,
  modifier: Modifier,
): boolean =>
  commands.some((command) =>
    bindings[command].some((press) => {
      const { code, held } = readPress(press);

      return modifierOf(code) === modifier || held.has(modifier);
    }),
  );

/**
 * Which of the presses that are bound a key makes, by what is held with it: the
 * one that asks for the most of that. So Shift can work the throttle and the
 * other keys still fly, and Alt and X is not X as well. It is written as a short
 * one: how long it lasts is not known yet.
 */
export const pressMade = (
  bindings: Bindings,
  code: string,
  held: ReadonlySet<Modifier>,
): string | null => {
  let made: string | null = null;
  let most = -1;

  for (const press of commands.flatMap((command) => bindings[command])) {
    const wanted = readPress(press);

    if (
      wanted.code === code &&
      wanted.held.size > most &&
      [...wanted.held].every((modifier) => held.has(modifier))
    ) {
      made = shortOf(press);
      most = wanted.held.size;
    }
  }

  return made;
};

/**
 * Puts a command on a press, in the place of another of its own or after them.
 * What was on that press before stays on it.
 */
export const bind = (
  bindings: Bindings,
  command: Command,
  { code: press, place }: { code: string; place: number },
): Bindings => {
  if (!canBind(press)) return bindings;

  const presses = [...bindings[command]];

  presses[Math.min(place, presses.length)] = press;

  return {
    ...bindings,
    [command]: [...new Set(presses)].slice(0, MOST_CODES),
  };
};

export const unbind = (
  bindings: Bindings,
  command: Command,
  press: string,
): Bindings => ({
  ...bindings,
  [command]: bindings[command].filter((other) => other !== press),
});
