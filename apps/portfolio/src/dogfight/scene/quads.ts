import {
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
} from "three";

/** One square, from -1 to 1, drawn over and over. */
export const createQuads = (count: number): InstancedBufferGeometry => {
  const geometry = new InstancedBufferGeometry();
  const corners = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);

  geometry.setAttribute("position", new BufferAttribute(corners, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = count;

  return geometry;
};

/** Four numbers for each square. */
export const addNumbers = (
  geometry: InstancedBufferGeometry,
  name: string,
  count: number,
): InstancedBufferAttribute => {
  const attribute = new InstancedBufferAttribute(
    new Float32Array(count * 4),
    4,
  );

  geometry.setAttribute(name, attribute);

  return attribute;
};
