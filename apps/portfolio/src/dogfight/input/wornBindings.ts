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
export type ButtonDeeds = Readonly<Record<WornWay, WornAction | null>>;

/**
 * What the buttons do for a hand that grips the stick, or the throttle. Only the
 * thumbsticks do theirs for any hand. The gun is always on exactly one button, which
 * does nothing else: it fires for as long as that is held.
 */
export type WornBindings = Readonly<Record<WornButton, ButtonDeeds>>;

export const wornButtons: readonly WornButton[] = wornSides.flatMap((side) =>
  wornParts.map((part): WornButton => `${side}-${part}`),
);

export const wornPresses: readonly WornPress[] = wornButtons.flatMap((button) =>
  wornWays.map((way) => ({ button, way })),
);

export const defaultWornBindings: WornBindings = {
  "left-trigger": { tap: "releaseDecoy", held: "releaseChaff" },
  "left-lower": { tap: "toggleBrake", held: "toggleLimiter" },
  "left-upper": { tap: "switchRadar", held: "seeThrough" },
  "left-stick": { tap: "pickOnScreen", held: "helmetMarks" },
  "right-trigger": { tap: "fire", held: null },
  "right-lower": { tap: "nextArm", held: "showMissile" },
  "right-upper": { tap: "lock", held: "nextTarget" },
  "right-stick": { tap: "centerLook", held: "nextCamera" },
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
  wornPresses.filter(({ button, way }) => bindings[button][way] === action);

/** Whether the gun can be fired, and nothing else happens as it is. */
export const isFlyable = (bindings: WornBindings): boolean => {
  const [press, ...others] = pressesOf(bindings, "fire");

  return (
    press?.way === "tap" &&
    others.length === 0 &&
    bindings[press.button].held === null
  );
};

const set = (
  bindings: WornBindings,
  { button, way }: WornPress,
  action: WornAction | null,
): WornBindings => ({
  ...bindings,
  [button]: { ...bindings[button], [way]: action },
});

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

/**
 * Whether an action can be put on a press. The gun is only for a tap, and gives
 * its own button up for nothing but what another one does.
 */
export const canPut = (
  bindings: WornBindings,
  { button, way }: WornPress,
  action: WornAction | null,
): boolean => {
  if (bindings[button].tap === "fire") {
    return (
      way === "tap" &&
      action !== null &&
      (action === "fire" || pressesOf(bindings, action).length > 0)
    );
  }

  return action !== "fire" || way === "tap";
};

/**
 * Puts an action on a press. What was there goes to where the action comes from,
 * so that nothing is lost, unless another press does that too. The gun changes
 * places with the whole of a button.
 */
export const putOn = (
  bindings: WornBindings,
  press: WornPress,
  action: WornAction | null,
): WornBindings => {
  const { button, way } = press;
  const before = bindings[button][way];

  if (before === action || !canPut(bindings, press, action)) return bindings;
  if (action === null) return set(bindings, press, null);

  const [from] = pressesOf(bindings, action);

  if (from === undefined) return set(bindings, press, action);
  if (before === "fire" || action === "fire") {
    const swapped = swapButtons(bindings, button, from.button);

    // One that was held comes to be tapped, and what was tapped is held
    return putOn(swapped, press, action);
  }

  const put = set(bindings, press, action);
  const isLost = before !== null && pressesOf(put, before).length === 0;

  return set(put, from, isLost ? before : null);
};
