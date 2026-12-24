// A small rasterizer: what is seen of a model from far off, with no GPU

/**
 * @typedef {object} View
 * @property {string} name
 * @property {[number, number, number]} from Where the eye is
 */

/** A camera so far off that nothing is nearer than anything else. */
export const makeCamera = ({ THREE }, from, box, pixels) => {
  const eye = new THREE.Vector3(...from).normalize();
  const up = Math.abs(eye.y) > 0.9 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up, eye).normalize();
  const above = new THREE.Vector3().crossVectors(eye, right);
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()).length();

  return { eye, right, above, centre, scale: pixels / size, pixels };
};

const project = ({ right, above, eye, centre, scale, pixels }, point, out) => {
  const x = point.x - centre.x;
  const y = point.y - centre.y;
  const z = point.z - centre.z;

  out[0] = (x * right.x + y * right.y + z * right.z) * scale + pixels / 2;
  out[1] = pixels / 2 - (x * above.x + y * above.y + z * above.z) * scale;
  out[2] = x * eye.x + y * eye.y + z * eye.z;
};

/** What a pixel holds: whose it is, which way it faces, its paint. */
export const makeFrame = (pixels) => ({
  pixels,
  depth: new Float32Array(pixels * pixels).fill(-Infinity),
  mesh: new Int32Array(pixels * pixels).fill(-1),
  isBack: new Uint8Array(pixels * pixels),
  normal: new Float32Array(pixels * pixels * 3),
  uv: new Float32Array(pixels * pixels * 2),
  tint: new Float32Array(pixels * pixels * 3).fill(1),
});

const drawTriangle = (frame, corners, index, eye) => {
  const [a, b, c] = corners;
  const area = (b.at[0] - a.at[0]) * (c.at[1] - a.at[1]) - (c.at[0] - a.at[0]) * (b.at[1] - a.at[1]);

  if (Math.abs(area) < 1e-9) return;

  const { pixels } = frame;
  const least = (axis) => Math.max(0, Math.ceil(Math.min(a.at[axis], b.at[axis], c.at[axis]) - 0.5));
  const most = (axis) => Math.min(pixels - 1, Math.floor(Math.max(a.at[axis], b.at[axis], c.at[axis]) - 0.5));

  for (let y = least(1); y <= most(1); y++) {
    for (let x = least(0); x <= most(0); x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const u = ((b.at[0] - px) * (c.at[1] - py) - (c.at[0] - px) * (b.at[1] - py)) / area;
      const v = ((c.at[0] - px) * (a.at[1] - py) - (a.at[0] - px) * (c.at[1] - py)) / area;
      const w = 1 - u - v;

      if (u < 0 || v < 0 || w < 0) continue;

      const depth = u * a.at[2] + v * b.at[2] + w * c.at[2];
      const pixel = y * pixels + x;

      if (depth <= frame.depth[pixel]) continue;

      frame.depth[pixel] = depth;
      frame.mesh[pixel] = index;

      // The picture's y goes down, so a face turned to the eye runs backward
      frame.isBack[pixel] = area > 0 ? 1 : 0;

      const turn = u * a.normal.dot(eye) + v * b.normal.dot(eye) + w * c.normal.dot(eye) < 0 ? -1 : 1;

      for (const [offset, axis] of ["x", "y", "z"].entries()) {
        frame.normal[pixel * 3 + offset] = turn * (u * a.normal[axis] + v * b.normal[axis] + w * c.normal[axis]);
      }

      for (let channel = 0; channel < 3; channel++) {
        frame.tint[pixel * 3 + channel] = u * a.tint[channel] + v * b.tint[channel] + w * c.tint[channel];
      }

      frame.uv[pixel * 2] = u * a.uv[0] + v * b.uv[0] + w * c.uv[0];
      frame.uv[pixel * 2 + 1] = u * a.uv[1] + v * b.uv[1] + w * c.uv[1];
    }
  }
};

const WHITE = [1, 1, 1];

/**
 * Draw meshes from a camera, the nearest kept.
 * @param {object} libraries
 * @param {readonly import("three").Mesh[]} meshes
 * @param {ReturnType<typeof makeCamera>} camera
 */
export const draw = ({ THREE }, meshes, camera) => {
  const frame = makeFrame(camera.pixels);

  for (const [index, mesh] of meshes.entries()) {
    const { position, normal, uv, color } = mesh.geometry.attributes;
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const point = new THREE.Vector3();
    const vertices = Array.from({ length: position.count }, (_unused, at) => {
      const made = { at: [0, 0, 0], normal: new THREE.Vector3(), uv: [0, 0], tint: WHITE };

      project(camera, point.fromBufferAttribute(position, at).applyMatrix4(mesh.matrixWorld), made.at);
      made.normal.fromBufferAttribute(normal, at).applyMatrix3(normalMatrix).normalize();
      if (uv) made.uv = [uv.getX(at), uv.getY(at)];
      if (color) made.tint = [color.getX(at), color.getY(at), color.getZ(at)];

      return made;
    });
    const indices = mesh.geometry.index;
    const count = indices?.count ?? position.count;
    const isMirrored = mesh.matrixWorld.determinant() < 0;

    for (let first = 0; first < count; first += 3) {
      const corners = [0, 1, 2].map((corner) => vertices[indices ? indices.getX(first + corner) : first + corner]);

      drawTriangle(frame, isMirrored ? corners.toReversed() : corners, index, camera.eye);
    }
  }

  return frame;
};
