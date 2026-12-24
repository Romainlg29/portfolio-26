import type { Painter } from "../Painter";
import { layout } from "../theme";

const CARET = { width: 11, height: 20 } as const;

/** Where the prompt's caret is, in units, for the screen to blink it. */
export const caretPosition = (painter: Painter) => ({
  x:
    layout.margin +
    22 +
    painter.measure(painter.view.query, { size: 17, isMono: true }),
  y: painter.height - layout.footer / 2,
  ...CARET,
});
