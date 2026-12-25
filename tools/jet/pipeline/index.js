// node pipeline/index.js [--in <dir>] [--out <dir>] [--level 0..4]… [--stores] [--plan]

import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { LEVELS, PLAN, STORES } from "./levels.js";
import { createIO, optimize } from "./optimize.js";
import { MODELS, RAW } from "./paths.js";

const { values } = parseArgs({
  options: {
    in: { type: "string", default: RAW },
    out: { type: "string", default: MODELS },
    level: { type: "string", multiple: true },
    stores: { type: "boolean", default: false },
    plan: { type: "boolean", default: false },
  },
});

const isAll = !values.level && !values.stores && !values.plan;
const chosen = values.level ?? (!isAll ? [] : ["0", "1", "2", "3", "4"]);
const jobs = chosen.map((level) => ({
  name: `jet-${level}`,
  source: `jet-${level}`,
  level: LEVELS[Number(level)],
  index: Number(level),
}));

if (isAll || values.plan) jobs.push({ name: "jet-plan", source: "jet-3", level: PLAN, index: 3 });
if (isAll || values.stores) jobs.push({ name: "stores", source: "stores", level: STORES, index: 0 });

const megabytes = (bytes) => `${(bytes / 1e6).toFixed(2)} MB`;

const isEmpty = async (file) => {
  const io = await createIO();

  return (await io.read(file)).getRoot().listMeshes().length === 0;
};

await mkdir(values.out, { recursive: true });

for (const { name, source, level, index } of jobs) {
  const from = path.join(values.in, `${source}.glb`);

  if (!existsSync(from)) {
    console.error(`${name}: ${from} is not there; run python -m jet.export first`);
    process.exitCode = 2;
    continue;
  }

  if (await isEmpty(from)) {
    console.error(`${name}: there is nothing in ${from}, so what was published stays`);
    process.exitCode = 2;
    continue;
  }

  const { before, after, skin, fitted, repeats, mirrored, textureBytes } = await optimize(
    from,
    path.join(values.out, `${name}.glb`),
    level,
    index,
    path.join(values.in, "jet-0.glb"),
  );

  console.log(
    `${name}: ${before.triangles} → ${after.triangles} triangles, ` +
      `${megabytes(before.bytes)} → ${megabytes(after.bytes)}, ` +
      `${repeats} repeats shared, ${(textureBytes / 1e3).toFixed(0)} kB of textures`,
  );

  if (skin) {
    console.log(
      `${name}: level 0's skin in ${skin.triangles} triangles, ` +
        `at ${(skin.errorMeters * 1000).toFixed(2)} mm of error`,
    );
  }

  if (fitted) {
    console.warn(
      `${name}: over its budget as built, ${fitted.from} triangles, ` +
        `reduced to ${fitted.to} at ${(fitted.errorMeters * 1000).toFixed(2)} mm of error`,
    );
  }

  if (mirrored.length > 0) console.warn(`${name}: mirrored by a scale: ${mirrored.join(", ")}`);
}
