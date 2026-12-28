import { earthCenteredToGeodetic } from "@earthkit/globe/geodesy";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { SeaFrame } from "@/dogfight/scene/seaFrame";

const heightUnder = (frame: SeaFrame, point: Vector3): number => {
  const place = point.clone().applyMatrix4(frame.matrixWorld.clone().invert());

  return earthCenteredToGeodetic(place.x, place.y, place.z, {
    longitude: 0,
    latitude: 0,
    heightMeters: 0,
  }).heightMeters;
};

describe("the globe under the map", () => {
  it("is as far below the eye at the island's ends as over the gulf", () => {
    const frame = new SeaFrame(8.665, 42.27);

    for (const [x, z] of [
      [0, 0],
      [61_600, -84_000],
      [50_000, 100_000],
    ] as const) {
      frame.follow(new Vector3(x, 900, z));
      expect(heightUnder(frame, new Vector3())).toBeCloseTo(900, 2);
      expect(heightUnder(frame, new Vector3(0, 100, 0))).toBeCloseTo(1000, 2);
    }
  });

  it("goes by under the eye as fast as the map does", () => {
    const frame = new SeaFrame(8.665, 42.27);

    frame.follow(new Vector3(40_000, 500, 90_000));
    const mark = new Vector3().applyMatrix4(frame.matrixWorld.clone().invert());

    frame.follow(new Vector3(40_100, 500, 89_900));
    mark.applyMatrix4(frame.matrixWorld);
    // West and south of the eye now, within what the globe's meridians draw together
    expect(mark.x).toBeCloseTo(-100, -1);
    expect(mark.z).toBeCloseTo(100, -1);
    expect(Math.abs(mark.y)).toBeLessThan(0.1);
  });
});
