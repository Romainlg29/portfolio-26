// Vertex data no shader reads

const SCREEN = /^Screen_/;

const TEXTURES = ["BaseColor", "Emissive", "MetallicRoughness", "Normal", "Occlusion"];

const isTextured = (material) =>
  TEXTURES.some((slot) => material[`get${slot}Texture`]?.()) ||
  material.listExtensions().some((extension) =>
    Object.getOwnPropertyNames(Object.getPrototypeOf(extension)).some(
      (name) => /^get\w+Texture$/.test(name) && extension[name](),
    ),
  );

/**
 * Take the texture coordinates off what has no texture, except a screen: the
 * page draws on those.
 * @param {import("@gltf-transform/core").Document} document
 */
export const dropUnread = (document) => {
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const material = primitive.getMaterial();
      const isRead = material && (isTextured(material) || SCREEN.test(material.getName()));

      for (const semantic of primitive.listSemantics()) {
        const isUnread =
          (semantic.startsWith("TEXCOORD_") && !isRead) || semantic === "TANGENT";

        if (isUnread) primitive.setAttribute(semantic, null);
      }
    }
  }
};

/**
 * Take every texture out: what is only traced needs none.
 * @param {import("@gltf-transform/core").Document} document
 */
export const dropFinish = (document) => {
  for (const texture of document.getRoot().listTextures()) texture.dispose();
};

/**
 * Take out the tint and the shade of each point, which `joinStatic` gives it,
 * and have them all face one way: the points of an edge are then one.
 */
export const dropShade = (document) => {
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const normal = primitive.getAttribute("NORMAL");

      primitive.setAttribute("COLOR_0", null);
      normal?.setArray(normal.getArray().map((_value, index) => (index % 3 === 1 ? 1 : 0)));
    }
  }
};
