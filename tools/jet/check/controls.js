// Every control of the reference, but the fins', with the same rig and moving
// the same way

import { meshesUnder } from "./model.js";

const FINS = /^CTRL_Rudder_/;
const MOVING_AFAR = /^CTRL_(Elevon|LEFlap|DragRudder|Airbrake)_|^CTRL_Nozzle_[LR]_(Pitch|Yaw)$/;
/** What only a pilot's hand moves: gone where nobody sits close enough to. */
const BY_HAND = /^CTRL_(Btn|Guard|Handle|Hat|Knob|Toggle|Trigger)_/;
const LAST_LEVEL_WITH_A_PILOT = 1;
/** As many as this jet's own nozzles have, or a ring that is one mesh. */
const PETALS = /^CTRL_Nozzle_[LR]_Petal_/;
/** Its larger wheels lie flat in their wells well before the reference's do. */
const OWN_LIMITS = /^CTRL_Gear_Main_[LR]_Twist$/;
/** What this jet's cockpit moves and the reference's only shows. */
const OWN_SWITCHES = /^CTRL_((Btn|Handle|Knob|Toggle)_\w+_[CLR](_\w+)?|Compass_C)$/;
const SAME = ["kind", "group", "unit", "side", "positive", "motion"];
const LIMITS = ["min", "max", "rest", "scale"];

/** How far a part with no tip to follow may lean off the reference's axis. */
const LEAST_AXIS_AGREEMENT = 0.6;

/** The share of a part's vertices, the furthest off its axis, that are its tip. */
const TIP_SHARE = 0.1;

/** What a level has to keep moving. */
export const isRequired = (name, level) =>
  !FINS.test(name) &&
  !PETALS.test(name) &&
  (level <= LAST_LEVEL_WITH_A_PILOT || !BY_HAND.test(name)) &&
  (level < 3 || (level === 3 && MOVING_AFAR.test(name)));

/** Whether a control goes as far as the reference's own. */
export const hasSameLimits = (name) => !OWN_LIMITS.test(name);

/** The tip, as offsets from the hinge's axis, in the aircraft's frame. */
const tipOf = ({ THREE }, surface, axis, origin) => {
  const point = new THREE.Vector3();
  const offsets = [];

  for (const mesh of meshesUnder(surface.node)) {
    const position = mesh.geometry.getAttribute("position");

    for (let index = 0; index < position.count; index++) {
      point.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld).sub(origin);
      offsets.push(point.clone().addScaledVector(axis, -point.dot(axis)));
    }
  }

  if (offsets.length === 0) return null;

  offsets.sort((left, right) => right.lengthSq() - left.lengthSq());

  const tip = offsets.slice(0, Math.max(1, Math.ceil(offsets.length * TIP_SHARE)));
  const middle = tip
    .reduce((sum, each) => sum.add(each), new THREE.Vector3())
    .divideScalar(tip.length);

  // A knob has no tip: it is as far off its axis all round
  return middle.length() > offsets[0].length() * 0.35 ? middle : null;
};

/** Which way a positive value takes a part: its axis, and its tip. */
const motionOf = (libraries, surface) => {
  const { THREE } = libraries;
  const axis = new THREE.Vector3(1, 0, 0).transformDirection(surface.node.matrixWorld);

  if (surface.motion === "translation") return { axis, moved: axis };

  const origin = new THREE.Vector3().setFromMatrixPosition(surface.node.matrixWorld);
  const tip = tipOf(libraries, surface, axis, origin);

  return { axis, moved: tip && new THREE.Vector3().crossVectors(axis, tip).normalize() };
};

/** The part of a direction that says the most: `down`, `aft`. */
const mainAxisOf = (direction) => {
  const names = [
    ["left", "right"],
    ["down", "up"],
    ["forward", "aft"],
  ];
  const values = direction.toArray();
  const at = values.reduce(
    (best, value, index) => (Math.abs(value) > Math.abs(values[best]) ? index : best),
    0,
  );

  return { at, name: names[at][values[at] > 0 ? 1 : 0] };
};

const compareExtras = (wanted, found) => {
  const problems = SAME.filter((key) => wanted[key] !== found[key]).map(
    (key) => `${key} is ${found[key]}, not ${wanted[key]}`,
  );

  for (const key of LIMITS) {
    if (Math.abs(wanted[key] - found[key]) > 1e-3) {
      problems.push(`${key} is ${found[key]}, not ${wanted[key]}`);
    }
  }

  for (const [key, value] of Object.entries(wanted.extras)) {
    if (found.extras[key] === undefined) problems.push(`has no ${key} extra (${value})`);
  }

  return problems;
};

/** A ring of petals may have another count: each opens away from its own axis. */
const checkPetal = (libraries, model, found) => {
  const { THREE } = libraries;
  const side = found.side === "left" ? "L" : "R";
  const exhaust = model.nodes.get(`FX_Exhaust_${side}`);
  const { moved } = motionOf(libraries, found);

  if (!exhaust || !moved) return [];

  const outward = new THREE.Vector3()
    .setFromMatrixPosition(found.node.matrixWorld)
    .sub(new THREE.Vector3().setFromMatrixPosition(exhaust.matrixWorld))
    .setZ(0)
    .normalize();

  return moved.dot(outward) > 0.5 ? [] : ["a positive value does not open it"];
};

const compareMotion = (libraries, wanted, found) => {
  const reference = motionOf(libraries, wanted);
  const own = motionOf(libraries, found);

  // The hinge follows this jet's own edges: what counts is where the tip goes
  if (reference.moved && own.moved) {
    const main = mainAxisOf(reference.moved);
    const isSame =
      Math.sign(own.moved.getComponent(main.at)) === Math.sign(reference.moved.getComponent(main.at));

    return isSame ? [] : [`a positive value moves its tip ${mainAxisOf(own.moved).name}, not ${main.name}`];
  }

  const agreement = reference.axis.dot(own.axis);

  if (agreement >= LEAST_AXIS_AGREEMENT) return [];

  return [`its axis is ${agreement < -LEAST_AXIS_AGREEMENT ? "reversed" : "another"} (${agreement.toFixed(2)})`];
};

/**
 * Compare a level's controls with the reference's.
 * @param {object} libraries
 * @param {import("./model.js").Model} reference
 * @param {import("./model.js").Model} model
 */
export const checkControls = (libraries, reference, model) => {
  const { findSurfaces } = libraries.controls;
  const surfaces = findSurfaces(reference.scene);
  const wanted = surfaces.filter(({ name }) => isRequired(name, model.level));
  const found = new Map(findSurfaces(model.scene).map((surface) => [surface.name, surface]));
  const problems = [];

  // Both at zero: the rig is compared as it is written
  for (const surface of [...wanted, ...found.values()]) {
    libraries.controls.poseSurface(surface, 0);
  }

  reference.scene.updateMatrixWorld(true);
  model.scene.updateMatrixWorld(true);

  for (const surface of wanted) {
    const own = found.get(surface.name);
    const wrong = own
      ? [...compareExtras(surface, own), ...compareMotion(libraries, surface, own)]
      : ["is missing"];

    problems.push(...wrong.map((each) => `${surface.name}: ${each}`));
  }

  const known = new Set(surfaces.map(({ name }) => name));

  for (const surface of found.values()) {
    if (PETALS.test(surface.name)) {
      const wrong = checkPetal(libraries, model, surface);

      problems.push(...wrong.map((each) => `${surface.name}: ${each}`));
    }

    if (surface.foundBy !== "rig") {
      problems.push(`${surface.name}: taken for a ${surface.kind} by its name; rename it`);
    } else if (!known.has(surface.name) && !OWN_SWITCHES.test(surface.name)) {
      problems.push(`${surface.name}: the reference has no such control`);
    }
  }

  return { problems, summary: `${wanted.filter(({ name }) => found.has(name)).length}/${wanted.length}` };
};
