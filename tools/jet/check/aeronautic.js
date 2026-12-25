// aeronautic from its sources, built in a copy: its clone is never written to

import { execFileSync } from "node:child_process";
import { cpSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SOURCE = process.env.AERONAUTIC_SOURCE ?? "/home/user/romainlg29/aeronautic";
const COPY = process.env.AERONAUTIC_COPY ?? "/tmp/jet/aeronautic";
const PNPM = ["-y", "pnpm@11.9.0"];

/** The rig everything is compared with. */
export const FIGHTER = path.join(SOURCE, "apps/docs/public/fighter.glb");

const LAST_BUILT = path.join(COPY, "packages/flight-model/dist/index.js");

const build = () => {
  console.error(`Building aeronautic in ${COPY}…`);
  cpSync(SOURCE, COPY, {
    recursive: true,
    filter: (from) => !/\/(node_modules|dist|\.git)$/.test(from),
  });

  const run = (...options) =>
    execFileSync("npx", [...PNPM, ...options], { cwd: COPY, stdio: ["ignore", "ignore", "inherit"] });

  run("install", "--frozen-lockfile", "--filter", "./packages/*", "--filter", "aeronautic-workspace");
  run("build");
};

const load = (file) => import(pathToFileURL(path.join(COPY, file)).href);

/**
 * The libraries, with the very three they were built against: an anchor is told
 * from a position by `instanceof`.
 */
export const loadAeronautic = async () => {
  if (!existsSync(LAST_BUILT)) build();

  const three = "packages/controls/node_modules/three";
  const [core, controls, flightModel, wingVapor, lights, afterburner, main, loader, decoder] =
    await Promise.all([
      load("packages/core/dist/index.js"),
      load("packages/controls/dist/index.js"),
      load("packages/flight-model/dist/index.js"),
      load("packages/wing-vapor/dist/index.js"),
      load("packages/lights/dist/index.js"),
      load("packages/afterburner/dist/index.js"),
      load(`${three}/build/three.module.js`),
      load(`${three}/examples/jsm/loaders/GLTFLoader.js`),
      load(`${three}/examples/jsm/libs/meshopt_decoder.module.js`),
    ]);

  return {
    core,
    controls,
    flightModel,
    wingVapor,
    lights,
    afterburner,
    THREE: main,
    GLTFLoader: loader.GLTFLoader,
    MeshoptDecoder: decoder.MeshoptDecoder,
  };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!existsSync(LAST_BUILT)) build();

  console.log(COPY);
}
