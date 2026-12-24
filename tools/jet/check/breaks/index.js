// Every check, shown a copy broken the one way it is for: one that says nothing
// is worth nothing

import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { dequantize } from "@gltf-transform/functions";
import { MODELS } from "../../pipeline/paths.js";
import { createIO } from "../../pipeline/optimize.js";
import { runChecks } from "../run.js";
import { BREAKS } from "./breaks.js";

const SCRATCH = "/tmp/jet/breaks";

const { values } = parseArgs({
  options: {
    models: { type: "string", default: MODELS },
    only: { type: "string", multiple: true },
  },
});

/** Every problem, less its numbers: they differ from one run to the next. */
const problemsIn = (results, name) =>
  new Set(results.flatMap(({ checks }) => checks[name]?.problems ?? []));

const io = await createIO();
const whole = new Map();

/** What was already wrong before anything was broken. */
const wrongBefore = async (levels, name) => {
  const key = `${name}|${levels}`;

  if (!whole.has(key)) {
    whole.set(key, problemsIn(await runChecks({ directory: values.models, levels, only: [name] }), name));
  }

  return whole.get(key);
};

const breakCopy = async ({ level, change }) => {
  rmSync(SCRATCH, { recursive: true, force: true });
  mkdirSync(SCRATCH, { recursive: true });

  for (const each of level > 0 ? [level - 1, level] : [level]) {
    const document = await io.read(path.join(values.models, `jet-${each}.glb`));

    if (each === level) {
      await document.transform(dequantize());
      await change(document);
    }

    for (const extension of document.getRoot().listExtensionsUsed()) {
      if (extension.extensionName === "EXT_meshopt_compression") extension.dispose();
    }

    await io.write(path.join(SCRATCH, `jet-${each}.glb`), document);
  }
};

let silent = 0;

for (const broken of BREAKS) {
  if (values.only && !values.only.includes(broken.check)) continue;

  const levels = broken.level > 0 ? [broken.level - 1, broken.level] : [broken.level];
  const before = await wrongBefore(levels, broken.check);

  await breakCopy(broken);

  const after = problemsIn(await runChecks({ directory: SCRATCH, levels, only: [broken.check] }), broken.check);
  const found = [...after].filter((problem) => !before.has(problem) && broken.says.test(problem));

  if (found.length === 0) silent++;

  console.log(`${found.length > 0 ? "✓" : "✗"} ${broken.check}: ${broken.name}`);
  console.log(`    ${found[0] ?? `said nothing of it; new: ${[...after].filter((each) => !before.has(each)).slice(0, 3).join(" | ") || "nothing"}`}`);
}

console.log(silent === 0 ? "Every check fails when it should." : `${silent} breaks went unseen.`);
process.exitCode = silent === 0 ? 0 : 1;
