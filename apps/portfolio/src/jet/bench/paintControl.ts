import type { Painter } from "@/consoles";
import type { Box } from "../cockpit/tile";
import { CONTROLS, INSET, TEXT } from "./benchLayout";
import type { Control } from "./group";

/** How wide a row's number or tick is, with the room after it. */
const MARK_WIDTH = 24;

const middleOf = ({ y, height }: Box): number => y + height / 2 + 0.5;

/** Under the pointer or the keys, anything is filled and outlined alike. */
export const paintActive = (painter: Painter, box: Box): void => {
  painter.fillBox(box, "line");
  painter.outline(box, "bright");
};

/** The hairline over a row, but for the first, which has the tabs above. */
export const paintRowLine = (painter: Painter, { x, y, width }: Box): void => {
  if (y > CONTROLS.y) painter.stroke([x, y, x + width, y], "line");
};

/** Its name in the middle of it, for what has nothing else to say. */
const paintName = (
  painter: Painter,
  { id, box, text, isOn }: Control,
  size: number,
): void =>
  painter.text(text, box.x + box.width / 2, middleOf(box), {
    size,
    shade: isOn || painter.isActive(id) ? "bright" : "body",
    align: "center",
  });

const paintTab = (painter: Painter, tab: Control): void => {
  if (tab.isOn && !painter.isActive(tab.id)) painter.fillBox(tab.box, "line");
  paintName(painter, tab, TEXT.body);
};

const paintButton = (painter: Painter, button: Control): void => {
  if (!painter.isActive(button.id)) {
    painter.outline(button.box, button.isOn ? "body" : "dim");
  }
  paintName(painter, button, TEXT.button);
};

/** Its name at one end, its state at the other: brighter while it is on. */
const paintRow = (
  painter: Painter,
  { id, box, text, value, mark, isOn, isNext = false }: Control,
): void => {
  const isActive = painter.isActive(id);
  const isBright = isActive || isNext;
  const y = middleOf(box);
  const start = box.x + INSET;

  if (isNext && !isActive) painter.outline(box, "bright");
  if (mark !== undefined) {
    painter.text(mark, start, y, {
      size: TEXT.body,
      shade: isOn || isBright ? "bright" : "dim",
    });
  }
  painter.text(text, mark === undefined ? start : start + MARK_WIDTH, y, {
    size: TEXT.body,
    shade: isBright ? "bright" : "body",
  });
  if (value !== undefined) {
    painter.text(value, box.x + box.width - INSET, y, {
      size: TEXT.small,
      shade: isOn || isBright ? "bright" : "dim",
      align: "right",
    });
  }
};

/** A way off the bench: its name, and the chevron of the pages' own rows. */
const paintWay = (painter: Painter, { id, box, text }: Control): void => {
  const shade = painter.isActive(id) ? "bright" : "body";
  const y = middleOf(box);
  const end = box.x + box.width - INSET;

  painter.text(text, box.x + INSET, y, { size: TEXT.small, shade });
  painter.stroke([end - 6, y - 6, end, y, end - 6, y + 6], shade, 2);
};

const PAINTS = {
  tab: paintTab,
  button: paintButton,
  row: paintRow,
  way: paintWay,
} as const;

/** Draws a control, brighter under the pointer, and makes it answer. */
export const paintControl = (painter: Painter, control: Control): void => {
  const { id, box, shape, activate } = control;

  if (shape === "row" || shape === "way") paintRowLine(painter, box);
  if (painter.isActive(id)) paintActive(painter, box);
  PAINTS[shape](painter, control);
  painter.press(id, box, activate);
};
