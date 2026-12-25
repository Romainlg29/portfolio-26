import type { MenuKey, MenuPage } from "./pages";

export const MENU_SIZE = { width: 1200, height: 900 } as const;

/** Where a key is on the panel, in its pixels. */
export type KeyBox = {
  readonly key: MenuKey;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

const MARGIN = 64;
const KEY_HEIGHT = 92;
const GAP = 20;
const LINE_HEIGHT = 44;
const FONT = 'B612, "Helvetica Neue", Arial, sans-serif';
/** The page's own colours: `dogfight.css`. */
const inks = {
  bright: "#f1f3f5",
  body: "#b3b7bc",
  dim: "#83888e",
  line: "#6a7076",
  lit: "#3d444b",
  screen: "rgb(5, 6, 7)",
} as const;

/** Lays the keys out from the lower edge up, each row as wide as the panel. */
export const layOutKeys = ({ keys }: MenuPage): readonly KeyBox[] => {
  const { width, height } = MENU_SIZE;
  const room = width - 2 * MARGIN;
  const top = height - MARGIN - keys.length * (KEY_HEIGHT + GAP);

  return keys.flatMap((row, place) => {
    const wide = (room - GAP * (row.length - 1)) / row.length;

    return row.map((key, index) => ({
      key,
      x: MARGIN + index * (wide + GAP),
      y: top + place * (KEY_HEIGHT + GAP),
      width: wide,
      height: KEY_HEIGHT,
    }));
  });
};

const paintKey = (
  context: CanvasRenderingContext2D,
  { key: { name, isMain = false }, x, y, width, height }: KeyBox,
  isPointed: boolean,
): void => {
  // No dark letters on a bright key: in a headset its light eats them up
  context.fillStyle = isMain || isPointed ? inks.lit : inks.screen;
  context.fillRect(x, y, width, height);
  context.strokeStyle = isPointed ? "#ffffff" : inks.line;
  context.lineWidth = isPointed ? 8 : 2;
  context.strokeRect(x, y, width, height);
  context.fillStyle = inks.bright;
  context.font = `34px ${FONT}`;
  context.textAlign = "center";
  context.fillText(name, x + width / 2, y + height / 2 + 2, width - GAP);
};

/**
 * Paints a page of the menu.
 * @param pointed The names of the keys that the hands point at
 * @returns Where its keys are
 */
export const paintMenu = (
  context: CanvasRenderingContext2D,
  page: MenuPage,
  pointed: readonly string[],
): readonly KeyBox[] => {
  const { width, height } = MENU_SIZE;
  const boxes = layOutKeys(page);

  context.clearRect(0, 0, width, height);
  context.fillStyle = inks.screen;
  context.fillRect(0, 0, width, height);
  context.textBaseline = "middle";
  context.textAlign = "left";
  context.fillStyle = inks.bright;
  context.font = `64px ${FONT}`;
  context.fillText(page.title, MARGIN, 92);
  context.fillStyle = inks.body;
  context.font = `32px ${FONT}`;
  for (const [index, line] of page.lines.entries()) {
    const y = 168 + index * LINE_HEIGHT;

    context.fillText(line, MARGIN, y, width - 2 * MARGIN);
  }
  for (const box of boxes) {
    paintKey(context, box, pointed.includes(box.key.name));
  }
  context.fillStyle = inks.dim;
  context.font = `24px ${FONT}`;
  context.textAlign = "right";
  context.fillText(page.foot, width - MARGIN, height - MARGIN / 2);

  return boxes;
};
