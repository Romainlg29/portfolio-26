// The panels' legends for a headset, as sharp as they were painted: it draws
// level 1, whose own are a quarter as wide
// node pipeline/legends.js

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { toAvif } from "../../hangar/pipeline/pack/textures.js";
import { LEVELS } from "./levels.js";
import { TEXTURES, TOOLS } from "./paths.js";

const PARTS = ["color", "glow"];

await mkdir(TEXTURES, { recursive: true });

for (const part of PARTS) {
  const source = sharp(path.join(TOOLS, `textures/cockpit_legends_worn_${part}.png`));
  const image = await toAvif(source, LEVELS[0].textureQuality, true);

  await writeFile(path.join(TEXTURES, `legends_${part}.avif`), image);
  console.log(`legends_${part}: ${Math.round(image.length / 1000)} kB`);
}
