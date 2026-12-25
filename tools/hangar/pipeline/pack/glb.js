// A GLB file's two parts: what it says, and its bytes

const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BINARY_CHUNK = 0x004e4942;
const HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;

export const align = (bytes) => Math.ceil(bytes / 4) * 4;

/**
 * @param {Uint8Array} file
 * @returns {{ json: any, bytes: Uint8Array }}
 */
export const readGlb = (file) => {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const jsonBytes = view.getUint32(HEADER_BYTES, true);
  const jsonStart = HEADER_BYTES + CHUNK_HEADER_BYTES;
  const bytesStart = jsonStart + jsonBytes + CHUNK_HEADER_BYTES;

  return {
    json: JSON.parse(new TextDecoder().decode(file.subarray(jsonStart, jsonStart + jsonBytes))),
    bytes: file.subarray(bytesStart),
  };
};

/** @returns {Uint8Array} */
export const writeGlb = (json, bytes) => {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonBytes = align(text.length);
  const bytesBytes = align(bytes.length);
  const file = new Uint8Array(HEADER_BYTES + 2 * CHUNK_HEADER_BYTES + jsonBytes + bytesBytes);
  const view = new DataView(file.buffer);
  const jsonStart = HEADER_BYTES + CHUNK_HEADER_BYTES;
  const bytesStart = jsonStart + jsonBytes + CHUNK_HEADER_BYTES;

  view.setUint32(0, MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, file.length, true);
  view.setUint32(HEADER_BYTES, jsonBytes, true);
  view.setUint32(HEADER_BYTES + 4, JSON_CHUNK, true);
  // JSON is padded with spaces
  file.fill(0x20, jsonStart, jsonStart + jsonBytes);
  file.set(text, jsonStart);
  view.setUint32(bytesStart - CHUNK_HEADER_BYTES, bytesBytes, true);
  view.setUint32(bytesStart - 4, BINARY_CHUNK, true);
  file.set(bytes, bytesStart);

  return file;
};
