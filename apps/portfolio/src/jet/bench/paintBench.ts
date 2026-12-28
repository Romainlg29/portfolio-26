import { layout, type Paint, type Painter, paintFrame } from "@/consoles";
import type { Blueprint } from "../blueprint";
import { groupNamed, groupTabs, ways } from "./benchControls";
import { CONTROLS, INSET, TEXT } from "./benchLayout";
import type { Dial, Group } from "./group";
import { paintControl, paintRowLine } from "./paintControl";
import { paintPlan } from "./paintPlan";
import { paintSlider } from "./paintSlider";
import { useBench } from "./useBench";

/** Between the engines' button and their throttle: names, then two rows. */
const DIALS = { y: CONTROLS.y + 74, rows: [28, 56], numberWidth: 34 } as const;

/** Each column ends where its numbers do, the last with the throttle's. */
const paintDials = (painter: Painter, dials: readonly Dial[]): void => {
  const left = CONTROLS.x + DIALS.numberWidth;
  const width = (CONTROLS.width - DIALS.numberWidth - INSET) / dials.length;
  const name = { size: TEXT.small, shade: "dim", align: "right" } as const;
  const value = {
    size: TEXT.body,
    shade: "body",
    align: "right",
    isMono: true,
  } as const;

  for (const [row, down] of DIALS.rows.entries()) {
    painter.text(`${row + 1}`, CONTROLS.x + INSET, DIALS.y + down, {
      size: TEXT.body,
      shade: "dim",
    });
  }
  for (const [index, [label, first, second]] of dials.entries()) {
    const end = left + (index + 1) * width;

    painter.text(label, end, DIALS.y, name);
    painter.text(first, end, DIALS.y + DIALS.rows[0], value);
    painter.text(second, end, DIALS.y + DIALS.rows[1], value);
  }
};

/** As the rows beside it, but dim: it cannot be pressed. */
const paintReading = (
  painter: Painter,
  { name, box, read }: NonNullable<Group["reading"]>,
): void => {
  const y = box.y + box.height / 2 + 0.5;

  paintRowLine(painter, box);
  painter.text(name, box.x + INSET, y, { size: TEXT.body, shade: "dim" });
  painter.text(read(), box.x + box.width - INSET, y, {
    size: TEXT.small,
    shade: "dim",
    align: "right",
  });
};

/** On the prompt's line, whose own answer comes first. */
const paintMessage = (painter: Painter, message: string): void => {
  if (painter.view.query !== "") return;

  painter.text(
    message,
    CONTROLS.x + CONTROLS.width - INSET,
    painter.height - layout.footer / 2,
    { size: TEXT.small, align: "right" },
  );
};

/** The right monitor at rest: the jet, and all that can be tried on it. */
export const paintBench =
  (blueprint: Blueprint | null): Paint =>
  (painter) => {
    const { controls, sliders, dials, reading, message } = groupNamed(
      useBench.getState().group,
    );

    paintFrame(painter, "aircraft");
    if (blueprint) paintPlan(painter, blueprint);
    if (dials) paintDials(painter, dials());
    if (reading) paintReading(painter, reading);
    for (const control of [...groupTabs(), ...controls()]) {
      paintControl(painter, control);
    }
    if (message) paintMessage(painter, message());
    for (const slider of sliders) paintSlider(painter, slider);
    for (const way of ways) paintControl(painter, way);

    // It never scrolls: it all fits
    return painter.height - layout.bodyY - layout.footer;
  };
