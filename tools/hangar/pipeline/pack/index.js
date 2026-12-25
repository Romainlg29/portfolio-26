// The last step to a model the page loads: a whole file's points of a kind
// become one stream, laid out for brotli to find what repeats

import { PLANES, readPlanes } from "../../../../apps/portfolio/src/loading/planes.ts";
import { itemsOf, readAccessor, usesOf } from "./accessors.js";
import { align, readGlb, writeGlb } from "./glb.js";
import { createStreams } from "./streams.js";

/** What a place, a turn and a scale of a node are rounded to. */
const DIGITS = 1e7;
const BOUND_DIGITS = 1e4;

/**
 * @typedef {object} Precision
 * @property {(extentMeters: number) => number} positionExponent Of two, for the
 *   step a mesh of a size is told in
 * @property {Record<string, number>} texcoordExponents By their name
 * @property {number} normalBits
 * @property {number} [colorStep] Of 255
 */

const extentOf = ({ min, max }) => Math.max(...max.map((most, axis) => most - min[axis]));

const outward = (values, round) => values.map((value) => round(value * BOUND_DIGITS) / BOUND_DIGITS);

/** What is written of an accessor, its points added to the stream of its kind. */
const packAccessor = (source, index, use, streams, { precision }) => {
  const accessor = source.json.accessors[index];
  const { count, type, min, max } = accessor;
  const values = readAccessor(source, index);
  const items = itemsOf(accessor);
  const floats = (exponent) => streams.of("floats", items).add(values, { exponent });

  switch (use.semantic.replace(/_\d+$/, "")) {
    case "INDEX":
      return { type, count, stream: streams.of("triangles"), ...streams.of("triangles").add(values) };
    case "POSITION":
      return {
        type,
        count,
        stream: streams.of("floats", items),
        ...floats(precision.positionExponent(extentOf(accessor))),
        min: outward(min, Math.floor),
        max: outward(max, Math.ceil),
      };
    case "TEXCOORD":
      return { type, count, stream: streams.of("floats", items), ...floats(precision.texcoordExponents[use.semantic]) };
    case "NORMAL":
      return {
        type,
        count,
        stream: streams.of("directions", precision.normalBits),
        ...streams.of("directions", precision.normalBits).add(values),
      };
    case "COLOR":
      if (items !== 4) throw new Error("A colour without its shade");

      return { type, count, stream: streams.of("colors"), ...streams.of("colors").add(values, { step: precision.colorStep }) };
    default:
      throw new Error(`Nothing is known of ${use.semantic}`);
  }
};

const rounded = (node) => {
  for (const name of ["translation", "rotation", "scale", "matrix"]) {
    if (node[name]) node[name] = node[name].map((value) => Math.round(value * DIGITS) / DIGITS);
  }

  return node;
};

/** The new file's bytes, a piece at a time, and where each is. */
const createWriter = () => {
  const pieces = [];
  const views = [];
  let length = 0;
  let decodedBytes = 0;

  const write = (piece) => {
    const byteOffset = length;

    pieces.push([piece, byteOffset]);
    length = align(length + piece.length);

    return { buffer: 0, byteOffset, byteLength: piece.length };
  };

  return {
    addPlain: (piece, byteStride) => views.push({ ...write(piece), byteStride }) - 1,
    addStream: ({ bytes, byteStride, byteLength, told }) => {
      const byteOffset = decodedBytes;

      decodedBytes = align(decodedBytes + byteLength);

      return (
        views.push({
          buffer: 1,
          byteOffset,
          byteLength,
          byteStride,
          extensions: { [PLANES]: { ...write(bytes), ...told } },
        }) - 1
      );
    },
    finish: () => {
      const bytes = new Uint8Array(length);

      for (const [piece, at] of pieces) bytes.set(piece, at);

      return {
        bytes,
        views,
        buffers: [
          { byteLength: length },
          // Nothing is there: it only says where the streams would be, read
          { byteLength: decodedBytes },
        ],
      };
    },
  };
};

const plainPiece = ({ json, bytes }, view) => {
  const { byteOffset = 0, byteLength } = json.bufferViews[view];

  return bytes.subarray(byteOffset, byteOffset + byteLength);
};

const withExtension = (names = []) => [...new Set([...names, PLANES])];

/**
 * Pack a file that has no compressed geometry yet.
 * @param {Uint8Array} file
 * @param {{ precision: Precision }} options
 * @returns {Uint8Array}
 */
export const pack = (file, options) => {
  const source = readGlb(file);
  const { json } = source;
  const uses = usesOf(json);
  const streams = createStreams();
  const writer = createWriter();
  const plainViews = new Map();

  const keepPlain = (view) => {
    if (!plainViews.has(view)) plainViews.set(view, writer.addPlain(plainPiece(source, view)));

    return plainViews.get(view);
  };
  const packed = json.accessors.map((accessor, index) => {
    const use = uses.get(index);

    return use
      ? packAccessor(source, index, use, streams, options)
      : { ...accessor, name: undefined, bufferView: keepPlain(accessor.bufferView) };
  });
  const viewOf = new Map(
    streams.list().map((stream) => [stream, writer.addStream(stream.encode())]),
  );
  const accessors = packed.map(({ stream, first, ...accessor }) => {
    if (!stream) return accessor;

    const place =
      first === undefined ? {} : { byteOffset: first * stream.size, componentType: stream.componentType };

    return { bufferView: viewOf.get(stream), ...accessor, ...place };
  });
  const images = json.images?.map((image) => ({ ...image, bufferView: keepPlain(image.bufferView) }));
  const { bytes, views, buffers } = writer.finish();

  return writeGlb(
    {
      ...json,
      accessors,
      bufferViews: views,
      buffers,
      images,
      nodes: json.nodes.map(rounded),
      // A mesh of one piece takes its node's name
      meshes: json.meshes.map(({ name, ...mesh }) => (mesh.primitives.length > 1 ? { name, ...mesh } : mesh)),
      extensionsUsed: withExtension(json.extensionsUsed),
      extensionsRequired: withExtension(json.extensionsRequired),
    },
    bytes,
  );
};

const without = (names) => names?.filter((name) => name !== PLANES);

/** A packed file as plain glTF, for a reader that does not know its streams. */
export const unpack = (file) => {
  const { json, bytes } = readGlb(file);

  if (!json.extensionsUsed?.includes(PLANES)) return file;

  const writer = createWriter();

  for (const view of json.bufferViews) {
    const stream = view.extensions?.[PLANES];
    const { byteOffset, byteLength } = stream ?? view;
    const piece = bytes.slice(byteOffset, byteOffset + byteLength);
    const { byteStride } = view;

    writer.addPlain(stream ? new Uint8Array(readPlanes(piece, stream)) : piece, byteStride);
  }

  const { views, buffers, bytes: plain } = writer.finish();
  const extensionsUsed = without(json.extensionsUsed);
  const extensionsRequired = without(json.extensionsRequired);

  return writeGlb(
    { ...json, bufferViews: views, buffers: buffers.slice(0, 1), extensionsUsed, extensionsRequired },
    plain,
  );
};
