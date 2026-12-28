import { Quaternion, Vector3 } from "three";
import { shades } from "@/consoles/theme";
import type { Combat } from "../combat/Combat";
import { PARTS, WHOLE } from "../combat/parts";

/** The page is drawn in these units, whatever the canvas has in pixels. */
export const PAGE_WIDTH = 1000;

/** Of the arena: the rings, and how far the page reaches. */
const RING_SHARES = [5 / 24, 5 / 12, 5 / 6] as const;
const SHOWN_SHARE = 11 / 12;
/** A dogfight's arena, before there is word of any. */
const USUAL_ARENA_METERS = 12_000;
const TEXT = 'px "B612 Mono", monospace';

const STORES: Readonly<Record<string, string>> = {
  aam_long_range: "RADAR",
  aam_short_range: "HEAT",
  gbu_small: "BOMB",
  fuel_tank: "TANK",
  cruise_missile: "CRUISE",
};

/** The jet from above, half of a square wide, for what is broken: as `PARTS`. */
const OUTLINES: readonly (readonly number[])[] = [
  [-0.16, -0.05, -0.16, 0.62, -0.8, 0.56, -0.8, 0.46],
  [0.16, -0.05, 0.16, 0.62, 0.8, 0.56, 0.8, 0.46],
  [-0.02, 0.36, -0.02, 0.84, -0.14, 0.84, -0.14, 0.36],
  [0.02, 0.36, 0.02, 0.84, 0.14, 0.84, 0.14, 0.36],
  [0, -1, 0.09, -0.62, -0.09, -0.62],
];
const FUSELAGE = [-0.09, -0.58, 0.09, -0.58, 0.14, 0.32, -0.14, 0.32] as const;
/** Under this much of it, a part is about to go. */
const WEAK = 0.5;
const PLAN_UNITS = 74;

const nose = new Vector3();
const away = new Vector3();
const facing = new Vector3();
const other = new Quaternion();

/** The plot: north turns, and the nose is always up. */
type Plot = {
  x: number;
  y: number;
  reachMeters: number;
  unitsAMeter: number;
  heading: number;
};

type Point = { x: number; y: number };

const placeOn = (plot: Plot, { x, z }: Vector3): Point => {
  const across = Math.cos(plot.heading) * x - Math.sin(plot.heading) * z;
  const down = Math.sin(plot.heading) * x + Math.cos(plot.heading) * z;

  return {
    x: plot.x + across * plot.unitsAMeter,
    y: plot.y + down * plot.unitsAMeter,
  };
};

const paintRings = (
  context: CanvasRenderingContext2D,
  plot: Plot,
  { own, arenaMeters }: Combat,
): void => {
  context.lineWidth = 2;
  context.strokeStyle = shades.line;
  for (const share of RING_SHARES) {
    context.beginPath();
    context.arc(
      plot.x,
      plot.y,
      share * plot.reachMeters * plot.unitsAMeter,
      0,
      Math.PI * 2,
    );
    context.stroke();
  }

  if (arenaMeters === 0) return;

  const middle = placeOn(plot, away.copy(own.position).negate());

  context.strokeStyle = shades.dim;
  context.setLineDash([14, 12]);
  context.beginPath();
  context.arc(
    middle.x,
    middle.y,
    arenaMeters * plot.unitsAMeter,
    0,
    Math.PI * 2,
  );
  context.stroke();
  context.setLineDash([]);
};

/** A jet from above, its nose the way it flies. */
const paintJet = (
  context: CanvasRenderingContext2D,
  { x, y }: Point,
  radians: number,
  color: string,
): void => {
  context.save();
  context.translate(x, y);
  context.rotate(radians);
  context.strokeStyle = color;
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(-15, 14);
  context.lineTo(0, -18);
  context.lineTo(15, 14);
  context.lineTo(0, 6);
  context.closePath();
  context.stroke();
  context.restore();
};

const paintOthers = (
  context: CanvasRenderingContext2D,
  plot: Plot,
  { own, foe, view, toFoe, missiles }: Combat,
): void => {
  if (view?.foe) {
    facing.set(0, 0, -1).applyQuaternion(other.copy(foe.attitude));

    const radians = Math.atan2(facing.x, -facing.z) - plot.heading;

    paintJet(context, placeOn(plot, toFoe), radians, shades.bright);
  }

  for (const { follower, isYours } of missiles.values()) {
    const { x, y } = placeOn(
      plot,
      away.subVectors(follower.position, own.position),
    );

    context.fillStyle = isYours ? shades.bright : shades.threat;
    context.beginPath();
    context.arc(x, y, isYours ? 5 : 9, 0, Math.PI * 2);
    context.fill();
  }
};

/** What is left on each hardpoint, and which of it goes next. */
const paintLoad = (
  context: CanvasRenderingContext2D,
  { view }: Combat,
): void => {
  if (!view) return;

  const { stores, weapon, rounds, decoys } = view.you;
  const counts = new Map<string, number>();

  for (const store of Object.values(stores)) {
    counts.set(store, (counts.get(store) ?? 0) + 1);
  }
  counts.set(weapon, counts.get(weapon) ?? 0);

  const rows = [
    ...[...counts].map(([store, count]) => ({
      name: STORES[store] ?? store,
      count,
      isChosen: store === weapon,
    })),
    { name: "GUN", count: rounds, isChosen: false },
    { name: "FLARES", count: decoys, isChosen: false },
  ];

  context.font = `30${TEXT}`;
  for (const [index, { name, count, isChosen }] of rows.entries()) {
    const y = 66 + index * 46;

    context.fillStyle = isChosen ? shades.bright : shades.dim;
    context.textAlign = "left";
    context.fillText(name, 36, y);
    context.textAlign = "right";
    context.fillText(String(count), 250, y);
    if (isChosen) context.fillRect(16, y - 14, 6, 28);
  }
};

const paintState = (
  context: CanvasRenderingContext2D,
  { own }: Combat,
): void => {
  const rows = [
    ["THRUST", `${Math.round(own.throttle * 100)}`],
    ["LOAD", `${own.loadFactor.toFixed(1)} G`],
  ] as const;

  context.font = `30${TEXT}`;
  for (const [index, [name, value]] of rows.entries()) {
    const y = 66 + index * 46;

    context.fillStyle = shades.dim;
    context.textAlign = "left";
    context.fillText(name, 750, y);
    context.fillStyle = shades.body;
    context.textAlign = "right";
    context.fillText(value, 964, y);
  }
};

const trace = (
  context: CanvasRenderingContext2D,
  { x, y }: Point,
  outline: readonly number[],
): void => {
  context.beginPath();
  for (let i = 0; i < outline.length; i += 2) {
    context.lineTo(
      x + outline[i]! * PLAN_UNITS,
      y + outline[i + 1]! * PLAN_UNITS,
    );
  }
  context.closePath();
};

/** The jet's own parts from above: whole, holed, or gone. */
const paintParts = (
  context: CanvasRenderingContext2D,
  middle: Point,
  { view }: Combat,
): void => {
  const airframe = view?.you.airframe ?? WHOLE;

  context.lineWidth = 3;
  trace(context, middle, FUSELAGE);
  context.fillStyle = shades.dim;
  context.fill();
  for (const index of PARTS.keys()) {
    const wholeness = airframe[index]!;

    trace(context, middle, OUTLINES[index]!);
    if (wholeness > 0) {
      context.fillStyle =
        wholeness >= 1
          ? shades.dim
          : wholeness > WEAK
            ? shades.bright
            : shades.threat;
      context.fill();
    } else {
      context.strokeStyle = shades.threat;
      context.setLineDash([7, 7]);
      context.stroke();
      context.setLineDash([]);
    }
  }
};

/** Draws the main screen's page: who is where, what is left, how the jet is. */
export const paintTactical = (
  context: CanvasRenderingContext2D,
  combat: Combat,
  height: number,
): void => {
  nose.set(0, 0, -1).applyQuaternion(combat.own.attitude);

  const reachMeters = combat.arenaMeters || USUAL_ARENA_METERS;
  const plot: Plot = {
    x: PAGE_WIDTH / 2,
    y: height * 0.46,
    reachMeters,
    unitsAMeter: (height * 0.62) / (reachMeters * SHOWN_SHARE),
    heading: Math.atan2(nose.x, -nose.z),
  };

  context.fillStyle = shades.screen;
  context.fillRect(0, 0, PAGE_WIDTH, height);
  context.textBaseline = "middle";
  context.save();
  context.beginPath();
  context.rect(270, 0, 460, height);
  context.clip();
  paintRings(context, plot, combat);
  paintOthers(context, plot, combat);
  paintJet(context, plot, 0, shades.body);
  context.restore();
  paintLoad(context, combat);
  paintState(context, combat);
  paintParts(context, { x: 857, y: height - 88 }, combat);
};
