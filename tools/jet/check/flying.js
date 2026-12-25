// `Airframe` finds the parts and drives them from a `Flight` as it drives the
// reference's

import { hasSameLimits, isRequired } from "./controls.js";
import { leaveGround } from "./model.js";

const LEVEL_FLIGHT = {
  airspeedMetersPerSecond: 200,
  altitudeMeters: 1500,
  angleOfAttackRadians: 0,
  throttle: 0,
  pitch: 0,
  roll: 0,
  yaw: 0,
  flaps: 0,
  airbrake: 0,
  gear: 1,
};

/** The flight, one thing after the other; the gear goes both ways. */
const MANOEUVRES = {
  "at rest": {},
  "stick aft": { pitch: 1 },
  "stick forward": { pitch: -1 },
  "stick right": { roll: 1 },
  "stick left": { roll: -1 },
  "right pedal": { yaw: 1 },
  "left pedal": { yaw: -1 },
  "military power": { throttle: 1 },
  reheat: { throttle: 1.1 },
  flaps: { flaps: 1 },
  "air brake": { airbrake: 1 },
  "high alpha": { angleOfAttackRadians: 0.3 },
  "gear up": { gear: 0 },
  "gear down": { gear: 1 },
};

const LONG_SECONDS = 60;
const SAME_DEGREES = 1;

/** The gear folds into wells of its own: as far as the reference's, or nearly. */
const GEAR_SHARE = 0.15;

const makeRig = ({ core, controls }, { scene, animations }) => {
  const flight = new core.Flight(LEVEL_FLIGHT);
  const rig = new controls.Airframe(scene, { animations, flight });
  const { engines } = controls.fighterControls(rig);

  return { flight, rig, engines };
};

const fly = ({ flight, rig }, change) => {
  flight.set({ ...LEVEL_FLIGHT, ...change });
  rig.update(LONG_SECONDS);
  rig.root.updateMatrixWorld(true);
};

/** Where a node really is turned to, whatever moved it: a clip has no value. */
const poseOf = (THREE, surface) => {
  if (surface.motion === "translation") {
    return surface.node.position.clone().sub(surface.basePosition).length() / surface.scale;
  }

  const turned = surface.baseQuaternion.clone().invert().multiply(surface.node.quaternion);
  const degrees = (2 * Math.atan2(turned.x, turned.w) * 180) / Math.PI;

  return ((degrees + 540) % 360) - 180;
};

const compareParts = (libraries, own, reference, manoeuvre, level) => {
  const problems = [];

  for (const surface of reference.rig.surfaces) {
    // The reference opens its petals by a clip, and has another number of them
    if (!isRequired(surface.name, level) || surface.kind === "nozzlePetal") continue;
    if (!hasSameLimits(surface.name)) continue;

    const found = own.rig.surface(surface.name);

    // Said once, by the controls' check
    if (!found) continue;

    const wanted = poseOf(libraries.THREE, surface);
    const got = poseOf(libraries.THREE, found);
    const isGear = surface.kind === "gear" || surface.kind === "gearDoor";
    const same = surface.motion === "translation" ? 0.02 : SAME_DEGREES;
    const tolerance = isGear ? (surface.max - surface.min) * GEAR_SHARE : same;

    if (!(Math.abs(wanted - got) <= tolerance)) {
      problems.push(
        `${manoeuvre}: ${surface.name} is at ${got.toFixed(2)}, the reference at ${wanted.toFixed(2)}`,
      );
    }
  }

  return problems;
};

/** Half open at idle, shut at military power, wide in reheat. */
const PETAL_SHARES = { "at rest": 0.45, "military power": 0, reheat: 1 };

const checkPetals = ({ THREE }, { rig, engines }, manoeuvre) => {
  const wanted = PETAL_SHARES[manoeuvre];
  const petals = rig.surfaces.filter(({ kind }) => kind === "nozzlePetal");

  // The model's own clip opens them its own way
  if (wanted === undefined || engines.some(({ clip }) => clip)) return [];

  return petals
    .filter((petal) => {
      const share = (poseOf(THREE, petal) - petal.min) / (petal.max - petal.min);

      return Math.abs(share - wanted) > 0.02;
    })
    .map(({ name }) => `${manoeuvre}: ${name} is not ${wanted * 100}% open`);
};

/** An engine a side, each with its exhaust, turning it the reference's way. */
const compareEngines = ({ THREE }, own, reference, manoeuvre) => {
  const problems = [];

  if (own.engines.length !== reference.engines.length) {
    return [`${own.engines.length} engines found, not ${reference.engines.length}`];
  }

  for (const wanted of reference.engines) {
    const engine = own.engines.find(({ side }) => side === wanted.side);

    if (!engine?.anchor) {
      problems.push(`the ${wanted.side} engine has no exhaust`);
      continue;
    }

    const at = new THREE.Quaternion();
    const wantedAt = new THREE.Quaternion();

    engine.anchor.getWorldQuaternion(at);
    wanted.anchor.getWorldQuaternion(wantedAt);

    const offDegrees = (at.angleTo(wantedAt) * 180) / Math.PI;

    if (offDegrees > 2) {
      problems.push(`${manoeuvre}: ${engine.anchor.name} is turned ${offDegrees.toFixed(1)}° off the reference's`);
    }

    for (const axis of ["pitchDegrees", "yawDegrees"]) {
      if (Math.abs(engine[axis] - wanted[axis]) > 0.1) {
        problems.push(
          `${manoeuvre}: the ${wanted.side} exhaust's ${axis} is ${engine[axis].toFixed(1)}, not ${wanted[axis].toFixed(1)}`,
        );
      }
    }
  }

  return problems;
};

/** Down, on the ground; up, all of it inside. */
const checkGear = ({ THREE }, rigged, model, groundMeters) => {
  const lowest = () => new THREE.Box3().setFromObject(rigged.rig.root, true).min.y;
  const problems = [];

  fly(rigged, { gear: 1 });

  const down = lowest();

  if (Math.abs(down + groundMeters) > 0.03) {
    problems.push(`gear down: its lowest point is ${(-down).toFixed(3)} m down, not ${groundMeters}`);
  }

  fly(rigged, { gear: 0 });
  leaveGround(rigged.rig.root);

  const up = lowest();

  if (up < -1.35) problems.push(`gear up: something still hangs ${(-up).toFixed(2)} m down`);

  return problems;
};

const CLIPS = ["ANIM_Gear_Retract", "ANIM_Canopy_Open", "ANIM_Bay_Open", "ANIM_Gun_Deploy"];

/** Every clip starts from the pose the model stands in, or the jet jumps. */
const checkStarts = ({ THREE, controls }, model) => {
  const problems = [];
  const surfaces = controls.findSurfaces(model.scene);
  const controlled = new Set(surfaces.map(({ name }) => name));

  for (const { name, tracks } of model.animations) {
    for (const track of tracks) {
      const [nodeName, property] = track.name.split(".");
      const node = model.nodes.get(nodeName);
      const first = track.createInterpolant().evaluate(track.times[0]);

      if (!node || property === "scale") continue;

      const apart =
        property === "quaternion"
          ? (node.quaternion.angleTo(new THREE.Quaternion(...first)) * 180) / Math.PI
          : node.position.distanceTo(new THREE.Vector3(...first)) * 100;

      // A degree, or a centimetre
      if (apart > 1) {
        const pose = controlled.has(nodeName) ? "its rest" : "where it stands";

        problems.push(`clip ${name} starts ${nodeName} ${apart.toFixed(1)}${property === "quaternion" ? "°" : " cm"} from ${pose}`);
      }
    }
  }

  // A rig takes a part as it finds it for its zero
  for (const surface of surfaces) controls.poseSurface(surface, 0);

  return problems;
};

const checkClips = (reference, model) => {
  const problems = [];

  for (const name of CLIPS) {
    const wanted = reference.animations.find((clip) => clip.name === name);
    const clip = model.animations.find((each) => each.name === name);

    if (!clip) {
      problems.push(`clip ${name} is missing`);
      continue;
    }

    const movedBy = ({ tracks }) => new Set(tracks.map((track) => track.name.split(".")[0]));
    const moved = movedBy(clip);
    const left = [...movedBy(wanted)].filter((node) => !moved.has(node));

    if (left.length > 0) problems.push(`clip ${name} does not move ${left.join(", ")}`);
  }

  return problems;
};

/**
 * Fly a level and the reference through the same flight.
 * @param {object} libraries
 * @param {import("./model.js").Model} reference
 * @param {import("./model.js").Model} model
 */
export const checkFlying = (libraries, reference, model) => {
  const starts = checkStarts(libraries, model);
  const own = makeRig(libraries, model);
  const wanted = makeRig(libraries, reference);
  const problems = model.level < 3 ? [...starts, ...checkClips(reference, model)] : [];

  for (const [manoeuvre, change] of Object.entries(MANOEUVRES)) {
    fly(own, change);
    fly(wanted, change);
    problems.push(
      ...compareParts(libraries, own, wanted, manoeuvre, model.level),
      ...compareEngines(libraries, own, wanted, manoeuvre),
      ...checkPetals(libraries, own, manoeuvre),
    );
  }

  if (model.level < 3) {
    const root = model.nodes.get("ROOT_Jet") ?? model.scene.children[0];

    problems.push(...checkGear(libraries, own, model, root.userData.ground_offset ?? 0));
  }

  own.rig.dispose();
  wanted.rig.dispose();

  return { problems, summary: `${own.rig.surfaces.length} parts, ${own.engines.length} engines` };
};
