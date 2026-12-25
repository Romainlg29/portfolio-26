// The whole chain: Blender, compression, checks
// node pipeline/build.js [--level 0..4]…

import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { RAW, TOOLS } from "./paths.js";

const PYTHON = process.env.BLENDER_PYTHON ?? "/opt/bl/bin/python";

const { values } = parseArgs({ options: { level: { type: "string", multiple: true } } });

const levels = values.level ?? ["0", "1", "2", "3", "4"];
const chosen = levels.flatMap((level) => ["--level", level]);
const isWhole = values.level === undefined;

const run = (command, ...options) => {
  console.log(`> ${[command, ...options].join(" ")}`);

  const { status } = spawnSync(command, options, { cwd: TOOLS, stdio: "inherit" });

  // Carry on: a level with a part missing is still worth looking at
  if (status !== 0) process.exitCode = status ?? 1;
};

run(PYTHON, "-m", "jet.export", ...chosen, ...(isWhole ? ["--stores"] : []), "--out", RAW);
run("node", "pipeline/index.js", ...chosen, ...(isWhole ? ["--stores"] : []));
run("node", "check/index.js", ...(isWhole ? [] : chosen));
