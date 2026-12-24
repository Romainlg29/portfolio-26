const NODE = /^KEY_(\w+)$/;

/** The `KeyboardEvent.code` a node of the desk's model stands for. */
export const codeOfNode = (name: string): string | null =>
  NODE.exec(name)?.[1] ?? null;

const NAMED = new Map([
  ["Space", " "],
  ["Minus", "-"],
  ["Period", "."],
  ["Slash", "/"],
  ["Quote", "'"],
  ["Comma", ","],
]);

/** The `key` a code types, for a key pressed on the desk rather than for real. */
export const keyOfCode = (
  code: string,
  layout: KeyLayout = "qwerty",
): string => {
  const moved = layout === "azerty" ? AZERTY.get(code) : undefined;

  if (moved !== undefined) return moved;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^(?:Digit|Numpad)\d$/.test(code)) return code.at(-1)!;
  if (code === "NumpadEnter") return "Enter";

  return NAMED.get(code) ?? code;
};

/** The letters AZERTY has elsewhere, by where QWERTY has them. */
const AZERTY = new Map([
  ["KeyQ", "a"],
  ["KeyA", "q"],
  ["KeyW", "z"],
  ["KeyZ", "w"],
  ["Semicolon", "m"],
  ["KeyM", ","],
  ["Comma", ";"],
  ["Period", ":"],
  ["Slash", "!"],
]);

export type KeyLayout = "qwerty" | "azerty";

type KeyboardNavigator = {
  keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> };
};

/**
 * The layout of the visitor's own keyboard, for the desk's to wear the same.
 * Where the browser does not say, French is taken for AZERTY.
 */
export const findLayout = async (): Promise<KeyLayout> => {
  const { keyboard } = navigator as KeyboardNavigator;
  const layout = await keyboard?.getLayoutMap?.().catch(() => null);
  const isAzerty = layout
    ? layout.get("KeyQ") === "a"
    : navigator.language === "fr" || navigator.language === "fr-FR";

  return isAzerty ? "azerty" : "qwerty";
};
