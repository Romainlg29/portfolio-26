import { readFileSync } from "node:fs";
import type { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { layOut, readAirfields } from "@/dogfight/airfields/airfields";
import { KIND, placeFieldLamps } from "@/dogfight/airfields/lamps";
import { createPavement, LAYER } from "@/dogfight/airfields/pavementShape";
import { pairsOf, pairsOfAll, placesOf } from "@/dogfight/airfields/places";
import { Rules } from "@/dogfight/flight/Rules";

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const rules = new Rules(new WebAssembly.Instance(module));
const airfields = readAirfields(rules);
const STRIP = { wide: 7, past: 40 };
/** Half of the span of the airliners, and then the runway's own strip. */
const CLEAR_METERS = 18 + 45 / 2 + STRIP.wide;

describe.each(airfields)("what is round the runway of $name", (field) => {
  const places = placesOf(field.name)!;
  const { long, middle, placeAt } = layOut(field);

  it("lies on ground as even as the runway", () => {
    const paved = places.paved.flatMap(([outline]) => pairsOf(outline!));

    for (const [along, aside] of paved) {
      const { x, y, z } = placeAt(along + long / 2, aside).add(middle);

      expect(Math.abs(rules.groundHeight(x, z) - y)).toBeLessThan(0.05);
    }
  });

  it("is laid out in layers, from the grass up, that all face the sky", () => {
    const shape = createPavement(field, places, STRIP);
    const layers = shape.getAttribute("layer").array;
    const corners = shape.getAttribute("position");
    const order = Array.from(shape.index!.array, (corner) => layers[corner]!);

    expect(order).toEqual(order.toSorted((one, other) => one - other));
    expect(new Set(order)).toEqual(new Set(Object.values(LAYER)));
    expect(corners.array.every((number) => Number.isFinite(number))).toBe(true);
  });

  it("has nothing parked where a jet lands", () => {
    for (const [, aside] of places.planes) {
      expect(Math.abs(aside!)).toBeGreaterThan(CLEAR_METERS);
    }
    for (const [, aside] of pairsOfAll([...places.masts, ...places.socks])) {
      expect(Math.abs(aside)).toBeGreaterThan(45);
    }
  });

  it("has its lamps on the ground, and those of the masts over it", () => {
    const lamps = placeFieldLamps(field, places, (x, z) =>
      rules.groundHeight(x, z),
    );
    const heightOf = ({ x, y, z }: Vector3): number =>
      y + middle.y - rules.groundHeight(x + middle.x, z + middle.z);

    for (const { kind, place } of lamps) {
      expect(heightOf(place)).toBeCloseTo(kind === KIND.taxi ? 0.5 : 18, 3);
    }
  });
});
