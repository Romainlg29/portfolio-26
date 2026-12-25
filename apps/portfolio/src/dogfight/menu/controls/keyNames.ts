import { useEffect, useState } from "react";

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

/** The visitor's own keyboard, where the browser tells of it. */
export const useLayout = (): LayoutMap | null => {
  const [layout, setLayout] = useState<LayoutMap | null>(null);

  useEffect(() => {
    const { keyboard } = navigator as {
      keyboard?: { getLayoutMap?: () => Promise<LayoutMap> };
    };

    void keyboard?.getLayoutMap?.().then(setLayout, () => {
      // Refused: the keys are named as on an American keyboard
    });
  }, []);

  return layout;
};
