import { layout, type Paint, type Painter, paintFrame } from "@/consoles";
import { navigate } from "@/router";
import { type Blueprint, LENGTH_METERS, paintBlueprint } from "./blueprint";
import { loadoutNamed } from "./loadouts";
import type { JetState } from "./settings";

const SPAN_METERS = 13.6;
const ROW = 46;
const HARDPOINTS = 6;

const statusOf = ({ isCanopyOpen, isBayOpen, loadout }: JetState) => [
  ["Gear", "Down"],
  ["Canopy", isCanopyOpen ? "Open" : "Shut"],
  ["Weapon bay", isBayOpen ? "Open" : "Shut"],
  ["Loadout", loadoutNamed(loadout).name],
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

    painter.text(label!, box.x, y, { size: 18, shade: "dim" });
    painter.text(value!, right, y, { size: 18, align: "right" });
    painter.stroke([box.x, y + ROW / 2, right, y + ROW / 2], "line");
  }
};

/** The right monitor at rest: the jet's plan, and its state. */
export const paintAircraft =
  (blueprint: Blueprint | null, state: JetState): Paint =>
  (painter) => {
    const middle = (layout.bodyY + painter.height - layout.footer) / 2;
    const isActive = painter.isActive("settings");
    const box = { x: 408, y: middle + 92, width: 276, height: 50 };

    paintFrame(painter, "aircraft");
    if (blueprint) {
      paintBlueprint(painter, blueprint, { x: 206, y: middle }, 320);
    }

    painter.text(
      `${LENGTH_METERS} m long, ${SPAN_METERS} m span`,
      box.x,
      middle - 150,
      { size: 16, shade: "dim" },
    );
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

const CELL = { width: 56, height: 46, gap: 10 } as const;

/** The bay's six hardpoints, from above, and what hangs on each. */
const paintBay = (
  painter: Painter,
  loadout: string,
  corner: { x: number; y: number },
): void => {
  const { stores } = loadoutNamed(loadout);
  const { width, height, gap } = CELL;

  painter.text("Bay", corner.x, corner.y, { size: 16, shade: "dim" });

  for (let i = 0; i < HARDPOINTS; i += 1) {
    const x = corner.x + (i % 3) * (width + gap);
    const y = corner.y + 22 + Math.floor(i / 3) * (height + gap);
    const store = stores[i] ?? null;

    painter.outline({ x, y, width, height }, "line");
    if (store !== null) {
      painter.text(
        store === "gbu_small" ? "BOMB" : "AAM",
        x + width / 2,
        y + height / 2,
        { size: 14, align: "center", isMono: true },
      );
    }
  }
};

/** The cockpit's wide screen: the state and the bay, either side of the plan. */
export const paintMainScreen =
  (blueprint: Blueprint | null, state: JetState): Paint =>
  (painter) => {
    paintStatus(painter, state, { x: 30, y: 40, width: 200 });
    if (blueprint) {
      paintBlueprint(
        painter,
        blueprint,
        { x: painter.width / 2, y: painter.height / 2 },
        painter.height * 0.86,
      );
    }
    paintBay(painter, state.loadout, { x: 500, y: 40 });

    return 0;
  };

/** The small standby screen: a level horizon, for a jet that is parked. */
export const paintStandby: Paint = (painter) => {
  const middle = painter.height / 2;
  const { width } = painter;

  painter.fillBox(
    { x: 0, y: middle, width, height: painter.height - middle },
    "faint",
  );
  painter.stroke([0, middle, width, middle], "body", 4);
  painter.stroke(
    [width * 0.36, middle, width * 0.45, middle, width * 0.5, middle + 34],
    "bright",
    8,
  );
  painter.stroke(
    [width * 0.5, middle + 34, width * 0.55, middle, width * 0.64, middle],
    "bright",
    8,
  );
  painter.text("PARKED", width / 2, painter.height - 70, {
    size: 48,
    shade: "dim",
    align: "center",
    tracking: 8,
  });

  return 0;
};
