// Reads a glTF's accessors, and says what each is for

const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const ITEMS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const LARGEST = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

const readerOf = (view, type) => {
  switch (type) {
    case 5120:
      return (at) => view.getInt8(at);
    case 5121:
      return (at) => view.getUint8(at);
    case 5122:
      return (at) => view.getInt16(at, true);
    case 5123:
      return (at) => view.getUint16(at, true);
    case 5125:
      return (at) => view.getUint32(at, true);
    default:
      return (at) => view.getFloat32(at, true);
  }
};

export const itemsOf = ({ type }) => ITEMS[type];

/** An accessor's numbers, whatever they are stored as. */
export const readAccessor = ({ json, bytes }, index) => {
  const accessor = json.accessors[index];
  const { byteOffset = 0, byteStride } = json.bufferViews[accessor.bufferView];
  const items = itemsOf(accessor);
  const size = BYTES[accessor.componentType];
  const stride = byteStride ?? items * size;
  const start = bytes.byteOffset + byteOffset + (accessor.byteOffset ?? 0);
  const read = readerOf(new DataView(bytes.buffer), accessor.componentType);
  const scale = accessor.normalized ? 1 / LARGEST[accessor.componentType] : 1;
  const values = new Float64Array(accessor.count * items);

  for (let i = 0; i < accessor.count; i += 1) {
    for (let item = 0; item < items; item += 1) {
      values[i * items + item] = read(start + i * stride + item * size) * scale;
    }
  }

  return values;
};

/**
 * What each accessor is for: its semantic, or INDEX; none for an animation's.
 * @returns {Map<number, { semantic: string, primitive: any }>}
 */
export const usesOf = (json) => {
  const uses = new Map();

  for (const primitive of (json.meshes ?? []).flatMap((mesh) => mesh.primitives)) {
    for (const [semantic, index] of Object.entries(primitive.attributes)) {
      uses.set(index, { semantic, primitive });
    }
    uses.set(primitive.indices, { semantic: "INDEX", primitive });
  }

  return uses;
};
