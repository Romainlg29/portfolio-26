// What the page loads, counted and held against the contract
// node pipeline/check.js

import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getBounds } from "@gltf-transform/functions";
import { createIO, NAMES } from "./io.js";

const PUBLIC = fileURLToPath(new URL("../../../apps/portfolio/public", import.meta.url));
const MODELS = path.join(PUBLIC, "models");
const TEXTURES = path.join(PUBLIC, "textures/hangar");

const MOST_TRIANGLES = 150_000;
const MOST_BYTES = 5_500_000;
const KEYS = 105;

const NEEDED = {
  hangar: ["FLOOR_Hangar", "HANGAR_Static", "HANGAR_Stores_West", "HANGAR_Stores_East", "HANGAR_Tunnel", "TUNNEL_Liner", "DOOR_Hangar_L", "DOOR_Hangar_R", "LIGHT_Strips", "LIGHT_Daylight", "LIGHT_Work", "HAZE_Strips", "HAZE_Daylight"],
  desk: ["DESK_Static", "SCREEN_Left", "SCREEN_Right", "KEY_KeyA", "KEY_Space", "KEY_Enter", "MOUSE_Body", "MOUSE_Button_L", "MOUSE_Button_R", "MOUSE_Wheel", "BUTTON_Jet", "BUTTON_Jet_Guard"],
  cables: ["CABLE_Armoured", "CABLE_Fittings"],
};

const problems = [];
const expect = (isTrue, problem) => isTrue || problems.push(problem);

const trianglesOf = (mesh) =>
  mesh.listPrimitives().reduce((sum, primitive) => sum + primitive.getIndices().getCount() / 3, 0);

const readAt = (attribute, index) => attribute.getElement(index, []);

/** A screen's lower left, seen by the visitor, must be (0, 1) in glTF. */
const checkScreen = (node) => {
  const [primitive] = node.getMesh().listPrimitives();
  const uv = primitive.getAttribute("TEXCOORD_0");
  const position = primitive.getAttribute("POSITION");
  const { size_m: size } = node.getExtras();

  for (let index = 0; index < position.getCount(); index += 1) {
    // The exporter turns the glass's own up, Blender's y, to glTF's -z
    const [x, , z] = readAt(position, index);
    const up = -z;
    const [u, v] = readAt(uv, index);

    expect(Math.abs(u - (x / size[0] + 0.5)) < 1e-3, `${node.getName()}: mirrored or stretched`);
    expect(Math.abs(v - (0.5 - up / size[1])) < 1e-3, `${node.getName()}: upside down`);
  }
  expect(primitive.getMaterial().getName() === "Screen", `${node.getName()}: not of Screen`);
};

const checkLightmapUv = (node) => {
  for (const primitive of node.getMesh().listPrimitives()) {
    if (!/Palette|Floor|Armour|Tunnel_Frame/.test(primitive.getMaterial().getName())) continue;

    const uv = primitive.getAttribute("TEXCOORD_1");

    expect(uv, `${node.getName()}: no lightmap coordinates`);

    if (!uv) continue;

    const inside = [...uv.getMinNormalized([]), ...uv.getMaxNormalized([])].every((x) => x >= -1e-3 && x <= 1.001);

    expect(inside, `${node.getName()}: lightmap coordinates leave the map`);
  }
};

const io = await createIO();
let triangles = 0;
let bytes = 0;

for (const name of NAMES) {
  const file = path.join(MODELS, `${name}.glb`);
  const root = (await io.read(file)).getRoot();
  const nodes = root.listNodes().filter((node) => node.getMesh());
  const names = new Set(root.listNodes().map((node) => node.getName()));
  const drawn = nodes.reduce((sum, node) => sum + trianglesOf(node.getMesh()), 0);
  const draws = nodes.reduce((sum, node) => sum + node.getMesh().listPrimitives().length, 0);
  const keys = nodes.filter((node) => node.getName().startsWith("KEY_"));
  const caps = new Set(keys.map((node) => node.getMesh()));
  const { min, max } = getBounds(root.listScenes()[0]);
  const { size } = await stat(file);

  triangles += drawn;
  bytes += size;

  for (const needed of NEEDED[name]) expect(names.has(needed), `${name}: ${needed} is missing`);
  for (const node of nodes) checkLightmapUv(node);
  for (const node of nodes) if (node.getName().startsWith("SCREEN_")) checkScreen(node);
  if (name === "desk") expect(keys.length === KEYS, `desk: ${keys.length} keys`);
  if (name === "hangar") {
    // The floor's own: the tunnel's rails are let into it
    const floor = getBounds(nodes.find((node) => node.getName() === "FLOOR_Hangar")).min[1];

    expect(Math.abs(floor + 2.426) < 0.02, `hangar: floor at ${floor}`);
  }

  console.log(
    `${name}: ${(size / 1e3).toFixed(0)} kB, ${drawn} triangles, ${draws} draws` +
      (keys.length ? `, ${draws - keys.length + caps.size} with the ${keys.length} keys instanced from ${caps.size} caps` : "") +
      `, from ${min.map((x) => x.toFixed(2))} to ${max.map((x) => x.toFixed(2))}`,
  );
}

const shared = { lit: 0, daylight: 0 };

for (const file of (await readdir(TEXTURES)).sort()) {
  const { size } = await stat(path.join(TEXTURES, file));
  const state = Object.keys(shared).find((each) => file.startsWith(each));

  if (state) shared[state] += size;
  else bytes += file.includes("azerty") ? 0 : size;
  console.log(`  ${file}: ${(size / 1e3).toFixed(0)} kB`);
}

for (const [state, size] of Object.entries(shared)) {
  console.log(`everything and ${state}: ${((bytes + size) / 1e6).toFixed(2)} MB`);
  expect(bytes + size <= MOST_BYTES, `${state}: over ${MOST_BYTES} bytes`);
}

console.log(`${triangles} triangles in all`);
expect(triangles <= MOST_TRIANGLES, `over ${MOST_TRIANGLES} triangles`);

for (const problem of new Set(problems)) console.error(`PROBLEM ${problem}`);

process.exitCode = problems.length > 0 ? 1 : 0;
