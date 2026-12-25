// What the page draws on a screen reads the right way up from the pilot's eye

import { meshesUnder } from "./model.js";

const SCREENS = ["CKPT_Screen_Main_C", "CKPT_Screen_Standby_C"];
const EDGE = 0.01;

/** How one number follows another: the slope of the line through them. */
const slope = (across, values) => {
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
  const middle = mean(across);
  const middleValue = mean(values);
  let over = 0;
  let under = 0;

  for (const [index, x] of across.entries()) {
    over += (x - middle) * (values[index] - middleValue);
    under += (x - middle) ** 2;
  }

  return over / under;
};

const read = ({ THREE }, node, eye) => {
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const seen = { u: [], v: [], right: [], up: [], facing: 0, count: 0 };

  for (const mesh of meshesUnder(node)) {
    const position = mesh.geometry.getAttribute("position");
    const uv = mesh.geometry.getAttribute("uv");
    const normals = mesh.geometry.getAttribute("normal");

    if (!uv) return null;

    for (let index = 0; index < position.count; index++) {
      point.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld).sub(eye);
      normal.fromBufferAttribute(normals, index).transformDirection(mesh.matrixWorld);
      seen.u.push(uv.getX(index));
      seen.v.push(uv.getY(index));

      // As the pilot sees it, looking ahead, along -Z
      seen.right.push(point.x / -point.z);
      seen.up.push(point.y / -point.z);
      seen.facing += Math.sign(-normal.dot(point));
      seen.count++;
    }
  }

  return seen;
};

const checkScreen = (libraries, model, name, eye) => {
  const node = model.nodes.get(name);

  if (!node) return [`${name} is missing`];

  const seen = read(libraries, node, eye);

  if (!seen) return [`${name} has no texture coordinates`];

  const problems = [];

  for (const axis of ["u", "v"]) {
    const least = Math.min(...seen[axis]);
    const most = Math.max(...seen[axis]);

    if (Math.abs(least) > EDGE || Math.abs(most - 1) > EDGE) {
      problems.push(`${name}: ${axis} runs from ${least.toFixed(3)} to ${most.toFixed(3)}`);
    }
  }

  if (slope(seen.right, seen.u) <= 0) problems.push(`${name} is mirrored`);

  // glTF's v goes down the picture
  if (slope(seen.up, seen.v) >= 0) problems.push(`${name} is upside down`);
  if (seen.facing <= 0) problems.push(`${name} faces away from the pilot`);

  return problems;
};

/**
 * @param {object} libraries
 * @param {import("./model.js").Model} model
 * @param {readonly string[]} [names]
 */
export const checkScreens = (libraries, model, names = SCREENS) => {
  const { THREE } = libraries;
  const anchor = model.nodes.get("VR_Eye_C");
  const eye = anchor
    ? new THREE.Vector3().setFromMatrixPosition(anchor.matrixWorld)
    : new THREE.Vector3(0, 1, -3.74);

  return { problems: names.flatMap((name) => checkScreen(libraries, model, name, eye)), summary: `${names.length} screens` };
};
