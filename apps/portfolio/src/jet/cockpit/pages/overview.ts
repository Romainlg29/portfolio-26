import type { Painter } from "@/consoles";
import type { EngineSide } from "../../engines";
import { engineReadings } from "../../engines";
import { FULL_FUEL_KILOGRAMS, inFuelKilograms } from "../../fuel";
import { type Assignment, summarize, useLoadout } from "../../hardpoints";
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
import { area, JET_OUTLINE, line } from "./pictures/marks";

/** The jet from above, nose to the left, its wings folded in a little. */
const JET = { x: 360, y: 123, half: 196, spread: 0.54 } as const;
const LABEL = { width: 132, height: 26, gap: 5, top: 48 } as const;
const LEFT = 20;
const RIGHT = 700 - LABEL.width;

type Part = {
  id: string;
  name: string;
  state: string;
  isAwake: boolean;
  /** Where it is on the jet, from its middle */
  at: readonly [number, number];
  activate: () => void;
};

const engine = (side: EngineSide, y: number): Part => {
  const status = readStatus();

  return {
    id: `part-${side}`,
    name: side === "left" ? "Engine 1" : "Engine 2",
    state: readEngine(status, side),
    isAwake: status.phases[side] === "running",
    at: [112, y],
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
      at: [-74, -8],
      activate: () => readPage("checklist"),
    },
    {
      id: "part-canopy",
      name: "Canopy",
      state: isCanopyOpen ? "Open" : "Shut",
      isAwake: isCanopyOpen,
      at: [-118, -4],
      activate: toggleCanopy,
    },
    {
      id: "part-radar",
      name: "Radar",
      state: isMainPowered ? "Standby" : "Off",
      isAwake: isMainPowered,
      at: [-172, 0],
      activate: () => readPage("radar"),
    },
    {
      id: "part-oxygen",
      name: "Oxygen",
      state: hasOxygen ? "Ready" : "Off",
      isAwake: hasOxygen,
      at: [-98, 9],
      activate: () => readPage("systems"),
    },
    {
      id: "part-weapons",
      name: "Weapons",
      state: massKilograms === 0 ? "None" : `${massKilograms} kg`,
      isAwake: massKilograms > 0,
      at: [-12, 14],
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
      at: [58, -38],
      activate: () => readPage("systems"),
    },
    engine("left", -11),
    {
      id: "part-auxiliary",
      name: "APU",
      state: readAuxiliary(status),
      isAwake: isAuxiliaryRunning(status.power),
      at: [52, 0],
      activate: () => readPage("checklist"),
    },
    engine("right", 11),
    {
      id: "part-gear",
      name: "Gear",
      state: isOnWheels() ? "Down" : "Up",
      isAwake: isOnWheels(),
      at: [58, 38],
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

/** From a label's edge to its part, flat and then straight there. */
const paintLeader = (
  painter: Painter,
  { at: [x, y], isAwake }: Part,
  { row, isAhead }: { row: number; isAhead: boolean },
): void => {
  const edge = isAhead ? LEFT + LABEL.width : RIGHT;
  const from = rowY(row) + LABEL.height / 2;
  const to = { x: JET.x + x, y: JET.y + y };

  painter.stroke(
    [edge, from, edge + (isAhead ? 10 : -10), from, to.x, to.y],
    isAwake ? "dim" : "line",
  );
  painter.fillBox(
    { x: to.x - 2, y: to.y - 2, width: 4, height: 4 },
    isAwake ? "bright" : "dim",
  );
};

const paintSkin = (painter: Painter): void => {
  const trace = (path: CanvasRenderingContext2D): void => {
    for (const [across, along] of [...JET_OUTLINE, JET_OUTLINE[0]!]) {
      path.lineTo(
        JET.x + along * JET.half,
        JET.y + across * JET.half * JET.spread,
      );
    }
  };

  area(painter, "faint", trace);
  line(painter, { shade: "body", thickness: 1.2 }, trace);
};

type Block = readonly [x: number, y: number, width: number, height: number];

/** A box inside the jet, from its middle. */
const paintBlock = (
  painter: Painter,
  [x, y, width, height]: Block,
  isAwake: boolean,
): void => {
  const box = { x: JET.x + x, y: JET.y + y, width, height };

  painter.fillBox(box, isAwake ? "line" : "screen");
  painter.outline(box, isAwake ? "bright" : "dim");
};

const NOZZLE = { x: 150, length: 28 } as const;

/** An engine with its stages, and its fire as hot as it is. */
const paintEngine = (painter: Painter, side: EngineSide): void => {
  const y = side === "left" ? -11 : 11;
  const { coreShare, throttle } = engineReadings[side];
  const isTurned = coreShare > 0.01;

  paintBlock(painter, [80, y - 7, 70, 14], isTurned);
  for (let stage = 1; stage < 8; stage += 1) {
    const x = JET.x + 80 + stage * 7;

    painter.stroke(
      [x, JET.y + y - 7, x, JET.y + y + 7],
      isTurned ? "body" : "dim",
    );
  }
  if (!isTurned) return;

  const length = NOZZLE.length * (0.3 * coreShare + 0.7 * throttle);

  area(painter, "threat", (path) => {
    path.moveTo(JET.x + NOZZLE.x, JET.y + y - 5);
    path.lineTo(JET.x + NOZZLE.x + length, JET.y + y);
    path.lineTo(JET.x + NOZZLE.x, JET.y + y + 5);
  });
};

/** Both sides of the bay, a mark for each that carries something. */
const paintBay = (painter: Painter, assignment: Assignment): void => {
  for (const [index, id] of (
    ["bay-1", "bay-2", "bay-3", "bay-4", "bay-5", "bay-6"] as const
  ).entries()) {
    const across = 1 - (index % 3);

    paintBlock(
      painter,
      [index < 3 ? -44 : -10, across * 11 - 4, 30, 8],
      assignment[id] !== undefined,
    );
  }
};

const paintInside = (painter: Painter): void => {
  const { battery, isPowered, isMainPowered } = usePower.getState();
  const { power } = readStatus();
  const { assignment } = useLoadout.getState();

  // The line that all of it hangs on
  painter.stroke(
    [JET.x - 172, JET.y, JET.x + 80, JET.y],
    isPowered ? "bright" : "dim",
    1.6,
  );
  painter.ring({ x: JET.x - 118, y: JET.y }, 7, "body");
  paintBlock(painter, [-176, -4, 8, 8], isMainPowered);
  paintBlock(painter, [-86, -8, 24, 16], battery);
  paintBay(painter, assignment);
  paintBlock(painter, [42, -7, 20, 14], isAuxiliaryRunning(power));
  paintEngine(painter, "left");
  paintEngine(painter, "right");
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
export const overviewPage: Page = {
  tiles: () => [
    ...readAhead().map(partTile(LEFT)),
    ...readAstern().map(partTile(RIGHT)),
  ],
  paint: (painter) => {
    paintSkin(painter);
    paintInside(painter);
    paintCaution(painter);
    for (const [row, part] of readAhead().entries()) {
      paintLeader(painter, part, { row, isAhead: true });
    }
    for (const [row, part] of readAstern().entries()) {
      paintLeader(painter, part, { row, isAhead: false });
    }
  },
};
