// Two levels side by side at the distance one gives way to the other: the same
// outline, and the same light off it

import { isShown, meshesUnder, nameOf } from "./model.js";
import { paintAt } from "./paint.js";
import { draw, makeCamera } from "./raster.js";

const VIEWS = {
  above: [0, 1, 0.01],
  below: [0, -1, 0.01],
  ahead: [0, 0.05, -1],
  astern: [0, 0.1, 1],
  side: [1, 0.02, 0],
  quarter: [0.7, 0.45, -0.7],
  "low quarter": [-0.7, -0.4, 0.7],
};

/** A phone held level, or a screen: how many pixels high, over how wide a view. */
const SCREEN_PIXELS = 1080;
const FIELD_OF_VIEW_RADIANS = (45 * Math.PI) / 180;

const OUTLINE_PIXELS = 900;
const FACING_PIXELS = 720;
const LONGEST_PICTURE_PIXELS = 420;
const SAMPLES_ACROSS = 4;

/** The sun, a sky and a floor: directions, and how bright. */
const SUN = [0.45, 0.8, -0.4];
const SKY = 0.55;
const FLOOR = 0.12;

const normalized = (vector) => vector.map((value) => value / Math.hypot(...vector));
const dot = (left, right) => left[0] * right[0] + left[1] * right[1] + left[2] * right[2];

const sun = normalized(SUN);

/** Diffuse and one highlight, as near as a mean over a few pixels asks. */
const shade = ({ color, roughness, metalness }, normal, eye) => {
  const length = Math.hypot(...normal) || 1;
  const unit = normal.map((value) => value / length);
  const half = normalized(sun.map((value, axis) => value + eye[axis]));
  const lit = Math.max(dot(unit, sun), 0);
  const above = FLOOR + (SKY - FLOOR) * (0.5 + 0.5 * unit[1]);
  const alpha = Math.max(roughness * roughness, 0.02);
  const shine = Math.max(dot(unit, half), 0);
  const spread = alpha * alpha / (Math.PI * (shine * shine * (alpha * alpha - 1) + 1) ** 2);

  return color.reduce((sum, base) => {
    const reflected = 0.04 + (base - 0.04) * metalness;
    const scattered = base * (1 - metalness);

    return sum + (scattered * (lit * 3 / Math.PI + above) + reflected * (Math.min(spread, 40) * lit * 0.75 + above)) / 3;
  }, 0);
};

const lightOf = (frame, meshes, paints, eye) =>
  Float32Array.from(frame.mesh, (index, pixel) => {
    if (index < 0) return 0;

    const paint = paints[meshes[index].material.userData.index];
    const normal = [0, 1, 2].map((axis) => frame.normal[pixel * 3 + axis]);

    const painted = paintAt(paint, frame.uv[pixel * 2], frame.uv[pixel * 2 + 1]);

    painted.color = painted.color.map((value, channel) => value * frame.tint[pixel * 3 + channel]);

    return shade(painted, normal, eye);
  });

/** A picture, and how much of each pixel is covered, averaged down. */
const picture = (libraries, { meshes, paints }, camera) => {
  const solid = meshes.filter((mesh) => paints[mesh.material.userData.index].opacity > 0.98);
  const glass = meshes.filter((mesh) => !solid.includes(mesh));
  const eye = camera.eye.toArray();
  const behind = draw(libraries, solid, camera);
  const light = lightOf(behind, solid, paints, eye);
  const front = draw(libraries, glass, camera);
  const frontLight = lightOf(front, glass, paints, eye);
  const size = camera.pixels / SAMPLES_ACROSS;
  const mean = new Float32Array(size * size);
  const covered = new Float32Array(size * size);

  for (let pixel = 0; pixel < light.length; pixel++) {
    const isGlass = front.mesh[pixel] >= 0 && front.depth[pixel] > behind.depth[pixel];
    const opacity = isGlass ? paints[glass[front.mesh[pixel]].material.userData.index].opacity : 0;
    const x = Math.floor((pixel % camera.pixels) / SAMPLES_ACROSS);
    const y = Math.floor(pixel / camera.pixels / SAMPLES_ACROSS);
    const at = y * size + x;

    mean[at] += (light[pixel] * (1 - opacity) + frontLight[pixel] * opacity) / SAMPLES_ACROSS ** 2;
    if (behind.mesh[pixel] >= 0 || isGlass) covered[at] += 1 / SAMPLES_ACROSS ** 2;
  }

  return { mean, covered };
};

/** How big the aircraft is on the screen, that far off. */
const pixelsAt = (meters, sizeMeters) =>
  (sizeMeters / (2 * meters * Math.tan(FIELD_OF_VIEW_RADIANS / 2))) * SCREEN_PIXELS;

const isEdge = (mesh, pixel, pixels) =>
  mesh[pixel] >= 0 &&
  [pixel - 1, pixel + 1, pixel - pixels, pixel + pixels].some((near) => !(mesh[near] >= 0));

/** How far the outline moves, as a mean along it: what differs over its length. */
const compareOutlines = (libraries, finer, coarser, box) => {
  let worst = { meters: 0, view: "" };

  for (const [view, from] of Object.entries(VIEWS)) {
    const camera = makeCamera(libraries, from, box, OUTLINE_PIXELS);
    const [first, second] = [finer, coarser].map(({ meshes }) => draw(libraries, meshes, camera).mesh);
    let differs = 0;
    let edge = 0;

    for (let pixel = 0; pixel < first.length; pixel++) {
      if (isEdge(first, pixel, camera.pixels)) edge++;
      if (first[pixel] >= 0 !== second[pixel] >= 0) differs++;
    }

    const meters = differs / edge / camera.scale;

    if (meters > worst.meters) worst = { meters, view };
  }

  return worst;
};

const compareLight = (libraries, finer, coarser, box, pixels) => {
  let worst = { overall: 0, spread: 0, view: "" };

  for (const [view, from] of Object.entries(VIEWS)) {
    const camera = makeCamera(libraries, from, box, pixels * SAMPLES_ACROSS);
    const [first, second] = [finer, coarser].map((each) => picture(libraries, each, camera));
    let sum = 0;
    let gap = 0;
    let squares = 0;
    let count = 0;

    for (let pixel = 0; pixel < first.mean.length; pixel++) {
      if (first.covered[pixel] < 0.99 || second.covered[pixel] < 0.99) continue;

      const difference = second.mean[pixel] - first.mean[pixel];

      sum += first.mean[pixel];
      gap += difference;
      squares += difference ** 2;
      count++;
    }

    if (count === 0) continue;

    const bright = sum / count;
    const overall = Math.abs(gap / count) / bright;
    const spread = Math.sqrt(squares / count) / bright;

    if (overall + spread > worst.overall + worst.spread) worst = { overall, spread, view };
  }

  return worst;
};

/** What of an aircraft every level draws: the gear is up, the doors are shut. */
const outside = (model, paints) => ({
  meshes: meshesUnder(model.scene).filter(isShown),
  paints,
});

/** An outline within a fiftieth of a pixel, or as near as triangles that few go. */
const MOST = [
  null,
  { outlineMeters: 0.006, overall: 0.05, spread: 0.3 },
  { outlineMeters: 0.012, overall: 0.06, spread: 0.3 },
  { outlineMeters: 0.02, overall: 0.08, spread: 0.3 },
  { outlineMeters: 0.05, overall: 0.12, spread: 0.4 },
];

/**
 * Compare a level with the one before it, both gear up.
 * @param {object} libraries
 * @param {{ model: import("./model.js").Model, paints: object[] }} finer
 * @param {{ model: import("./model.js").Model, paints: object[] }} coarser
 * @param {import("three").Box3} box
 * @param {number} switchMeters
 */
export const checkLooks = (libraries, finer, coarser, box, switchMeters) => {
  const { THREE } = libraries;
  const most = MOST[coarser.model.level];
  const pair = [finer, coarser].map(({ model, paints }) => outside(model, paints));
  const sizeMeters = box.getSize(new THREE.Vector3()).length();
  const pixels = Math.max(8, Math.min(LONGEST_PICTURE_PIXELS, Math.round(pixelsAt(switchMeters, sizeMeters))));
  const outline = compareOutlines(libraries, ...pair, box);
  const light = compareLight(libraries, ...pair, box, pixels);
  const percent = (value) => `${(value * 100).toFixed(1)}%`;
  const problems = [];

  const millimeters = `${(outline.meters * 1000).toFixed(1)} mm`;

  if (outline.meters > most.outlineMeters) {
    problems.push(`outline: off by ${millimeters} along it, seen from ${outline.view}`);
  }

  if (light.overall > most.overall || light.spread > most.spread) {
    problems.push(
      `at ${switchMeters} m, seen from ${light.view}, it is ${percent(light.overall)} brighter or darker, ` +
        `${percent(light.spread)} pixel by pixel`,
    );
  }

  return {
    problems,
    summary: `outline ${millimeters}, light ${percent(light.overall)}/${percent(light.spread)} at ${pixels} px`,
  };
};

const LEAST_BACK_PIXELS = 40;

/**
 * Find parts seen from behind: a normal turned in, or a hole looked through.
 * @param {object} libraries
 * @param {import("./model.js").Model} model
 * @param {import("three").Box3} box
 */
export const checkFacing = (libraries, model, box) => {
  const meshes = meshesUnder(model.scene).filter(isShown);
  const holes = new Map();
  const bothSides = new Map();
  let backs = 0;
  let all = 0;

  for (const from of Object.values(VIEWS)) {
    const frame = draw(libraries, meshes, makeCamera(libraries, from, box, FACING_PIXELS));

    for (let pixel = 0; pixel < frame.mesh.length; pixel++) {
      if (frame.mesh[pixel] < 0) continue;

      all++;
      if (!frame.isBack[pixel]) continue;

      const mesh = meshes[frame.mesh[pixel]];
      const name = `${nameOf(mesh)} (${mesh.material.name})`;

      // Drawn from behind too, it costs its culling; if not, it is a hole
      const seen = mesh.material.side === libraries.THREE.DoubleSide ? bothSides : holes;

      backs++;
      seen.set(name, (seen.get(name) ?? 0) + 1);
    }
  }

  const listed = (seen, say) =>
    [...seen]
      .filter(([, count]) => count > LEAST_BACK_PIXELS)
      .toSorted(([, left], [, right]) => right - left)
      .map(([name, count]) => `${name}: ${say}, ${count} pixels`);

  return {
    problems: listed(holes, "seen from behind"),
    notes: listed(bothSides, "has to stay double-sided, seen from behind"),
    summary: `${((backs / all) * 100).toFixed(2)}% seen from behind`,
  };
};
