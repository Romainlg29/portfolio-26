import type { Painter } from "@/consoles";
import type { Shade } from "@/consoles/theme";
import {
  engineReadings,
  type EngineSide,
  MAXIMUM_THROTTLE,
  toCelsius,
} from "../../engines";
import { readEngine, readStatus } from "../../power";
import { flight } from "../../settings";
import type { Box, Page, Tile } from "../tile";
import { say } from "../useCockpit";
import {
  engineTraces,
  fanTurns,
  TRACE_LENGTH,
  type TracedReading,
} from "./engineTraces";
import { line } from "./pictures/marks";
import { NODES, pressNode } from "./powerNodes";

const DIAL = { y: 48, width: 146, height: 150, radius: 58, middleY: 109 };
const DIAL_X: Readonly<Record<EngineSide, number>> = { left: 20, right: 554 };
/** The dial's scale: three quarters of a circle, open at its foot. */
const FROM = Math.PI * 0.75;
const SWEEP = Math.PI * 1.5;
const MARKS = 40;
/** From here on the fan is as good as at its limit. */
const LIMIT_MARK = 37;
const BLADES = 16;
const FAN_RADIUS = 41;

const at = (
  middle: { x: number; y: number },
  angle: number,
  radius: number,
): [number, number] => [
  middle.x + Math.cos(angle) * radius,
  middle.y + Math.sin(angle) * radius,
];

const paintScale = (
  painter: Painter,
  middle: { x: number; y: number },
  share: number,
): void => {
  const { radius } = DIAL;

  for (let mark = 0; mark <= MARKS; mark += 1) {
    const angle = FROM + (SWEEP * mark) / MARKS;
    const isPassed = mark / MARKS <= share && share > 0;
    const reach = mark % 4 === 0 ? 7 : 4;
    const shade: Shade =
      mark >= LIMIT_MARK ? "threat" : isPassed ? "bright" : "dim";

    painter.stroke(
      [...at(middle, angle, radius), ...at(middle, angle, radius - reach)],
      shade,
      1.2,
    );
  }
  if (share <= 0) return;

  line(painter, { shade: "bright", thickness: 4 }, (path) =>
    path.arc(middle.x, middle.y, 47, FROM, FROM + SWEEP * Math.min(share, 1)),
  );
};

/** The fan as one sees it from ahead, turned as far as it has. */
const paintFan = (
  painter: Painter,
  middle: { x: number; y: number },
  side: EngineSide,
  shade: Shade,
): void => {
  line(painter, { shade, thickness: 1.4 }, (path) => {
    for (let blade = 0; blade < BLADES; blade += 1) {
      const angle = (blade * Math.PI * 2) / BLADES + fanTurns[side];
      const [rootX, rootY] = at(middle, angle, FAN_RADIUS * 0.28);
      const [bendX, bendY] = at(middle, angle, FAN_RADIUS * 0.7);
      const [tipX, tipY] = at(middle, angle + 0.42, FAN_RADIUS);

      path.moveTo(rootX, rootY);
      path.quadraticCurveTo(bendX, bendY, tipX, tipY);
    }
  });
  painter.ring(middle, FAN_RADIUS, shade);
  painter.ring(middle, FAN_RADIUS * 0.28, shade);
};

const percent = (share: number): string => `${Math.round(share * 100)} %`;

/** One engine: its fan, how fast it turns, and a press to start or stop it. */
const dialTile = (side: EngineSide): Tile => {
  const status = readStatus();
  const { name, isSet } = NODES[side];
  const isTurned = isSet(status);
  const verb = isTurned ? "STOP" : "START";
  const state = readEngine(status, side);

  return {
    id: `engine-${side}`,
    spoken: `${name}, ${state.toLowerCase()}: ${verb.toLowerCase()}`,
    box: {
      x: DIAL_X[side],
      y: DIAL.y,
      width: DIAL.width,
      height: DIAL.height,
    },
    text: name,
    value: state,
    isOn: isTurned,
    draw: (painter, { box }, isActive) => {
      const { fanShare } = engineReadings[side];
      const middle = { x: box.x + box.width / 2, y: DIAL.middleY };
      const centered = { align: "center" } as const;

      paintScale(painter, middle, fanShare);
      paintFan(painter, middle, side, fanShare > 0.01 ? "body" : "dim");
      painter.text(percent(fanShare), middle.x, middle.y + 53, {
        ...centered,
        size: 15,
        isMono: true,
        shade: fanShare > 0 ? "bright" : "dim",
      });
      painter.text(`${name}: ${verb.toLowerCase()}`, middle.x, 185, {
        ...centered,
        size: 12.5,
        shade: isActive || !isTurned ? "bright" : "body",
      });
    },
    activate: () => pressNode(side),
  };
};

const PLOT = { x: 176, width: 368, height: 36, gap: 4, top: 48 } as const;
/** The rest of a plot's width is for its name and what it reads now. */
const DRAWN_WIDTH = 252;

type Plot = {
  name: string;
  reading: TracedReading;
  /** What the plot's foot and its top stand for */
  low: number;
  high: number;
  read: () => string;
  shade: Shade;
};

const PLOTS: readonly Plot[] = [
  {
    name: "Turbine speed",
    reading: "coreShare",
    low: 0,
    high: 1.05,
    read: () =>
      percent(
        Math.max(engineReadings.left.coreShare, engineReadings.right.coreShare),
      ),
    shade: "bright",
  },
  {
    name: "Exhaust heat",
    reading: "exhaustKelvins",
    low: 270,
    high: 2100,
    read: () =>
      `${Math.round(toCelsius(engineReadings.exhaustKelvins) / 5) * 5} °C`,
    shade: "threat",
  },
  {
    name: "Fuel flow",
    reading: "fuel",
    low: 0,
    high: 6.2,
    read: () => `${engineReadings.fuelKilogramsPerSecond.toFixed(1)} kg/s`,
    shade: "bright",
  },
];

const paintTrace = (
  painter: Painter,
  values: readonly number[],
  box: Box,
  { low, high, shade }: Pick<Plot, "low" | "high" | "shade">,
): void => {
  if (values.length < 2) return;

  const start = box.x + DRAWN_WIDTH * (1 - (values.length - 1) / TRACE_LENGTH);

  line(painter, { shade, thickness: 1.5 }, (path) => {
    for (const [index, value] of values.entries()) {
      const share = Math.min(Math.max((value - low) / (high - low), 0), 1);

      path.lineTo(
        start + (DRAWN_WIDTH * index) / TRACE_LENGTH,
        box.y + box.height - 3 - share * (box.height - 6),
      );
    }
  });
};

const paintPlot = (painter: Painter, plot: Plot, index: number): void => {
  const { x, width, height, gap, top } = PLOT;
  const box = { x, y: top + index * (height + gap), width, height };
  const words = x + DRAWN_WIDTH + 10;

  for (let part = 1; part < 6; part += 1) {
    const across = x + (DRAWN_WIDTH * part) / 6;

    painter.stroke([across, box.y, across, box.y + height], "faint");
  }
  paintTrace(painter, engineTraces.right[plot.reading], box, {
    ...plot,
    shade: "dim",
  });
  paintTrace(painter, engineTraces.left[plot.reading], box, plot);
  painter.outline(box, "line");
  painter.text(plot.name, words, box.y + 11, { size: 10.5 });
  painter.text(plot.read(), words, box.y + 26, {
    size: 13,
    isMono: true,
    shade: plot.shade,
  });
};

/** Where the lever is put, by its name. */
const THROTTLES = [
  { id: "idle", name: "Idle", throttle: 0 },
  { id: "half", name: "Half", throttle: 0.5 },
  { id: "full", name: "Full", throttle: 0.99 },
  { id: "reheat", name: "Burner", throttle: MAXIMUM_THROTTLE },
] as const;
const KEYS = { y: 170, height: 28, gap: 5 } as const;

const throttleTiles = (): readonly Tile[] => {
  const { throttle: now } = flight.values;
  const count = THROTTLES.length;
  const width = (PLOT.width + KEYS.gap) / count - KEYS.gap;

  return THROTTLES.map(({ id, name, throttle }, index) => ({
    id: `throttle-${id}`,
    spoken: `Throttle, ${name.toLowerCase()}`,
    box: {
      x: PLOT.x + index * (width + KEYS.gap),
      y: KEYS.y,
      width,
      height: KEYS.height,
    },
    text: name,
    value: null,
    isOn: Math.abs(now - throttle) < 0.01,
    isPlain: true,
    textSize: 13,
    activate: () => {
      flight.set({ throttle });
      say(`Throttle: ${name.toLowerCase()}`);
    },
  }));
};

/** Both engines as on a test stand: started, watched and run up from here. */
export const testBenchPage: Page = {
  tiles: () => [dialTile("left"), ...throttleTiles(), dialTile("right")],
  paint: (painter) => {
    for (const [index, plot] of PLOTS.entries()) {
      paintPlot(painter, plot, index);
    }
  },
};
