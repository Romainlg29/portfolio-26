import type { Painter } from "@/consoles";
import { type Blueprint, paintDrawing } from "../../blueprint";
import type { EngineSide } from "../../engines";
import { engineReadings } from "../../engines";
import { FULL_FUEL_KILOGRAMS, inFuelKilograms } from "../../fuel";
import {
  type HardpointId,
  hardpoints,
  summarize,
  useLoadout,
} from "../../hardpoints";
import {
  cautionsOf,
  isAuxiliaryRunning,
  readAuxiliary,
  readEngine,
  readStatus,
  usePower,
} from "../../power";
import { isOnWheels } from "../../sensors";
import { useJetSettings } from "../../settings";
import { toggleCanopy } from "../actions";
import { environmentCautions } from "../environment/environmentLines";
import type { Page, Tile } from "../tile";
import { isOn, readPage } from "../useCockpit";
import { area, jet } from "./pictures/marks";

/** The jet from above, nose to the right, with the pilot's left at the top. */
const JET = { x: 360, y: 123, length: 204 } as const;
const METERS = 17.05;
const UNITS_PER_METER = JET.length / METERS;
/** From the model's origin to half way along the jet. */
const MIDDLE_Z = -0.375;
const LABEL = { width: 132, height: 26, gap: 5, top: 48 } as const;
const LEFT = 20;
const RIGHT = 700 - LABEL.width;

type Place = readonly [x: number, z: number];

type Part = {
  id: string;
  name: string;
  state: string;
  isAwake: boolean;
  /** Where it is on the jet, `x, z` in the model's metres */
  at: Place;
  activate: () => void;
};

const ENGINE_X: Readonly<Record<EngineSide, number>> = {
  left: -0.75,
  right: 0.75,
};

const engine = (side: EngineSide): Part => {
  const status = readStatus();

  return {
    id: `part-${side}`,
    name: side === "left" ? "Engine 1" : "Engine 2",
    state: readEngine(status, side),
    isAwake: status.phases[side] === "running",
    at: [ENGINE_X[side], 4.6],
    activate: () => readPage("engines"),
  };
};

const readAhead = (): readonly Part[] => {
  const { battery, isMainPowered } = usePower.getState();
  const { isCanopyOpen } = useJetSettings.getState();
  const { assignment, arePylonsFitted } = useLoadout.getState();
  const { massKilograms } = summarize(assignment, arePylonsFitted);
  const hasOxygen = isOn("oxygen-supply");

  return [
    {
      id: "part-battery",
      name: "Battery",
      state: battery ? "On" : "Off",
      isAwake: battery,
      at: [-0.9, -2.4],
      activate: () => readPage("checklist"),
    },
    {
      id: "part-canopy",
      name: "Canopy",
      state: isCanopyOpen ? "Open" : "Shut",
      isAwake: isCanopyOpen,
      at: [-0.35, -4.4],
      activate: toggleCanopy,
    },
    {
      id: "part-radar",
      name: "Radar",
      state: isMainPowered ? "Standby" : "Off",
      isAwake: isMainPowered,
      at: [0, -7.7],
      activate: () => readPage("radar"),
    },
    {
      id: "part-oxygen",
      name: "Oxygen",
      state: hasOxygen ? "Ready" : "Off",
      isAwake: hasOxygen,
      at: [0.8, -4.6],
      activate: () => readPage("systems"),
    },
    {
      id: "part-weapons",
      name: "Weapons",
      state: massKilograms === 0 ? "None" : `${massKilograms} kg`,
      isAwake: massKilograms > 0,
      at: [0.31, -1.2],
      activate: () => readPage("stores"),
    },
  ];
};

const readAstern = (): readonly Part[] => {
  const status = readStatus();

  return [
    {
      id: "part-fuel",
      name: "Fuel",
      state: `${inFuelKilograms(FULL_FUEL_KILOGRAMS)} kg`,
      isAwake: true,
      at: [-3.4, 2.6],
      activate: () => readPage("systems"),
    },
    engine("left"),
    {
      id: "part-auxiliary",
      name: "APU",
      state: readAuxiliary(status),
      isAwake: isAuxiliaryRunning(status.power),
      at: [0, 3.7],
      activate: () => readPage("checklist"),
    },
    engine("right"),
    {
      id: "part-gear",
      name: "Gear",
      state: isOnWheels() ? "Down" : "Up",
      isAwake: isOnWheels(),
      at: [1.45, 1.9],
      activate: () => readPage("systems"),
    },
  ];
};

const rowY = (row: number): number =>
  LABEL.top + row * (LABEL.height + LABEL.gap);

const partTile =
  (x: number) =>
  ({ id, name, state, isAwake, activate }: Part, row: number): Tile => ({
    id,
    spoken: `${name}, ${state.toLowerCase()}`,
    box: { x, y: rowY(row), width: LABEL.width, height: LABEL.height },
    text: name,
    value: state,
    isOn: isAwake,
    draw: (painter, { box }) => {
      const middle = box.y + box.height / 2;

      painter.text(name, box.x + 8, middle, {
        size: 11.5,
        shade: isAwake ? "bright" : "dim",
      });
      painter.text(state, box.x + box.width - 8, middle, {
        size: 10.5,
        isMono: true,
        align: "right",
        shade: isAwake ? "body" : "dim",
      });
    },
    activate,
  });

/** Where a place of the jet is on the screen. */
const placeOf = ([x, z]: Place): { x: number; y: number } => ({
  x: JET.x - (z - MIDDLE_Z) * UNITS_PER_METER,
  y: JET.y + x * UNITS_PER_METER,
});

/** From a label's edge to its part, flat and then straight there. */
const paintLeader = (
  painter: Painter,
  { at, isAwake }: Part,
  { row, isAstern }: { row: number; isAstern: boolean },
): void => {
  const edge = isAstern ? LEFT + LABEL.width : RIGHT;
  const from = rowY(row) + LABEL.height / 2;
  const to = placeOf(at);

  painter.stroke(
    [edge, from, edge + (isAstern ? 10 : -10), from, to.x, to.y],
    isAwake ? "dim" : "line",
  );
  painter.fillBox(
    { x: to.x - 2, y: to.y - 2, width: 4, height: 4 },
    isAwake ? "bright" : "dim",
  );
};

/** Its shape, and over that every line of the model itself. */
const paintSkin = (painter: Painter, blueprint: Blueprint | null): void => {
  const { context } = painter;

  jet(painter, { ...JET, degrees: 90, shade: "faint" });
  if (!blueprint) return;

  context.save();
  context.translate(JET.x, JET.y);
  context.rotate(Math.PI / 2);
  paintDrawing(painter, blueprint, { x: 0, y: 0 }, JET.length);
  context.restore();
};

/** What is inside the jet, as a box: its middle, its width and its length. */
type Block = { at: Place; width: number; length: number };

const paintBlock = (
  painter: Painter,
  { at, width, length }: Block,
  isAwake: boolean,
): void => {
  const middle = placeOf(at);
  const across = length * UNITS_PER_METER;
  const down = width * UNITS_PER_METER;
  const box = {
    x: middle.x - across / 2,
    y: middle.y - down / 2,
    width: across,
    height: down,
  };

  painter.fillBox(box, isAwake ? "body" : "screen");
  painter.outline(box, isAwake ? "bright" : "dim");
};

const NOZZLE = { z: 7.2, halfWidth: 0.4, flameMeters: 2.6 } as const;

/** An engine, bright as it turns, and its fire as long as it pushes. */
const paintEngine = (painter: Painter, side: EngineSide): void => {
  const x = ENGINE_X[side];
  const { coreShare, throttle } = engineReadings[side];
  const isTurned = coreShare > 0.01;

  paintBlock(painter, { at: [x, 4.6], width: 0.9, length: 3.2 }, isTurned);
  if (!isTurned) return;

  const { z, halfWidth, flameMeters } = NOZZLE;
  const reach = flameMeters * (0.25 * coreShare + 0.75 * throttle);
  const corners = [
    placeOf([x - halfWidth, z]),
    placeOf([x, z + reach]),
    placeOf([x + halfWidth, z]),
  ];

  area(painter, "threat", (path) => {
    for (const corner of corners) path.lineTo(corner.x, corner.y);
  });
};

/** Where each store hangs on the model. */
const STORES_AT: Readonly<Record<HardpointId, Place>> = {
  "bay-1": [0.36, -1.95],
  "bay-2": [0, -2.05],
  "bay-3": [-0.36, -1.95],
  "bay-4": [0.36, 1.05],
  "bay-5": [0, 0.95],
  "bay-6": [-0.36, 1.05],
  "left-wing-1": [-2.6, 1.2],
  "left-wing-2": [-4.1, 2.7],
  "right-wing-1": [2.6, 1.2],
  "right-wing-2": [4.1, 2.7],
};

const paintStoresAboard = (painter: Painter): void => {
  const { assignment } = useLoadout.getState();

  for (const { id } of hardpoints) {
    if (assignment[id] === undefined) continue;

    const { x, y } = placeOf(STORES_AT[id]);

    painter.stroke([x - 16, y, x + 14, y], "bright", 2.2);
  }
};

const paintInside = (painter: Painter): void => {
  const { battery, isMainPowered } = usePower.getState();
  const { power } = readStatus();

  paintBlock(
    painter,
    { at: [0, -7.7], width: 0.5, length: 0.4 },
    isMainPowered,
  );
  paintBlock(painter, { at: [-0.9, -2.4], width: 0.5, length: 0.9 }, battery);
  paintBlock(
    painter,
    { at: [0, 3.7], width: 0.5, length: 0.9 },
    isAuxiliaryRunning(power),
  );
  paintEngine(painter, "left");
  paintEngine(painter, "right");
  paintStoresAboard(painter);
};

const CAUTION = { x: 700, y: 211 } as const;

/** The worst of what the jet warns of. */
const paintCaution = (painter: Painter): void => {
  const { power, phases } = readStatus();
  const [worst] = [...cautionsOf(power, phases), ...environmentCautions()];

  if (worst === undefined) return;

  painter.text(worst, CAUTION.x, CAUTION.y, {
    size: 11,
    isMono: true,
    align: "right",
    shade: "threat",
  });
};

/** The whole jet, seen through: what is awake in it, and what is not. */
export const overviewPage = (blueprint: Blueprint | null): Page => ({
  tiles: () => [
    ...readAstern().map(partTile(LEFT)),
    ...readAhead().map(partTile(RIGHT)),
  ],
  paint: (painter) => {
    paintSkin(painter, blueprint);
    paintInside(painter);
    paintCaution(painter);
    for (const [row, part] of readAstern().entries()) {
      paintLeader(painter, part, { row, isAstern: true });
    }
    for (const [row, part] of readAhead().entries()) {
      paintLeader(painter, part, { row, isAstern: false });
    }
  },
});
