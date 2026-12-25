// One thing wrong at a time, and what should be said of it

const nodeOf = (document, name) => {
  const node = document.getRoot().listNodes().find((each) => each.getName() === name);

  if (!node) throw new Error(`There is no ${name} to break`);

  return node;
};

const setExtra = (node, key, value) => node.setExtras({ ...node.getExtras(), [key]: value });

const below = (node) => {
  const found = [];

  node.traverse((each) => found.push(each));

  return found;
};

const meshesBelow = (node) => below(node).flatMap((each) => each.getMesh() ?? []);

const primitivesBelow = (node) => meshesBelow(node).flatMap((mesh) => mesh.listPrimitives());

/** Change every vertex of an attribute. */
const eachVertex = (primitive, semantic, change) => {
  // Its own copy: another part may share it
  const attribute = primitive.getAttribute(semantic).clone();
  const element = [];

  attribute.setArray(Float32Array.from(attribute.getArray())).setNormalized(false);

  for (let index = 0; index < attribute.getCount(); index++) {
    attribute.getElement(index, element);
    attribute.setElement(index, change([...element], index));
  }

  primitive.setAttribute(semantic, attribute);
};

const largest = (document) =>
  document
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())
    .reduce((best, each) =>
      each.getAttribute("POSITION").getCount() > best.getAttribute("POSITION").getCount() ? each : best,
    );

const reverse = (primitive) => {
  const indices = primitive.getIndices().clone();
  const array = indices.getArray().slice();

  for (let first = 0; first < array.length; first += 3) {
    [array[first], array[first + 1]] = [array[first + 1], array[first]];
  }

  primitive.setIndices(indices.setArray(array));
};

const HALF_TURN_ABOUT_Y = [0, 1, 0, 0];
const QUARTER_TURN_ABOUT_UP = [0, Math.SQRT1_2, 0, Math.SQRT1_2];

/** A quaternion after another. */
const turnedBy = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];

const clipOf = (document, name) =>
  document.getRoot().listAnimations().find((each) => each.getName() === name);

/** @type {{ check: string, name: string, level: number, says: RegExp, change: (document: import("@gltf-transform/core").Document) => unknown }[]} */
export const BREAKS = [
  {
    check: "controls",
    name: "a hinge turned end for end",
    level: 0,
    says: /CTRL_Elevon_Inner_L.*(reversed|moves its tip up)/,
    change: (document) => {
      const hinge = nodeOf(document, "HINGE_Elevon_Inner_L");

      hinge.setRotation(turnedBy(hinge.getRotation(), HALF_TURN_ABOUT_Y));

      // The elevon itself stays where it was
      for (const child of nodeOf(document, "CTRL_Elevon_Inner_L").listChildren()) {
        const [x, y, z] = child.getTranslation();

        child.setTranslation([-x, y, -z]).setRotation(turnedBy(HALF_TURN_ABOUT_Y, child.getRotation()));
      }
    },
  },
  {
    check: "controls",
    name: "a flap hung from its far edge",
    level: 0,
    says: /CTRL_LEFlap_Inner_R.*moves its tip/,
    change: (document) => {
      for (const child of nodeOf(document, "CTRL_LEFlap_Inner_R").listChildren()) {
        child.setRotation(turnedBy([1, 0, 0, 0], child.getRotation()));
        child.setTranslation(child.getTranslation().map((value, axis) => (axis === 0 ? value : -value)));
      }
    },
  },
  {
    check: "controls",
    name: "a limit changed",
    level: 1,
    says: /CTRL_DragRudder_Upper_L: max is 40, not 50/,
    change: (document) => setExtra(nodeOf(document, "CTRL_DragRudder_Upper_L"), "max", 40),
  },
  {
    check: "controls",
    name: "a control in another group",
    level: 0,
    says: /CTRL_Airbrake_Wing_R: group is/,
    change: (document) => setExtra(nodeOf(document, "CTRL_Airbrake_Wing_R"), "group", "spoilers"),
  },
  {
    check: "controls",
    name: "a control left out far off",
    level: 3,
    says: /CTRL_Nozzle_L_Yaw: is missing/,
    change: (document) => nodeOf(document, "CTRL_Nozzle_L_Yaw").setName("Nozzle").setExtras({}),
  },
  {
    check: "controls",
    name: "a fixed part named for a rudder",
    level: 0,
    says: /by its name/,
    change: (document) => {
      const nose = largest(document);

      nodeOf(document, "ROOT_Jet").addChild(
        document
          .createNode("Rudder_Trim")
          .setMesh(document.createMesh("Rudder_Trim").addPrimitive(nose.clone())),
      );
    },
  },
  {
    check: "flying",
    name: "no clip for the gear",
    level: 0,
    says: /ANIM_Gear_Retract is missing/,
    change: (document) => clipOf(document, "ANIM_Gear_Retract").dispose(),
  },
  {
    check: "flying",
    name: "a door that stays open, gear up",
    level: 0,
    says: /gear up: CTRL_Door_NoseGear_L is at/,
    change: (document) => {
      const clip = clipOf(document, "ANIM_Gear_Retract");
      const channel = clip
        .listChannels()
        .find((each) => each.getTargetNode()?.getName() === "CTRL_Door_NoseGear_L");
      const output = channel.getSampler().getOutput().clone();
      const first = output.getElement(0, []);

      for (let index = 0; index < output.getCount(); index++) output.setElement(index, first);

      const sampler = channel.getSampler().clone().setOutput(output);

      clip.addSampler(sampler);
      channel.setSampler(sampler);
    },
  },
  {
    check: "flying",
    name: "a leg too short for the ground",
    level: 0,
    says: /gear down: its lowest point/,
    change: (document) => {
      for (const name of ["HINGE_Gear_Main_L_Wheel", "HINGE_Gear_Main_R_Wheel", "HINGE_Gear_Nose_Wheel_C"]) {
        const hinge = nodeOf(document, name);
        const [x, y, z] = hinge.getTranslation();

        hinge.setTranslation([x - 0.2, y, z]);
      }
    },
  },
  {
    check: "flying",
    name: "an exhaust that points sideways",
    level: 0,
    says: /FX_Exhaust_R is turned/,
    change: (document) => nodeOf(document, "FX_Exhaust_R").setRotation([0, Math.SQRT1_2, 0, Math.SQRT1_2]),
  },
  {
    check: "flying",
    name: "a nozzle whose yaw runs the other way",
    level: 0,
    says: /CTRL_Nozzle_L_Yaw is at/,
    change: (document) => setExtra(nodeOf(document, "CTRL_Nozzle_L_Yaw"), "positive", "exit_left"),
  },
  {
    check: "anchors",
    name: "a light whose anchor is gone",
    level: 0,
    says: /its anchor, LIGHT_Nav_L_Anchor, is not there/,
    change: (document) => nodeOf(document, "LIGHT_Nav_L_Anchor").setName("Lost"),
  },
  {
    check: "anchors",
    name: "a landing light that shines sideways",
    level: 1,
    says: /LIGHT_Landing_C_Anchor faces/,
    change: (document) => {
      const anchor = nodeOf(document, "LIGHT_Landing_C_Anchor");

      anchor.setRotation(turnedBy(QUARTER_TURN_ABOUT_UP, anchor.getRotation()));
    },
  },
  {
    check: "anchors",
    name: "a button with no hit mesh",
    level: 0,
    says: /its hit_mesh, .* is not there/,
    change: (document) => {
      document.getRoot().listNodes().find((each) => each.getName().startsWith("CKPT_Hit_")).setName("Lost");
    },
  },
  {
    check: "screens",
    name: "a mirrored screen",
    level: 0,
    says: /CKPT_Screen_Main_C is mirrored/,
    change: (document) => {
      for (const primitive of primitivesBelow(nodeOf(document, "CKPT_Screen_Main_C"))) {
        eachVertex(primitive, "TEXCOORD_0", ([u, v]) => [1 - u, v]);
      }
    },
  },
  {
    check: "screens",
    name: "a screen upside down",
    level: 0,
    says: /CKPT_Screen_Main_C is upside down/,
    change: (document) => {
      for (const primitive of primitivesBelow(nodeOf(document, "CKPT_Screen_Main_C"))) {
        eachVertex(primitive, "TEXCOORD_0", ([u, v]) => [u, 1 - v]);
      }
    },
  },
  {
    check: "screens",
    name: "a screen that shows half its picture",
    level: 0,
    says: /CKPT_Screen_Standby_C: u runs/,
    change: (document) => {
      for (const primitive of primitivesBelow(nodeOf(document, "CKPT_Screen_Standby_C"))) {
        eachVertex(primitive, "TEXCOORD_0", ([u, v]) => [u / 2, v]);
      }
    },
  },
  {
    check: "stability",
    name: "a fin",
    level: 2,
    says: /a fin .* is measured/,
    change: (document) => {
      const [material] = document.getRoot().listMaterials();
      const corners = [0, 0, 4, 0, 0, 7, 0, 3, 7, 0, 3, 5.5].map((value, index) => (index % 3 === 0 ? 0.02 : value));
      const buffer = document.getRoot().listBuffers()[0];
      const accessor = (type, array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
      const fin = document
        .createPrimitive()
        .setMaterial(material)
        .setAttribute("POSITION", accessor("VEC3", new Float32Array(corners)))
        .setAttribute("NORMAL", accessor("VEC3", new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0])))
        .setIndices(accessor("SCALAR", new Uint16Array([0, 1, 2, 0, 2, 3])));

      nodeOf(document, "ROOT_Jet").addChild(
        document.createNode("AIRFRAME_Tail_C").setMesh(document.createMesh("Tail").addPrimitive(fin)),
      );
    },
  },
  {
    check: "stability",
    name: "engines ahead of the wing, turning it the wrong way",
    level: 2,
    says: /slip|swaps ends|bank|still|blow up/,
    change: (document) => {
      for (const side of ["L", "R"]) {
        const pitch = nodeOf(document, `HINGE_Nozzle_${side}_Pitch`);
        const [x, y, z] = pitch.getTranslation();

        pitch.setTranslation([x, y, z - 12]);
      }
    },
  },
  {
    check: "geometry",
    name: "a vertex that is not a number",
    level: 0,
    says: /not a number in its position/,
    change: (document) =>
      eachVertex(largest(document), "POSITION", (at, index) => (index === 7 ? [Number.NaN, 0, 0] : at)),
  },
  {
    check: "geometry",
    name: "normals of no length",
    level: 0,
    says: /normals of no length/,
    change: (document) =>
      eachVertex(largest(document), "NORMAL", (normal, index) => (index < 5 ? [0, 0, 0] : normal)),
  },
  {
    check: "geometry",
    name: "triangles wound the wrong way",
    level: 2,
    says: /wound against their normals/,
    change: (document) => reverse(largest(document)),
  },
  {
    check: "facing",
    name: "a skin turned inside out, normals and all",
    level: 2,
    says: /seen from behind/,
    change: (document) => {
      const [skin] = primitivesBelow(nodeOf(document, "CTRL_Elevon_Inner_R"));

      skin.setMaterial(skin.getMaterial().clone().setDoubleSided(false));
      reverse(skin);
      eachVertex(skin, "NORMAL", (normal) => normal.map((value) => -value));
    },
  },
  {
    check: "bounds",
    name: "a level a little bigger",
    level: 1,
    says: /its box is/,
    change: (document) => nodeOf(document, "ROOT_Jet").setScale([1.01, 1.01, 1.01]),
  },
  {
    check: "looks",
    name: "a skin of another grey",
    level: 3,
    says: /brighter or darker/,
    change: (document) => {
      for (const material of document.getRoot().listMaterials()) material.setBaseColorFactor([1.5, 1.5, 1.5, 1]);
    },
  },
  {
    check: "looks",
    name: "an outline that moves",
    level: 1,
    says: /outline: off by/,
    change: (document) => nodeOf(document, "ROOT_Jet").setScale([1.004, 1, 1.004]),
  },
  {
    check: "budgets",
    name: "more triangles than there may be",
    level: 3,
    says: /triangles:/,
    change: (document) => {
      const body = largest(document);
      const root = nodeOf(document, "ROOT_Jet");

      for (let index = 0; index < 3; index++) {
        root.addChild(document.createNode(`AIRFRAME_Copy_${index}`).setMesh(document.createMesh().addPrimitive(body.clone())));
      }
    },
  },
  {
    check: "budgets",
    name: "a draw call a triangle",
    level: 3,
    says: /draw calls:/,
    change: (document) => {
      const mesh = nodeOf(document, "CTRL_Elevon_Inner_L").listChildren()[0].getMesh();

      for (let index = 0; index < 20; index++) {
        nodeOf(document, "ROOT_Jet").addChild(document.createNode(`AIRFRAME_Rivet_${index}`).setMesh(mesh));
      }
    },
  },
  {
    check: "budgets",
    name: "a texture too large, and the file with it",
    level: 3,
    says: /texture .* is|file:/,
    change: async (document) => {
      const { default: sharp } = await import("sharp");
      const [texture] = document.getRoot().listTextures();

      texture.setImage(await sharp(texture.getImage()).resize(2048, 2048).webp({ quality: 100 }).toBuffer());
    },
  },
  {
    check: "one mesh",
    name: "a speck in two pieces",
    level: 4,
    says: /not one/,
    change: (document) => {
      const [mesh] = document.getRoot().listMeshes();

      nodeOf(document, "ROOT_Jet").addChild(document.createNode("AIRFRAME_Second_C").setMesh(mesh));
    },
  },
];
