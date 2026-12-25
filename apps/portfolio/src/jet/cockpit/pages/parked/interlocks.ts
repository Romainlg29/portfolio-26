import type { Painter } from "@/consoles";
import {
  type InterlockName,
  INTERLOCKS,
  type Point,
  whyInhibited,
} from "../../../sensors";
import type { ControlId } from "../../controlRow";
import { pointOut } from "../../pointOut";
import type { Box, Tile } from "../../tile";
import { say, showPage } from "../../useCockpit";
import { LABEL } from "../lines";

/** The switch each is on, or null for the receiver, which has none. */
const ROWS: readonly (readonly [InterlockName, ControlId | null])[] = [
  ["radar", "radar"],
  ["jammer", "jammer"],
  ["warning", null],
  ["measures", "chaff"],
  ["laser", "laser"],
];

const ROW = { height: 18, gap: 5 } as const;
const CODE_WIDTH = 56;
/** From the table's left: the line all hang on, the contacts, the words. */
const BUS_X = 8;
const CONTACT = { from: 28, to: 48 } as const;
const CODE_X = 60;
const STATE_X = CODE_X + CODE_WIDTH + 12;
const HEADER = 20;
const WHEEL_RADIUS = 6;

/** What is held by the wheels, a row each: a press says why. */
export const interlockTiles = ({ x, y }: Point): readonly Tile[] =>
  ROWS.map(([name, control], index) => {
    const {
      code,
      name: spoken,
      spokenState,
      spokenInhibits,
    } = INTERLOCKS[name];

    return {
      id: `interlock-${name}`,
      spoken: `${spoken}, ${spokenState}, ${spokenInhibits}: weight on wheels`,
      box: {
        x: x + CODE_X,
        y: y + HEADER + index * (ROW.height + ROW.gap),
        width: CODE_WIDTH,
        height: ROW.height,
      },
      text: code,
      value: null,
      isOn: false,
      textSize: 11,
      activate: () => {
        say(whyInhibited(name) ?? spoken);
        if (control) pointOut(control);
      },
    };
  });

/** A contact that stands open: what is past it gets no current. */
const paintContact = (painter: Painter, x: number, y: number): void => {
  const from = x + CONTACT.from;
  const to = x + CONTACT.to;

  painter.stroke([x + BUS_X, y, from - 2, y], "dim");
  painter.ring({ x: from, y }, 2, "body");
  painter.stroke([from + 1.5, y - 1.5, to - 3, y - 8], "bright", 1.4);
  painter.ring({ x: to, y }, 2, "body");
  painter.stroke([to + 2, y, x + CODE_X, y], "line");
};

/** A wheel on the ground, at the foot of what hangs on it. */
const paintWheel = (painter: Painter, { x, y }: Point): void => {
  painter.ring({ x, y }, WHEEL_RADIUS, "bright");
  painter.ring({ x, y }, 1.5, "bright");
  painter.stroke(
    [x - WHEEL_RADIUS - 2, y + 8, x + WHEEL_RADIUS + 2, y + 8],
    "body",
  );
};

/** One switch in the gear, and the contacts it keeps open, as on a diagram. */
export const paintInterlocks = (
  painter: Painter,
  { x, y, width }: Omit<Box, "height">,
): void => {
  const rowAt = (index: number): number =>
    y + HEADER + index * (ROW.height + ROW.gap) + ROW.height / 2;
  const wheel = { x: x + BUS_X, y: rowAt(ROWS.length) + 2 };
  const small = { ...LABEL, size: 10, tracking: 0 } as const;

  painter.text("INTERLOCKS", x, y + 7, { ...LABEL, shade: "body" });
  painter.text("HELD", x + width, y + 7, { ...small, align: "right" });
  painter.stroke([wheel.x, rowAt(0), wheel.x, wheel.y - WHEEL_RADIUS], "dim");
  for (const [index, [name]] of ROWS.entries()) {
    const { state, inhibits } = INTERLOCKS[name];

    paintContact(painter, x, rowAt(index));
    painter.text(state, x + STATE_X, rowAt(index), {
      size: 12,
      isMono: true,
      shade: "bright",
    });
    painter.text(inhibits, x + width, rowAt(index), {
      ...small,
      align: "right",
    });
  }
  paintWheel(painter, wheel);
  painter.text("WEIGHT ON WHEELS", x + CONTACT.from, wheel.y + 1, {
    ...LABEL,
    shade: "bright",
  });
};

/** All of them in a line, for a page that has no room for the table. */
export const interlockWords = (): string =>
  ROWS.map(
    ([name]) => `${INTERLOCKS[name].code} ${INTERLOCKS[name].state}`,
  ).join("  ·  ");

/** Leads to the table. */
export const interlocksTile = (box: Box): Tile => ({
  id: "interlocks",
  spoken: "Interlocks: weight on wheels, show what is held",
  box,
  text: "INTERLOCKS",
  value: null,
  isOn: false,
  textSize: 11,
  activate: () => showPage("defence"),
});
