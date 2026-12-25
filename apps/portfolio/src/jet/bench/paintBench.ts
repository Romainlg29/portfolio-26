import { layout, type Paint, type Painter, paintFrame } from "@/consoles";
import type { Blueprint } from "../blueprint";
import { type Box, paintTile } from "../cockpit/tile";
import { groupNamed, groupTiles, ways } from "./benchControls";
import { CONTROLS } from "./benchLayout";
import type { Dial, Group } from "./group";
import { paintPlan } from "./paintPlan";
import { paintSlider } from "./paintSlider";
import { useBench } from "./useBench";

/** Under the engines' button, over their throttle: names, then two rows. */
const DIALS = { y: CONTROLS.y + 75, rows: [23, 46], numberWidth: 34 } as const;
const DIAL = {
  size: 20,
  shade: "bright",
  align: "center",
  isMono: true,
} as const;

const paintDials = (painter: Painter, dials: readonly Dial[]): void => {
  const left = CONTROLS.x + DIALS.numberWidth;
  const width = (CONTROLS.width - DIALS.numberWidth) / dials.length;

  for (const [row, down] of DIALS.rows.entries()) {
    painter.text(`${row + 1}`, CONTROLS.x + 8, DIALS.y + down, {
      size: 21,
      shade: "dim",
    });
  }
  for (const [index, [name, first, second]] of dials.entries()) {
    const x = left + (index + 0.5) * width;

    painter.text(name, x, DIALS.y, { size: 16, shade: "dim", align: "center" });
    painter.text(first, x, DIALS.y + DIALS.rows[0], DIAL);
    painter.text(second, x, DIALS.y + DIALS.rows[1], DIAL);
  }
};

/** Up from the foot, on the prompt's line, which is short. */
const MESSAGE_UP = 26;

const paintLine = (
  painter: Painter,
  { box, read }: NonNullable<Group["line"]>,
): void => {
  const [name = "", ...values] = read();
  const width = box.width / (values.length + 1);
  const y = box.y + box.height / 2;

  painter.text(name, box.x, y, { size: 22 });
  for (const [index, value] of values.entries()) {
    painter.text(value, box.x + (index + 2) * width, y, {
      size: 20,
      isMono: true,
      align: "right",
    });
  }
};

const paintNote = (
  painter: Painter,
  { title, value, reason, box }: NonNullable<Group["note"]>,
): void => {
  painter.stroke([box.x, box.y, box.x + box.width, box.y], "line");
  painter.text(title, box.x, box.y + 20, { size: 25 });
  painter.text(value, box.x + box.width, box.y + 20, {
    size: 25,
    isMono: true,
    align: "right",
  });
  painter.text(reason, box.x, box.y + 48, { size: 19, shade: "dim" });
};

const markNext = (painter: Painter, box: Box | null): void => {
  if (!box) return;

  painter.outline(box, "bright");
  painter.outline(
    {
      x: box.x - 3,
      y: box.y - 3,
      width: box.width + 6,
      height: box.height + 6,
    },
    "bright",
  );
};

const paintMessage = (painter: Painter, message: string): void =>
  painter.text(
    message,
    CONTROLS.x + CONTROLS.width,
    painter.height - MESSAGE_UP,
    { size: 19, align: "right" },
  );

/** The right monitor at rest: the jet, and all that can be tried on it. */
export const paintBench =
  (blueprint: Blueprint | null): Paint =>
  (painter) => {
    const { tiles, sliders, dials, line, next, message, note } = groupNamed(
      useBench.getState().group,
    );

    paintFrame(painter, "aircraft");
    if (blueprint) paintPlan(painter, blueprint);
    if (dials) paintDials(painter, dials());
    if (line) paintLine(painter, line);
    if (note) paintNote(painter, note);
    for (const tile of [...groupTiles(), ...tiles()]) paintTile(painter, tile);
    if (next) markNext(painter, next());
    if (message) paintMessage(painter, message());
    for (const slider of sliders) paintSlider(painter, slider);
    for (const way of ways) paintTile(painter, way);

    // It never scrolls: it all fits
    return painter.height - layout.bodyY - layout.footer;
  };
