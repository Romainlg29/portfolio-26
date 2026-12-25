// Every check, on every level there is

import { existsSync } from "node:fs";
import path from "node:path";
import { Logger } from "@gltf-transform/core";
import { LEVELS, STORES } from "../pipeline/levels.js";
import { createIO } from "../pipeline/optimize.js";
import { checkAnchors } from "./anchors.js";
import { FIGHTER, loadAeronautic } from "./aeronautic.js";
import { checkBudgets } from "./budgets.js";
import { checkControls } from "./controls.js";
import { checkFlying } from "./flying.js";
import { checkGeometry, compareBounds, outsideOf } from "./geometry.js";
import { checkFacing, checkLooks } from "./looks.js";
import { isShown, leaveGround, loadModel } from "./model.js";
import { readPaints } from "./paint.js";
import { checkScreens } from "./screens.js";
import { checkStability } from "./stability.js";

/** What moves out of the way in flight: the rest every level draws. */
const poseFlying = (libraries, model) => {
  const { core, controls } = libraries;
  const flight = new core.Flight({ gear: 0, throttle: 1 });
  const rig = new controls.Airframe(model.scene, { animations: model.animations, flight });

  controls.gear(rig);
  rig.update(60);
  leaveGround(model.scene);
  model.scene.updateMatrixWorld(true);
};

/** Level 4 has no part to find: what is asked of it is asked of its shape. */
const RIGGED_LEVELS = 4;
const BOUNDS_TOLERANCE_METERS = [0, 0.05, 0.06, 0.12, 0.15];

const runLevel = async (context, level) => {
  const { libraries, directory, io, only } = context;
  const file = path.join(directory, `jet-${level}.glb`);

  if (!existsSync(file)) return { level, checks: { file: { problems: [`${file} is not there`] } } };

  // A rig moves its model, so every check that makes one gets one of its own
  const model = () => loadModel(libraries, file, level);
  const reference = () => loadModel(libraries, FIGHTER, -1);
  const document = await io.read(file);
  const checks = {};
  const check = async (name, run) => {
    if (only && !only.includes(name)) return;

    try {
      checks[name] = await run();
    } catch (error) {
      checks[name] = { problems: [`could not be run: ${error.message}`], error };
    }
  };

  await check("budgets", async () => checkBudgets(await model(), document, LEVELS[level]));
  await check("geometry", async () => checkGeometry(libraries, await model()));

  if (level < RIGGED_LEVELS) {
    await check("controls", async () => checkControls(libraries, await reference(), await model()));
    await check("flying", async () => checkFlying(libraries, await reference(), await model()));
    await check("anchors", async () => checkAnchors(libraries, await reference(), await model()));
  } else {
    await check("one mesh", async () => {
      const { drawCalls } = await checkBudgets(await model(), document, LEVELS[level]);

      return { problems: drawCalls === 1 ? [] : [`${drawCalls} meshes, not one`], summary: "one mesh" };
    });
  }

  if (level < 2) await check("screens", async () => checkScreens(libraries, await model()));
  if (level < 3) await check("stability", async () => checkStability(libraries, await model()));

  await check("facing", async () => {
    const seen = await model();

    return checkFacing(libraries, seen, outsideOf(libraries, seen, isShown));
  });

  const flown = await model();

  poseFlying(libraries, flown);

  const own = { model: flown, paints: await readPaints(document), box: outsideOf(libraries, flown, isShown) };
  const before = context.before;

  if (before && before.model.level === level - 1) {
    await check("bounds", () => ({
      problems: compareBounds(before.box, own.box, BOUNDS_TOLERANCE_METERS[level]),
      summary: "",
    }));
    await check("looks", () => checkLooks(libraries, before, own, before.box, LEVELS[level].switchMeters));
  }

  context.before = own;

  return { level, checks };
};

/** The missiles and trolleys: nothing in them moves, so only what they are made of. */
const runStores = async ({ libraries, directory, io, only }) => {
  const file = path.join(directory, "stores.glb");

  if (!existsSync(file)) return { name: "stores", checks: { file: { problems: [`${file} is not there`] } } };

  const model = await loadModel(libraries, file, 0);
  const box = outsideOf(libraries, model, isShown);

  if (box.isEmpty()) return { name: "stores", checks: { file: { problems: ["there is nothing in it"] } } };

  const checks = {
    budgets: await checkBudgets(model, await io.read(file), STORES),
    geometry: checkGeometry(libraries, model),
    facing: checkFacing(libraries, model, box),
  };

  return {
    name: "stores",
    checks: Object.fromEntries(Object.entries(checks).filter(([name]) => !only || only.includes(name))),
  };
};

/**
 * Check the levels in a directory.
 * @param {{ directory: string, levels: readonly number[], stores?: boolean, only?: readonly string[] }} options
 */
export const runChecks = async ({ directory, levels, stores = false, only }) => {
  const libraries = await loadAeronautic();
  const io = await createIO();
  const results = [];
  const context = { libraries, directory, io: io.setLogger(new Logger(Logger.Verbosity.ERROR)), only, before: null };

  for (const level of levels) results.push({ name: `level ${level}`, ...(await runLevel(context, level)) });

  if (stores) results.push(await runStores(context));

  return results;
};
