/** What a button of a headset's controller can do, and what that is called. */
export const wornActions = {
  fire: "Fire, launch",
  launch: "Launch missile",
  nextArm: "Gun, radar, heat",
  showMissile: "Watch the missile",
  lock: "Lock, or drop it",
  nextTarget: "Next target",
  nearestTarget: "Nearest target",
  releaseDecoy: "Flares",
  releaseChaff: "Chaff",
  switchRadar: "Radar",
  pickOnScreen: "Pick on screen",
  toggleBrake: "Air brake",
  toggleGear: "Landing gear",
  toggleLimiter: "AoA limiter",
  putOutFire: "Put out engine fire",
  centerLook: "Centre the view",
  nextCamera: "Night, then thermal",
  nightView: "Night vision",
  thermalView: "Thermal view",
  seeThrough: "DAS view",
  helmetMarks: "Helmet symbology",
  openMenu: "Menu",
} as const;

export type WornAction = keyof typeof wornActions;

export const wornActionIds = Object.keys(wornActions) as readonly WornAction[];

export const isWornAction = (word: unknown): word is WornAction =>
  typeof word === "string" && Object.hasOwn(wornActions, word);

export const wornSides = ["left", "right"] as const;

export type WornSide = (typeof wornSides)[number];

export const wornParts = ["trigger", "lower", "upper", "stick"] as const;

export type WornPart = (typeof wornParts)[number];
export type WornButton = `${WornSide}-${WornPart}`;

/** A button does one thing as it is tapped, and another as it is held. */
export const wornWays = ["tap", "held"] as const;

export type WornWay = (typeof wornWays)[number];
export type WornPress = Readonly<{ button: WornButton; way: WornWay }>;
/** What a press does: nothing, one thing, or two at once. */
export type Deeds = readonly WornAction[];
export type ButtonDeeds = Readonly<Record<WornWay, Deeds>>;

/** As many as one press can do. */
export const MOST_DEEDS = 2;

/**
 * What the buttons do for a hand that grips the stick, or the throttle. Only the
 * thumbsticks do theirs for any hand. The gun is always on exactly one button, which
 * does nothing else by being held: it fires for as long as that is.
 */
export type WornBindings = Readonly<Record<WornButton, ButtonDeeds>>;

export const wornButtons: readonly WornButton[] = wornSides.flatMap((side) =>
  wornParts.map((part): WornButton => `${side}-${part}`),
);

export const wornPresses: readonly WornPress[] = wornButtons.flatMap((button) =>
  wornWays.map((way) => ({ button, way })),
);

export const defaultWornBindings: WornBindings = {
  "left-trigger": { tap: ["releaseDecoy"], held: ["releaseChaff"] },
  "left-lower": { tap: ["toggleBrake"], held: ["toggleLimiter"] },
  "left-upper": { tap: ["switchRadar"], held: ["seeThrough"] },
  "left-stick": { tap: ["pickOnScreen"], held: ["helmetMarks"] },
  "right-trigger": { tap: ["fire"], held: [] },
  "right-lower": { tap: ["nextArm"], held: ["showMissile"] },
  "right-upper": { tap: ["lock"], held: ["nextTarget"] },
  "right-stick": { tap: ["centerLook"], held: ["nextCamera"] },
};

const PART_NAMES: Readonly<Record<WornSide, Record<WornPart, string>>> = {
  left: { trigger: "Trigger", lower: "X", upper: "Y", stick: "Stick" },
  right: { trigger: "Trigger", lower: "A", upper: "B", stick: "Stick" },
};

export const sideOf = (button: WornButton): WornSide =>
  button.startsWith("left") ? "left" : "right";

export const partOf = (button: WornButton): WornPart =>
  wornParts.find((part) => button.endsWith(part))!;

/** A thumbstick is pushed to fly, so it is to be said that it is pressed. */
const wordsOf = ({ button, way }: WornPress): string => {
  if (way === "held") return ", held";

  return partOf(button) === "stick" ? " pressed" : "";
};

/** "A", or "Trigger, held": for where it is plain which hand is meant. */
export const nameOnHand = (press: WornPress): string => {
  const { button } = press;

  return `${PART_NAMES[sideOf(button)][partOf(button)]}${wordsOf(press)}`;
};

/** "Right A", or "Left trigger, held". */
export const nameOfPress = (press: WornPress): string => {
  const side = sideOf(press.button) === "left" ? "Left" : "Right";
  const isLetter = ["lower", "upper"].includes(partOf(press.button));
  const name = nameOnHand(press);

  return `${side} ${isLetter ? name : name.toLowerCase()}`;
};

export const pressesOf = (
  bindings: WornBindings,
  action: WornAction,
): readonly WornPress[] =>
  wornPresses.filter(({ button, way }) =>
    bindings[button][way].includes(action),
  );

/** Whether a button fires the gun for as long as it is held. */
export const hasGun = (bindings: WornBindings, button: WornButton): boolean =>
  bindings[button].tap.includes("fire");

/** Whether the gun can be fired, and nothing else begins as it goes on. */
export const isFlyable = (bindings: WornBindings): boolean => {
  const [press, ...others] = pressesOf(bindings, "fire");

  return (
    press?.way === "tap" &&
    others.length === 0 &&
    bindings[press.button].held.length === 0
  );
};

const set = (
  bindings: WornBindings,
  { button, way }: WornPress,
  deeds: Deeds,
): WornBindings => ({
  ...bindings,
  [button]: { ...bindings[button], [way]: deeds },
});

const without = (deeds: Deeds, action: WornAction): Deeds =>
  deeds.filter((other) => other !== action);

/** Has no button do it, for it to be put on another. */
const takeOut = (bindings: WornBindings, action: WornAction): WornBindings => {
  let left = bindings;

  for (const press of pressesOf(bindings, action)) {
    left = set(left, press, without(left[press.button][press.way], action));
  }

  return left;
};

/** Takes an action off its button. The gun stays: a jet has to have one. */
export const takeOff = (
  bindings: WornBindings,
  action: WornAction,
): WornBindings => (action === "fire" ? bindings : takeOut(bindings, action));

/**
 * Whether a press may do an action, whatever else it does. The gun is only for a
 * tap, and nothing is held for on its button.
 */
export const canPut = (
  bindings: WornBindings,
  { button, way }: WornPress,
  action: WornAction,
): boolean => {
  if (way === "tap") return true;

  return action !== "fire" && !hasGun(bindings, button);
};

/** What a press does beside an action. */
export const othersOn = (
  bindings: WornBindings,
  { button, way }: WornPress,
  action: WornAction,
): Deeds => without(bindings[button][way], action);

/** Whether a press has room for an action beside what it does. */
export const canShare = (
  bindings: WornBindings,
  press: WornPress,
  action: WornAction,
): boolean =>
  canPut(bindings, press, action) &&
  othersOn(bindings, press, action).length < MOST_DEEDS;

/**
 * Has a press do an action beside what it does already. The gun leaves its old
 * button free to be held for something, and takes that from its new one.
 */
export const share = (
  bindings: WornBindings,
  press: WornPress,
  action: WornAction,
): WornBindings => {
  if (!canShare(bindings, press, action)) return bindings;

  const { button, way } = press;
  const [from] = pressesOf(bindings, action);
  const left = takeOut(bindings, action);
  const put = set(left, press, [...left[button][way], action]);

  if (action !== "fire" || !from || from.button === button) return put;

  return set(
    set(put, { button: from.button, way: "held" }, put[button].held),
    { button, way: "held" },
    [],
  );
};

/** Has two buttons do all that the other did. */
const swapButtons = (
  bindings: WornBindings,
  one: WornButton,
  other: WornButton,
): WornBindings => ({
  ...bindings,
  [one]: bindings[other],
  [other]: bindings[one],
});

/** Whether what a press does can go to where an action comes from. */
export const canSwap = (
  bindings: WornBindings,
  press: WornPress,
  action: WornAction,
): boolean =>
  canPut(bindings, press, action) &&
  // The gun has to have somewhere to go
  (!bindings[press.button][press.way].includes("fire") ||
    pressesOf(bindings, action).length > 0);

/**
 * Has a press do an action alone, and what it did go to where that comes from. The
 * gun changes places with the whole of a button.
 */
export const swap = (
  bindings: WornBindings,
  press: WornPress,
  action: WornAction,
): WornBindings => {
  const { button, way } = press;
  const before = bindings[button][way];
  const [from] = pressesOf(bindings, action);

  if (before.includes(action) || !canSwap(bindings, press, action)) {
    return bindings;
  }
  if (from === undefined) return set(bindings, press, [action]);
  if (before.includes("fire") || action === "fire") {
    const swapped = swapButtons(bindings, button, from.button);

    // One that was held comes to be tapped, and what was tapped is held
    return swap(swapped, press, action);
  }

  const beside = without(bindings[from.button][from.way], action);
  // What it shared its button with goes along, where there is no room for all
  const goesAlong = beside.length + before.length > MOST_DEEDS;

  return set(
    set(takeOut(bindings, action), press, [
      action,
      ...(goesAlong ? beside : []),
    ]),
    from,
    [...(goesAlong ? [] : beside), ...before],
  );
};
