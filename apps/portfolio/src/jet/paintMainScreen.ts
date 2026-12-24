import type { Paint, Painter } from "@/consoles";
import { type Blueprint, paintBlueprint } from "./blueprint";
import { loadoutNamed } from "./loadouts";
import { statusOf } from "./paintAircraft";
import type { JetState } from "./settings";

type Column = { x: number; width: number };

const SYSTEMS: Column = { x: 20, width: 184 };
const MAP: Column = { x: 222, width: 276 };
const STORES: Column = { x: 516, width: 184 };

const HEADER_Y = 20;
const LABEL = { size: 11, shade: "dim", isMono: true, tracking: 1 } as const;
const VALUE = { size: 12, isMono: true, align: "right" } as const;

const paintHeader = (
  painter: Painter,
  { x, width }: Column,
  name: string,
  note: string,
): void => {
  const right = x + width;

  painter.text(name, x, HEADER_Y, { ...LABEL, shade: "bright" });
  painter.text(note, right, HEADER_Y, { ...LABEL, align: "right" });
  painter.stroke([x, HEADER_Y + 11, right, HEADER_Y + 11], "line");
};

/** Engines off, and fuel for the flight there may be one day. */
const GAUGES = [
  { label: "FUEL", value: "5 940 KG", share: 0.72 },
  { label: "ENG L", value: "0 %", share: 0 },
  { label: "ENG R", value: "0 %", share: 0 },
] as const;
const GAUGE_ROW = 30;
const GAUGE_MARKS = 10;

const paintGauges = (painter: Painter, { x, width }: Column): void => {
  for (const [index, { label, value, share }] of GAUGES.entries()) {
    const y = 44 + index * GAUGE_ROW;
    const bar = { x, y: y + 9, width, height: 7 };

    painter.text(label, x, y, LABEL);
    painter.text(value, x + width, y, VALUE);
    painter.fillBox({ ...bar, width: width * share }, "body");
    painter.outline(bar, "dim");
    for (let mark = 1; mark < GAUGE_MARKS; mark += 1) {
      const across = x + (width * mark) / GAUGE_MARKS;

      painter.stroke([across, bar.y, across, bar.y + bar.height], "line");
    }
  }
};

const paintLines = (
  painter: Painter,
  { x, width }: Column,
  lines: readonly (readonly [string, string])[],
  top: number,
): void => {
  for (const [index, [label, value]] of lines.entries()) {
    const y = top + index * 18;

    painter.text(label.toUpperCase(), x, y, LABEL);
    painter.text(value.toUpperCase(), x + width, y, VALUE);
  }
};

/** The hangar round the jet, in the jet's frame, metres. */
const HANGAR = { left: -18.4, right: 23.6, front: -31, back: 22 } as const;
const DESK = { x: -5.4, z: -17.6 } as const;
const DOOR_HALF_WIDTH_METERS = 9;
const DOOR_MIDDLE_METERS = 2.6;
const RINGS_METERS = [10, 20, 30] as const;
const UNITS_PER_METER = 3;
const BEARING_STEP_DEGREES = 30;

const paintRings = (painter: Painter, center: { x: number; y: number }) => {
  for (const meters of RINGS_METERS) {
    const radius = meters * UNITS_PER_METER;

    painter.ring(center, radius, "line");
    painter.text(`${meters}`, center.x + radius + 4, center.y - 7, {
      ...LABEL,
      size: 9,
    });
  }

  const outer = RINGS_METERS.at(-1)! * UNITS_PER_METER;

  for (let bearing = 0; bearing < 360; bearing += BEARING_STEP_DEGREES) {
    const angle = (bearing * Math.PI) / 180;
    const across = Math.sin(angle);
    const up = -Math.cos(angle);

    painter.stroke(
      [
        center.x + across * outer,
        center.y + up * outer,
        center.x + across * (outer - 5),
        center.y + up * (outer - 5),
      ],
      "body",
    );
  }
};

/** What the radar sees from here: the walls, the doors and the desk. */
const paintMap = (
  painter: Painter,
  blueprint: Blueprint | null,
  column: Column,
): void => {
  const center = { x: column.x + column.width / 2, y: 124 };
  const at = (x: number, z: number) =>
    [center.x + x * UNITS_PER_METER, center.y + z * UNITS_PER_METER] as const;
  const { left, right, front, back } = HANGAR;
  const doors = [-1, 1].map(
    (side) => DOOR_MIDDLE_METERS + side * DOOR_HALF_WIDTH_METERS,
  );
  const [deskX, deskY] = at(DESK.x, DESK.z);

  paintRings(painter, center);
  painter.stroke(
    [
      ...at(doors[0]!, back),
      ...at(left, back),
      ...at(left, front),
      ...at(right, front),
      ...at(right, back),
      ...at(doors[1]!, back),
    ],
    "dim",
  );
  painter.stroke([...at(doors[0]!, back), ...at(doors[1]!, back)], "body", 3);
  painter.outline(
    { x: deskX - 3, y: deskY - 2, width: 6, height: 4 },
    "bright",
  );
  painter.text("DESK", deskX - 8, deskY, { ...LABEL, size: 9, align: "right" });
  if (!blueprint) return;

  paintBlueprint(
    painter,
    blueprint,
    center,
    blueprint.lengthMeters * UNITS_PER_METER,
  );
};

const HARDPOINTS = 6;
const CELL = { width: 56, height: 34, gap: 8 } as const;

/** The bay's six hardpoints, from above, and what hangs on each. */
const paintBay = (
  painter: Painter,
  loadout: string,
  { x: left }: Column,
): void => {
  const { stores } = loadoutNamed(loadout);
  const { width, height, gap } = CELL;

  for (let i = 0; i < HARDPOINTS; i += 1) {
    const x = left + (i % 3) * (width + gap);
    const y = 42 + Math.floor(i / 3) * (height + gap);
    const store = stores[i] ?? null;

    painter.outline({ x, y, width, height }, store ? "body" : "line");
    painter.text(`${i + 1}`, x + 4, y + 7, { ...LABEL, size: 8 });
    if (store === null) continue;

    painter.text(
      store === "gbu_small" ? "BOMB" : "AAM",
      x + width / 2,
      y + height / 2 + 2,
      { size: 12, align: "center", isMono: true },
    );
  }
};

/** The cockpit's wide screen: its systems, a map of the hangar, its bay. */
export const paintMainScreen =
  (blueprint: Blueprint | null, state: JetState): Paint =>
  (painter) => {
    const status = statusOf(state);

    paintHeader(painter, SYSTEMS, "SYS", "GROUND");
    paintGauges(painter, SYSTEMS);
    paintLines(painter, SYSTEMS, status.slice(0, 3), 144);
    paintHeader(painter, MAP, "MAP", "30 M");
    paintMap(painter, blueprint, MAP);
    paintHeader(painter, STORES, "STORES", "SAFE");
    paintBay(painter, state.loadout, STORES);
    paintLines(
      painter,
      STORES,
      [status[3]!, ["Master arm", "Off"], ["Radar", "Standby"]],
      144,
    );

    return 0;
  };
