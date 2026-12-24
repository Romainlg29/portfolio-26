// The points effects and hands go to, and the names the extras give one another

const FIN_LIGHTS = /^LIGHT_Formation_(L_04|R_03)/;
const MARKERS = /^(FX|LIGHT|HP|VR)_/;
const NAVIGATION = { left: "Nav_L", right: "Nav_R", aft: "Nav_Tail_C" };

/** Extras that name another node. */
const REFERENCES = ["anchor", "hit_mesh", "ctrl_node", "ctrl_nodes", "drives", "pylon_object", "hide_to_reveal", "vr_eye_anchor"];

const findDangling = ({ nodes, animations }) => {
  const problems = [];

  for (const [name, { userData }] of nodes) {
    for (const key of REFERENCES) {
      for (const target of [userData[key] ?? []].flat()) {
        if (target && !nodes.has(target)) problems.push(`${name}: its ${key}, ${target}, is not there`);
      }
    }

    const clip = userData.linked_clip;

    if (clip && !animations.some((each) => each.name === clip)) {
      problems.push(`${name}: its clip, ${clip}, is not there`);
    }
  }

  return problems;
};

const checkMarkers = (reference, model) => {
  const problems = [];

  for (const [name, wanted] of reference.nodes) {
    if (!MARKERS.test(name) || FIN_LIGHTS.test(name)) continue;

    const node = model.nodes.get(name);

    if (!node) {
      problems.push(`${name} is missing`);
      continue;
    }

    for (const key of ["fx_kind", "light_type", "color", "hp_id", "hp_kind", "vr_anchor"]) {
      if (wanted.userData[key] !== node.userData[key]) {
        problems.push(`${name}: ${key} is ${node.userData[key]}, not ${wanted.userData[key]}`);
      }
    }
  }

  return problems;
};

/** Points along its own axes: a lamp along its -Z, an eye, a store's rail. */
const checkFacing = ({ THREE }, reference, model) => {
  const problems = [];
  const facing = /^LIGHT_(Landing|Taxi)_C_Anchor$|^HP_|^VR_Eye|^FX_Gun/;

  for (const [name, wanted] of reference.nodes) {
    const node = model.nodes.get(name);

    if (!node || !facing.test(name)) continue;

    const turned = new THREE.Quaternion();
    const wantedTurn = new THREE.Quaternion();

    node.getWorldQuaternion(turned);
    wanted.getWorldQuaternion(wantedTurn);

    const degrees = (turned.angleTo(wantedTurn) * 180) / Math.PI;

    if (degrees > 15) problems.push(`${name} faces ${degrees.toFixed(0)}° off the reference's`);
  }

  return problems;
};

/** The docs' own lights, mounted on the model's anchors. */
const mountLights = ({ lights, core }, model) => {
  const anchor = (name) => model.nodes.get(`LIGHT_${name}_Anchor`);
  const mounted = (names) => names.filter((name) => anchor(name));
  const made = new lights.Lights({
    flight: new core.Flight(),
    navigationLights: Object.entries(NAVIGATION)
      .filter(([, name]) => anchor(name))
      .map(([side, name]) => ({ side, at: anchor(name) })),
    antiCollisionLights: mounted(["Strobe_Top_C", "Strobe_Bottom_C"]).map((name) => ({ at: anchor(name) })),
    landingLights: mounted(["Landing_C", "Taxi_C"]).map((name) => ({ at: anchor(name) })),
  });
  const count = made._allLights.length || made._navigationLights.length + made._flashLights.length + made._beamLights.length;

  made.dispose?.();

  return count;
};

const checkSides = ({ THREE }, model) => {
  const at = new THREE.Vector3();
  const places = {
    LIGHT_Nav_L_Anchor: ({ x }) => x < -5,
    LIGHT_Nav_R_Anchor: ({ x }) => x > 5,
    LIGHT_Nav_Tail_C_Anchor: ({ z }) => z > 5,
    LIGHT_Strobe_Top_C_Anchor: ({ y }) => y > 0,
    LIGHT_Strobe_Bottom_C_Anchor: ({ y }) => y < 0,
    FX_Exhaust_L: ({ x, z }) => x < 0 && z > 6,
    FX_Exhaust_R: ({ x, z }) => x > 0 && z > 6,
    FX_Wingtip_L: ({ x }) => x < -6,
    FX_Wingtip_R: ({ x }) => x > 6,
  };

  return Object.entries(places)
    .filter(([name, isThere]) => {
      const node = model.nodes.get(name);

      return node && !isThere(at.setFromMatrixPosition(node.matrixWorld));
    })
    .map(([name]) => `${name} is in the wrong place`);
};

/**
 * @param {object} libraries
 * @param {import("./model.js").Model} reference
 * @param {import("./model.js").Model} model
 */
export const checkAnchors = (libraries, reference, model) => {
  const mounted = mountLights(libraries, model);
  const wanted = model.level < 3 ? 7 : 5;
  const isAll = mounted === wanted;

  const isPlaced = (name) => /^FX_/.test(name);
  const missing = checkMarkers(reference, model).filter(
    (problem) => model.level < 3 || (isPlaced(problem) && problem.endsWith("is missing")),
  );

  return {
    problems: [
      ...missing,
      ...checkSides(libraries, model),
      ...checkFacing(libraries, reference, model),
      ...findDangling(model),
      ...(isAll ? [] : [`${mounted} lights mount, not ${wanted}`]),
    ],
    summary: `${mounted} lights`,
  };
};
