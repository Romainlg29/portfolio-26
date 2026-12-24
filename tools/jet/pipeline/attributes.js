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
