import { GLASS_INK, glassFont, paintGlass, paintShape } from "./glass";
import { GlassBoard, type Layout, type Part } from "./GlassBoard";

const ROW = { height: 48, width: 216, radius: 16, padding: 18 } as const;
const PADDING = 10;
const RADIUS = PADDING + ROW.radius;
/** Any more are in a second column. */
const ROWS = 5;
const COLUMNS = 2;
const TALLEST = 7;
/** More than these are left out. */
export const MOST_ROWS = TALLEST * COLUMNS;
const TICK = 18;
const MARK_RADIUS = 5;

/** One of a list: the one that is chosen has a tick. */
export type ListRow = {
  id: string;
  name: string;
  /** A dot before its name */
  mark?: string;
  isChosen: boolean;
  press: () => void;
};

const paintRow = (
  context: CanvasRenderingContext2D,
  { name, mark, isChosen }: ListRow,
  { x, y, width, height }: Pick<Part, "x" | "y" | "width" | "height">,
  isLit: boolean,
): void => {
  const middle = y + height / 2;
  let left = x + ROW.padding;

  if (isLit) paintGlass(context, { x, y, width, height }, ROW.radius, "lit");
  if (mark !== undefined) {
    context.fillStyle = mark;
    context.beginPath();
    context.arc(left + MARK_RADIUS, middle, MARK_RADIUS, 0, Math.PI * 2);
    context.fill();
    left += MARK_RADIUS * 2 + 10;
  }
  context.fillStyle = GLASS_INK.bright;
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.font = glassFont(18);

  const right = x + width - ROW.padding - TICK;

  context.fillText(name, left, middle + 1, right - left - 6);
  if (isChosen) {
    paintShape(context, "chosen", {
      x: right + TICK / 2,
      y: middle,
      size: TICK,
    });
  }
};

/** What there is to choose from, over the key that asks for it. */
export class GlassList extends GlassBoard {
  protected readonly _isAtRight: boolean;

  /** @param isAtRight Whether it hangs by its lower right corner, not its left one */
  constructor(isAtRight = false) {
    super({
      width: ROW.width * COLUMNS + PADDING * 2,
      height: ROW.height * TALLEST + PADDING * 2,
      hangsBy: 1,
    });
    this._isAtRight = isAtRight;
  }

  /** Has other rows. Without any it is gone. */
  say(rows: readonly ListRow[]): void {
    this.show(
      rows
        .map(({ id, name, isChosen }) => `${id},${name},${isChosen}`)
        .join("|"),
      () => this._lay(rows),
    );
  }

  protected _lay(rows: readonly ListRow[]): Layout {
    if (rows.length === 0) return { panes: [], parts: [] };

    const columns = rows.length > ROWS ? COLUMNS : 1;
    const tall = Math.min(Math.ceil(rows.length / columns), TALLEST);
    const width = columns * ROW.width + PADDING * 2;
    const height = tall * ROW.height + PADDING * 2;
    const x = this._isAtRight ? this.size.width - width : 0;
    const y = this.size.height - height;

    return {
      panes: [{ x, y, width, height, radius: RADIUS }],
      parts: rows.slice(0, tall * columns).map((row, index): Part => {
        const box = {
          x: x + PADDING + Math.floor(index / tall) * ROW.width,
          y: y + PADDING + (index % tall) * ROW.height,
          width: ROW.width,
          height: ROW.height,
        };

        return {
          ...box,
          id: row.id,
          says: null,
          press: row.press,
          paint: (context, isLit) => paintRow(context, row, box, isLit),
        };
      }),
    };
  }
}
