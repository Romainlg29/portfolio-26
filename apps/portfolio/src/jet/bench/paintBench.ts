import { layout, type Paint, type Painter, paintFrame } from "@/consoles";
import type { Blueprint } from "../blueprint";
import { paintTile } from "../cockpit/tile";
import {
  CONTROLS,
  type Group,
  groupNamed,
  groupTiles,
  ways,
} from "./benchControls";
import { paintPlan } from "./paintPlan";
import { paintSlider } from "./paintSlider";
import { useBench } from "./useBench";

/** Under the engines' button, over their throttle. */
const DIALS_Y = CONTROLS.y + 78;

const paintDials = (
  painter: Painter,
  dials: ReturnType<NonNullable<Group["dials"]>>,
): void => {
  const width = CONTROLS.width / dials.length;

  for (const [index, [name, value]] of dials.entries()) {
    const x = CONTROLS.x + (index + 0.5) * width;

    painter.text(name, x, DIALS_Y + 6, {
      size: 21,
      shade: "dim",
      align: "center",
    });
    painter.text(value, x, DIALS_Y + 36, {
      size: 28,
      shade: "bright",
      align: "center",
      isMono: true,
    });
  }
};

const paintNote = (
  painter: Painter,
  { title, value, reason, box }: NonNullable<Group["note"]>,
): void => {
  painter.stroke([box.x, box.y, box.x + box.width, box.y], "line");
  painter.text(title, box.x, box.y + 26, { size: 25 });
  painter.text(value, box.x + box.width, box.y + 26, {
    size: 25,
    isMono: true,
    align: "right",
  });
  painter.text(reason, box.x, box.y + 56, { size: 21, shade: "dim" });
};

/** The right monitor at rest: the jet, and all that can be tried on it. */
export const paintBench =
  (blueprint: Blueprint | null): Paint =>
  (painter) => {
    const { tiles, sliders, dials, note } = groupNamed(
      useBench.getState().group,
    );

    paintFrame(painter, "aircraft");
    if (blueprint) paintPlan(painter, blueprint);
    if (dials) paintDials(painter, dials());
    if (note) paintNote(painter, note);
    for (const tile of [...groupTiles(), ...tiles()]) paintTile(painter, tile);
    for (const slider of sliders) paintSlider(painter, slider);
    for (const way of ways) paintTile(painter, way);

    // It never scrolls: it all fits
    return painter.height - layout.bodyY - layout.footer;
  };
