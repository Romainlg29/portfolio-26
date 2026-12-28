import type { Painter } from "@/consoles";
import {
  areEnginesOn,
  type PowerStatus,
  readStatus,
  switchEverything,
  usePower,
} from "../../power";
import type { Box, Page, Tile } from "../tile";
import { isOn } from "../useCockpit";
import { line } from "./pictures/marks";
import {
  type NodeId,
  nextNode,
  NODES,
  type PowerNode,
  pressNode,
} from "./powerNodes";

/** Three rows, under each other. */
const ROWS = [50, 102, 154] as const;
const HEIGHT = 44;
const middleOf = (row: number): number => ROWS[row]! + HEIGHT / 2;
const [TOP, MIDDLE, BOTTOM] = [middleOf(0), middleOf(1), middleOf(2)];

/** Each column's left and width, from what gives power to what takes it. */
const SOURCES = { x: 20, width: 92 } as const;
const MASTER = { x: 160, width: 76 } as const;
const ENGINES = { x: 260, width: 100 } as const;
const GENERATORS = { x: 380, width: 100 } as const;
const USERS = { x: 540, width: 160 } as const;
/** The two rails that all the wires come to. */
const RAIL = { y: ROWS[0], width: 8, height: BOTTOM + HEIGHT / 2 - ROWS[0] };
const FIRST_RAIL = 130;
const MAIN_RAIL = 504;
/** Where the wires to both engines part. */
const FORK = 248;
/** Over the engines, for what the cables and the small turbine feed at once. */
const BYPASS = 44;

const boxAt = (
  { x, width }: { x: number; width: number },
  row: number,
): Box => ({ x, y: ROWS[row]!, width, height: HEIGHT });

const PLACES: Readonly<Record<NodeId, Box>> = {
  battery: boxAt(SOURCES, 0),
  auxiliary: boxAt(SOURCES, 1),
  external: boxAt(SOURCES, 2),
  master: boxAt(MASTER, 1),
  left: boxAt(ENGINES, 0),
  right: boxAt(ENGINES, 2),
  "left-generator": boxAt(GENERATORS, 0),
  "right-generator": boxAt(GENERATORS, 2),
};
const AUTOMATIC: Box = {
  x: ENGINES.x,
  y: ROWS[1],
  width: GENERATORS.x + GENERATORS.width - ENGINES.x,
  height: HEIGHT,
};

const INSET = 9;

type Words = { name: string; state: string; isLive: boolean };

/** A name with its state under it, bright for a part that is awake. */
const paintWords = (
  painter: Painter,
  { x, y }: Box,
  { name, state, isLive }: Words,
): void => {
  painter.text(name, x + INSET, y + 15, {
    size: 12.5,
    shade: isLive ? "bright" : "body",
  });
  painter.text(state, x + INSET, y + 31, {
    size: 10.5,
    isMono: true,
    shade: isLive ? "body" : "dim",
  });
};

const nodeTile = (
  { id, name, read, isLive }: PowerNode,
  status: PowerStatus,
  isNext: boolean,
): Tile => {
  const state = read(status);
  const isAwake = isLive(status);

  return {
    id: `node-${id}`,
    spoken: `${name}, ${state.toLowerCase()}${isNext ? ", next" : ""}`,
    box: PLACES[id],
    text: name,
    value: state,
    isOn: isAwake,
    draw: (painter, { box }) => {
      paintWords(painter, box, { name, state, isLive: isAwake });
      if (isNext) painter.outline(box, "threat");
    },
    activate: () => pressNode(id),
  };
};

/** All of it by itself, one way or the other. */
const automaticTile = (): Tile => {
  const areOn = areEnginesOn();
  const isGoing = usePower.getState().automatic !== null;

  return {
    id: "automatic",
    spoken: areOn ? "Automatic shutdown" : "Automatic start",
    box: AUTOMATIC,
    text: areOn ? "SHUT DOWN" : "START ALL",
    value: null,
    isOn: isGoing,
    textSize: 15,
    look: areOn ? "plain" : "alarm",
    activate: switchEverything,
  };
};

const FLOW = { dash: 3, gap: 9, unitsPerSecond: 26 } as const;

/** One wire. What flows in it is seen to, from its first point to its last. */
const wire = (
  painter: Painter,
  isLive: boolean,
  points: readonly number[],
): void => {
  const { context } = painter;

  painter.stroke(points, isLive ? "dim" : "line", 2);
  if (!isLive) return;

  const { dash, gap, unitsPerSecond } = FLOW;

  context.save();
  context.lineDashOffset =
    -((performance.now() / 1000) * unitsPerSecond) % (dash + gap);
  line(
    painter,
    { shade: "bright", thickness: 2, dashes: [dash, gap] },
    (path) => {
      for (let i = 0; i < points.length; i += 2) {
        path.lineTo(points[i]!, points[i + 1]!);
      }
    },
  );
  context.restore();
};

const paintSources = (painter: Painter, status: PowerStatus): void => {
  const end = SOURCES.x + SOURCES.width;

  for (const [id, y] of [
    ["battery", TOP],
    ["auxiliary", MIDDLE],
    ["external", BOTTOM],
  ] as const) {
    wire(painter, NODES[id].isLive(status), [end, y, FIRST_RAIL, y]);
  }
};

const paintEngines = (painter: Painter, status: PowerStatus): void => {
  const { isPowered } = usePower.getState();
  const masterEnd = MASTER.x + MASTER.width;

  wire(painter, isPowered, [FIRST_RAIL + RAIL.width, MIDDLE, MASTER.x, MIDDLE]);
  for (const [side, y] of [
    ["left", TOP],
    ["right", BOTTOM],
  ] as const) {
    const { [side]: engine, [`${side}-generator` as const]: generator } = NODES;

    wire(painter, NODES.master.isLive(status), [
      masterEnd,
      MIDDLE,
      FORK,
      MIDDLE,
      FORK,
      y,
      ENGINES.x,
      y,
    ]);
    wire(painter, engine.isLive(status), [
      ENGINES.x + ENGINES.width,
      y,
      GENERATORS.x,
      y,
    ]);
    wire(painter, generator.isLive(status), [
      GENERATORS.x + GENERATORS.width,
      y,
      MAIN_RAIL,
      y,
    ]);
  }
};

/** What the power is for, with how each is. */
const readUsers = (): readonly Words[] => {
  const { isPowered, isMainPowered } = usePower.getState();
  const cooling = isOn("air-conditioning") ? "On" : "Off";

  return [
    { name: "Screens", state: isPowered ? "On" : "Dark", isLive: isPowered },
    {
      name: "Radar and sensors",
      state: isMainPowered ? "Standby" : "No power",
      isLive: isMainPowered,
    },
    {
      name: "Cooling",
      state: isMainPowered ? cooling : "No power",
      isLive: isMainPowered,
    },
  ];
};

const paintUsers = (painter: Painter): void => {
  for (const [row, words] of readUsers().entries()) {
    const box = boxAt(USERS, row);
    const y = middleOf(row);

    wire(painter, words.isLive, [MAIN_RAIL + RAIL.width, y, USERS.x, y]);
    painter.stroke(
      [box.x, box.y, box.x, box.y + HEIGHT],
      words.isLive ? "bright" : "line",
      2,
    );
    paintWords(painter, box, words);
  }
};

const paintRails = (painter: Painter, status: PowerStatus): void => {
  const { isPowered, isMainPowered } = usePower.getState();
  const middle = RAIL.width / 2;
  const isBypassed =
    NODES.external.isLive(status) || NODES.auxiliary.isLive(status);

  // The battery's alone lights the screens, and no more
  wire(painter, isBypassed || (isPowered && !isMainPowered), [
    FIRST_RAIL + middle,
    RAIL.y,
    FIRST_RAIL + middle,
    BYPASS,
    MAIN_RAIL + middle,
    BYPASS,
    MAIN_RAIL + middle,
    RAIL.y,
  ]);
  painter.fillBox(
    { x: FIRST_RAIL, ...RAIL },
    isPowered && (isBypassed || status.power.battery) ? "body" : "line",
  );
  painter.fillBox({ x: MAIN_RAIL, ...RAIL }, isMainPowered ? "body" : "line");
};

/**
 * The jet's power as a map: what gives it on the left, what takes it on the
 * right. Each part is its own switch, and what a start needs next is marked.
 */
export const powerMapPage: Page = {
  // What flows is seen to
  live: { milliseconds: 100, part: null, wholeEvery: 1, isOnGround: true },
  tiles: () => {
    const status = readStatus();
    const next = nextNode();

    return [
      ...Object.values(NODES).map((node) =>
        nodeTile(node, status, node.id === next),
      ),
      automaticTile(),
    ];
  },
  paint: (painter) => {
    const status = readStatus();

    paintSources(painter, status);
    paintEngines(painter, status);
    paintUsers(painter);
    paintRails(painter, status);
  },
};
