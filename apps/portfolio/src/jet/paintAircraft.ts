import { layout, type Paint, type Painter, paintFrame } from "@/consoles";
import { navigate } from "@/router";
import { type Blueprint, paintBlueprint } from "./blueprint";
import { presetOf, summarize } from "./hardpoints";
import type { JetState } from "./settings";

const ROW = 40;

/** The state of what opens and what is carried, a name and a value each. */
export const statusOf = ({
  isCanopyOpen,
  isBayOpen,
  assignment,
  arePylonsFitted,
}: JetState): readonly (readonly [string, string])[] => [
  ["Gear", "Down"],
  ["Canopy", isCanopyOpen ? "Open" : "Shut"],
  ["Weapon bay", isBayOpen ? "Open" : "Shut"],
  ["Loadout", presetOf(assignment)?.name ?? "Custom"],
  [
    "Radar",
    summarize(assignment, arePylonsFitted).isStealth ? "Stealth" : "Seen",
  ],
];

/** What state the jet is in, one line a system. */
const paintStatus = (
  painter: Painter,
  state: JetState,
  box: { x: number; y: number; width: number },
): void => {
  for (const [index, [label, value]] of statusOf(state).entries()) {
    const y = box.y + index * ROW;
    const right = box.x + box.width;

    painter.text(label, box.x, y, { size: 18, shade: "dim" });
    painter.text(value, right, y, { size: 18, align: "right" });
    painter.stroke([box.x, y + ROW / 2, right, y + ROW / 2], "line");
  }
};

/** The right monitor at rest: the jet's plan, and its state. */
export const paintAircraft =
  (blueprint: Blueprint | null, state: JetState): Paint =>
  (painter) => {
    const middle = (layout.bodyY + painter.height - layout.footer) / 2;
    const isActive = painter.isActive("settings");
    const box = { x: 408, y: middle + 112, width: 276, height: 50 };

    paintFrame(painter, "aircraft");
    if (blueprint) {
      paintBlueprint(painter, blueprint, { x: 206, y: middle }, 320);
      painter.text(
        `${blueprint.lengthMeters} m long, ${blueprint.spanMeters} m span`,
        box.x,
        middle - 150,
        { size: 16, shade: "dim" },
      );
    }

    paintStatus(painter, state, { ...box, y: middle - 100 });
    painter.outline(box, isActive ? "bright" : "line");
    painter.text("Jet settings", box.x + box.width / 2, box.y + 25, {
      size: 19,
      shade: isActive ? "bright" : "body",
      align: "center",
    });
    painter.press("settings", box, () => navigate("/jet"));

    return 0;
  };
