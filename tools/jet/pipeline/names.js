// What a node's name and extras say may be done to it

const PROTECTED = /^(ROOT|CTRL|HINGE|FX|HP|LIGHT|SNS|VR|PYLON)_|^CKPT_(Screen|Hit)_/;

// Nothing reads a sensor's window from further off, and there are thirty
const PROTECTED_AFAR = /^(ROOT|CTRL|HINGE|FX|HP|LIGHT|VR|PYLON)_|^CKPT_(Screen|Hit)_/;

/** Drawn by nobody: only pointed at. */
export const isHitMesh = (name) => name.startsWith("CKPT_Hit_");

export const isAnimated = (node) =>
  node.listParents().some((parent) => parent.propertyType === "AnimationChannel");

/**
 * Whether a node must come out as it went in: a clip moves it, aeronautic or the
 * page finds it by name, or its extras say something of it alone.
 * @param {import("@gltf-transform/core").Node} node
 * @param {number} level
 */
export const isProtected = (node, level) => {
  const name = node.getName();
  const pattern = level === 0 ? PROTECTED : PROTECTED_AFAR;

  if (pattern.test(name) || isAnimated(node)) return true;
  if (level > 0 && name.startsWith("SNS_")) return false;

  return Object.keys(node.getExtras()).length > 0;
};

/**
 * What a mesh is part of, `GEAR` of `GEAR_Bay_Main_L`. Meshes of two are not
 * joined: the docs' `airframeOnly` tells the airframe from the rest by it.
 * @param {import("@gltf-transform/core").Node | null} node
 */
export const partOf = (node) => {
  for (let at = node; at; at = at.getParentNode()) {
    const found = /^([A-Z]+)_/.exec(at.getName());

    if (found && !["HINGE", "CTRL", "LINK", "MOUNT"].includes(found[1])) return found[1];
  }

  return "OTHER";
};
