import { readFileSync, writeFileSync } from "node:fs";

export type Node = {
  name?: string;
  mesh?: number;
  children?: number[];
  translation?: number[];
  extras?: { store_kind?: string };
};

/** What the capture needs of one. */
export type Gltf = {
  buffers: { byteLength: number }[];
  bufferViews: object[];
  accessors: object[];
  meshes: { primitives: { material: number; attributes?: object }[] }[];
  nodes: Node[];
  scenes: { nodes: number[] }[];
};

const HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;
const JSON_CHUNK = 0x4e4f534a;
const BINARY_CHUNK = 0x004e4942;

/** A `.glb` as its description and its bytes. */
export const readGlb = (path: string): { gltf: Gltf; binary: Buffer } => {
  const file = readFileSync(path);
  const jsonEnd =
    HEADER_BYTES + CHUNK_HEADER_BYTES + file.readUInt32LE(HEADER_BYTES);
  const text = file.toString(
    "utf8",
    HEADER_BYTES + CHUNK_HEADER_BYTES,
    jsonEnd,
  );

  return {
    gltf: JSON.parse(text) as Gltf,
    binary: file.subarray(jsonEnd + CHUNK_HEADER_BYTES),
  };
};

const chunk = (kind: number, bytes: Buffer, filler: string): Buffer => {
  const padding = Buffer.alloc(-bytes.length & 3, filler);
  const header = Buffer.alloc(CHUNK_HEADER_BYTES);

  header.writeUInt32LE(bytes.length + padding.length, 0);
  header.writeUInt32LE(kind, 4);

  return Buffer.concat([header, bytes, padding]);
};

export const writeGlb = (path: string, gltf: Gltf, binary: Buffer): void => {
  const chunks = Buffer.concat([
    chunk(JSON_CHUNK, Buffer.from(JSON.stringify(gltf)), " "),
    chunk(BINARY_CHUNK, binary, "\0"),
  ]);
  const header = Buffer.alloc(HEADER_BYTES);

  header.write("glTF", 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(HEADER_BYTES + chunks.length, 8);
  writeFileSync(path, Buffer.concat([header, chunks]));
};
