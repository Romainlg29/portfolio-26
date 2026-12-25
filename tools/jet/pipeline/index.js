// node pipeline/index.js [--in <dir>] [--out <dir>] [--level 0..4]… [--stores]

import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { LEVELS, STORES } from "./levels.js";
import { createIO, optimize } from "./optimize.js";
import { MODELS, RAW } from "./paths.js";

const { values } = parseArgs({
  options: {
    in: { type: "string", default: RAW },
    out: { type: "string", default: MODELS },
    level: { type: "string", multiple: true },
    stores: { type: "boolean", default: false },
  },
});

const chosen = values.level ?? (values.stores ? [] : ["0", "1", "2", "3", "4"]);
const jobs = chosen.map((level) => ({
  name: `jet-${level}`,
  level: LEVELS[Number(level)],
  index: Number(level),
}));

if (values.stores || !values.level) jobs.push({ name: "stores", level: STORES, index: 0 });

const megabytes = (bytes) => `${(bytes / 1e6).toFixed(2)} MB`;

const isEmpty = async (file) => {
  const io = await createIO();

  return (await io.read(file)).getRoot().listMeshes().length === 0;
};

await mkdir(values.out, { recursive: true });

for (const { name, level, index } of jobs) {
  const from = path.join(values.in, `${name}.glb`);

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

  const { before, after, fitted, repeats, mirrored, textures } = await optimize(
    from,
    path.join(values.out, `${name}.glb`),
    level,
    index,
  );

  console.log(
    `${name}: ${before.triangles} → ${after.triangles} triangles, ` +
      `${megabytes(before.bytes)} → ${megabytes(after.bytes)}, ` +
      `${repeats} repeats shared, textures at quality ${textures.quality}`,
  );

  if (fitted) {
    console.warn(
      `${name}: over its budget as built, ${fitted.from} triangles, ` +
        `reduced to ${fitted.to} at ${(fitted.errorMeters * 1000).toFixed(2)} mm of error`,
    );
  }

  if (mirrored.length > 0) console.warn(`${name}: mirrored by a scale: ${mirrored.join(", ")}`);
}
