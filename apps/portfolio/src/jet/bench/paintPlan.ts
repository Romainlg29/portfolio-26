import type { Painter } from "@/consoles";
import { type Blueprint, paintBlueprint } from "../blueprint";
import {
  ENGINE_SIDES,
  engineReadings,
  type EngineSide,
  useEngines,
} from "../engines";
import { flight, useJetSettings } from "../settings";
import { type PlanSurface, shareOut } from "./planSurfaces";

/** Where the plan is on the screen: its middle, and how long the jet is. */
export const PLAN = { x: 142, y: 285, length: 262 } as const;

const LIT = "#f1f3f5";
/** Its lines are many: quieter than what is marked on them. */
const LINES_STRENGTH = 0.65;
/** What moves less than this has not left its place. */
const STILL = 0.02;

/** Places on the jet from above, `x, z` in metres. */
const CANOPY = { z: -4.15, halfWidth: 0.55, halfLength: 1.45 } as const;
const BAY = { from: -3.55, to: 2.65, halfWidth: 0.55 } as const;
const NOZZLE = { x: 0.75, z: 7.2, halfWidth: 0.42 } as const;
const POSITION_LIGHTS = [
  [-6.75, 5.3],
  [6.75, 5.3],
  [0, 7.75],
] as const;
const BEACON = [0, 3.7] as const;
const NOSE_LEG_Z = -6.2;
/** How far out and ahead the landing lights' beam is drawn. */
const BEAM = { halfWidth: 1.5, length: 2.3 } as const;

/** Draws in the jet's metres, `z` down the screen. */
type Pen = {
  context: CanvasRenderingContext2D;
  /** One of the screen's units, in metres */
  unit: number;
};

const drawings = new WeakMap<Blueprint, HTMLCanvasElement>();

/**
 * The jet's lines as a picture: they are thousands, and never change, so they
 * are drawn once and copied from then on.
 */
const drawingOf = (
  painter: Painter,
  blueprint: Blueprint,
  size: number,
): HTMLCanvasElement => {
  const before = drawings.get(blueprint);
  const scale = painter.context.canvas.width / painter.width;
  const pixels = Math.round(size * scale);

  if (before?.width === pixels) return before;

  const drawing = document.createElement("canvas");

  drawing.width = pixels;
  drawing.height = pixels;

  const context = drawing.getContext("2d")!;

  context.scale(scale, scale);
  paintBlueprint(
    { context },
    blueprint,
    { x: size / 2, y: size / 2 },
    PLAN.length,
  );
  drawings.set(blueprint, drawing);

  return drawing;
};

const fillAt = ({ context }: Pen, strength: number): void => {
  context.globalAlpha = strength;
  context.fill();
  context.globalAlpha = 1;
  context.stroke();
};

/** Fills what has left its place, the more the further it is out. */
const paintSurface = (pen: Pen, { part, outline }: PlanSurface): void => {
  const share = shareOut(part, flight.values);

  if (Math.abs(share) < STILL) return;

  const { context } = pen;

  context.beginPath();
  for (const [x, z] of outline) context.lineTo(x, z);
  context.closePath();
  fillAt(pen, 0.2 + 0.7 * Math.abs(share));
};

const paintOpenings = (pen: Pen): void => {
  const { isCanopyOpen, isBayOpen } = useJetSettings.getState();
  const { context } = pen;

  if (isCanopyOpen) {
    context.beginPath();
    context.ellipse(
      0,
      CANOPY.z,
      CANOPY.halfWidth,
      CANOPY.halfLength,
      0,
      0,
      Math.PI * 2,
    );
    fillAt(pen, 0.7);
  }
  if (isBayOpen) {
    context.beginPath();
    context.rect(
      -BAY.halfWidth,
      BAY.from,
      BAY.halfWidth * 2,
      BAY.to - BAY.from,
    );
    fillAt(pen, 0.45);
  }
};

/** A nozzle glows as its engine turns, and its flame is as long as its thrust. */
const paintEngine = (pen: Pen, side: EngineSide): void => {
  const { context } = pen;
  const { coreShare, throttle, reheatShare } = engineReadings[side];
  const x = side === "left" ? -NOZZLE.x : NOZZLE.x;
  const { z, halfWidth } = NOZZLE;
  const reach = 0.5 + throttle * 0.7 + reheatShare * 1.3;

  context.beginPath();
  context.rect(x - halfWidth, z - 1, halfWidth * 2, 1);
  fillAt(pen, 0.15 + 0.75 * coreShare);
  if (throttle <= STILL && reheatShare === 0) return;

  context.beginPath();
  context.moveTo(x - halfWidth * 0.7, z);
  context.lineTo(x, z + reach);
  context.lineTo(x + halfWidth * 0.7, z);
  fillAt(pen, reheatShare > 0 ? 0.9 : 0.15);
};

const paintLamp = (pen: Pen, [x, z]: readonly [number, number]): void => {
  const { context, unit } = pen;

  context.beginPath();
  context.arc(x, z, unit * 4, 0, Math.PI * 2);
  fillAt(pen, 1);
  context.beginPath();
  context.arc(x, z, unit * 9, 0, Math.PI * 2);
  context.stroke();
};

const paintLamps = (pen: Pen): void => {
  const { navigation, anticollision, landing } =
    useJetSettings.getState().lights;
  const { context } = pen;

  if (navigation) for (const at of POSITION_LIGHTS) paintLamp(pen, at);
  if (anticollision) paintLamp(pen, BEACON);
  if (!landing) return;

  context.beginPath();
  context.moveTo(0, NOSE_LEG_Z);
  context.lineTo(-BEAM.halfWidth, NOSE_LEG_Z - BEAM.length);
  context.lineTo(BEAM.halfWidth, NOSE_LEG_Z - BEAM.length);
  context.closePath();
  fillAt(pen, 0.4);
};

/** The jet from above, what moves, turns, is open or is lit marked on it. */
export const paintPlan = (painter: Painter, blueprint: Blueprint): void => {
  const { context } = painter;
  const { phases } = useEngines.getState();
  const { x, y, length } = PLAN;
  const size = length + 6;
  const metres = blueprint.lengthMeters / length;
  const pen: Pen = { context, unit: metres };

  context.globalAlpha = LINES_STRENGTH;
  context.drawImage(
    drawingOf(painter, blueprint, size),
    x - size / 2,
    y - size / 2,
    size,
    size,
  );
  context.globalAlpha = 1;
  context.save();
  context.translate(x, y);
  context.scale(1 / metres, 1 / metres);
  context.translate(0, -blueprint.middleZ);
  context.fillStyle = LIT;
  context.strokeStyle = LIT;
  context.lineWidth = metres * 1.2;
  for (const surface of blueprint.surfaces) paintSurface(pen, surface);
  paintOpenings(pen);
  for (const side of ENGINE_SIDES) {
    if (phases[side] !== "off") paintEngine(pen, side);
  }
  paintLamps(pen);
  context.restore();
};
