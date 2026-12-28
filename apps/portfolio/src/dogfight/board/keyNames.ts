/** What a browser says is written on each key. */
export type LayoutMap = { get: (code: string) => string | undefined };

const NAMES: ReadonlyMap<string, string> = new Map([
  ["ArrowUp", "↑"],
  ["ArrowDown", "↓"],
  ["ArrowLeft", "←"],
  ["ArrowRight", "→"],
  ["ShiftLeft", "Left Shift"],
  ["ShiftRight", "Right Shift"],
  ["ControlLeft", "Left Ctrl"],
  ["ControlRight", "Right Ctrl"],
  ["AltLeft", "Left Alt"],
  ["AltRight", "Right Alt"],
  ["Mouse0", "Left click"],
  ["Mouse1", "Middle click"],
  ["Mouse2", "Right click"],
  ["WheelUp", "Wheel up"],
  ["WheelDown", "Wheel down"],
]);

/** What a key or a button is called, by the visitor's own layout if known. */
export const nameOfCode = (code: string, layout: LayoutMap | null): string => {
  const written = NAMES.get(code) ?? layout?.get(code)?.toUpperCase();

  if (written !== undefined && written.trim() !== "") return written;
  if (code.startsWith("Mouse")) return `Mouse ${Number(code.slice(5)) + 1}`;

  return code
    .replace(/^(?:Key|Digit)/, "")
    .replaceAll(/(?<=[a-z])(?=[A-Z\d])/g, " ");
};

type Keyboard = { getLayoutMap?: () => Promise<LayoutMap> };

let known: LayoutMap | null = null;

/** The visitor's own keyboard, once the browser has told of it. */
export const readLayout = (): LayoutMap | null => known;

/** Asks the browser what is written on the keys, where it tells. */
export const askLayout = async (): Promise<void> => {
  const { keyboard } = navigator as { keyboard?: Keyboard };

  try {
    known = (await keyboard?.getLayoutMap?.()) ?? null;
  } catch {
    // Refused: the keys are named as on an American keyboard
  }
};
