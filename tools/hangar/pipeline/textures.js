// The baked light and the legends: from what Blender wrote to what the page loads
// node pipeline/textures.js --in <dir of webp and exr> --out <dir>

import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { encodeEnvironment, GAIN } from "./environment.js";
import { toAvif } from "./pack/textures.js";

const QUALITY = 52;
/** The visitor is close to the desk alone. */
const CLOSE = /_desk\.|^legends/;
const CLOSE_QUALITY = 54;
/** Numbers in three channels that have nothing to do with each other. */
const NUMBERS = /^tunnel_plate/;
const NUMBERS_QUALITY = 39;
/** `desk.glb` has these already. */
const UNUSED = /^legends_qwerty/;
const MANIFEST = "lighting.json";

const { values } = parseArgs({ options: { in: { type: "string" }, out: { type: "string" } } });

sharp.concurrency(2);
await mkdir(values.out, { recursive: true });

const kilobytes = (bytes) => `${(bytes / 1e3).toFixed(1)} kB`;
const renamed = (file) => file.replace(/\.(?:webp|exr)$/, ".avif");
/** The brightest light of each environment, by the name of its state. */
const brightest = {};

for (const file of (await readdir(values.in)).toSorted()) {
  if (UNUSED.test(file) || !/\.(?:webp|exr|avif)$/.test(file)) continue;

  const from = path.join(values.in, file);
  const to = path.join(values.out, renamed(file));

  if (file.endsWith(".avif")) {
    // Made by an earlier run: a second one would only spoil it
    if (from !== to) await copyFile(from, to);
    continue;
  }

  let image;

  if (file.endsWith(".exr")) {
    const { avif, max } = await encodeEnvironment(await readFile(from));

    image = avif;
    brightest[file.split("_")[0]] = max;
  } else {
    const quality = CLOSE.test(file) ? CLOSE_QUALITY : QUALITY;
    const isNumbers = NUMBERS.test(file);

    image = await toAvif(sharp(from).removeAlpha(), isNumbers ? NUMBERS_QUALITY : quality, !isNumbers);
  }

  await writeFile(to, image);
  console.log(`${path.basename(to)}: ${kilobytes(image.length)}`);
}

const readManifest = async (folder) => JSON.parse(await readFile(path.join(folder, MANIFEST), "utf8"));

const manifest = await readManifest(values.in);
/** What an environment that was not made anew had. */
const published = await readManifest(values.out).catch(() => null);

manifest.encoding = manifest.encoding.replace("WebP", "AVIF");
manifest.environment_gain = GAIN;
if (manifest.floor_occlusion) manifest.floor_occlusion.file = renamed(manifest.floor_occlusion.file);

for (const [name, state] of Object.entries(manifest.states)) {
  state.environment = renamed(state.environment);
  state.environment_max = brightest[name] ?? state.environment_max ?? published?.states[name].environment_max;
  for (const map of Object.values(state.maps)) map.file = renamed(map.file);
}

await writeFile(path.join(values.out, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
