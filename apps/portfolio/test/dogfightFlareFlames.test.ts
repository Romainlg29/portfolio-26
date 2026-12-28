import { Countermeasures } from "@aeronautic/countermeasures";
import { type InstancedBufferAttribute, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { FlareFlames } from "@/dogfight/scene/FlareFlames";

const MOST = 4;

const createFire = () => {
  const flares = new Countermeasures();
  const flames = new FlareFlames(MOST);
  const read = (name: string) =>
    flames.geometry.getAttribute(name) as InstancedBufferAttribute;

  flares.group.position.set(100, 20, -50);
  flares.group.updateMatrixWorld();
  flames.follow(flares);

  const burn = (litSeconds: number, speed = 200) =>
    flares._burning.push({
      position: new Vector3(0, -3, 5),
      velocity: new Vector3(0, 0, -speed),
      ageSeconds: flares.flare.ignitionDelaySeconds + litSeconds,
      grain: {} as never,
      light: { intensityCandelas: 1e5, trailCandelas: 1e5, radiusMeters: 0.2 },
      smoke: {} as never,
    });

  return {
    flares,
    flames,
    burn,
    draw: () => (flames.onBeforeRender as () => void)(),
    head: (index: number) =>
      new Vector3().fromBufferAttribute(read("head"), index),
    width: (index: number) => read("head").getW(index),
    tail: (index: number) =>
      new Vector3().fromBufferAttribute(read("tail"), index),
  };
};

describe("the fire of flares", () => {
  it("takes the place of the strip that aeronautic draws", () => {
    expect(createFire().flares.trail.visible).toBe(false);
  });

  it("is where a flare is, and is drawn out behind it", () => {
    const { burn, draw, head, tail } = createFire();

    burn(1);
    draw();

    expect(head(0).toArray()).toEqual([100, 17, -45]);
    expect(tail(0).z).toBeGreaterThan(0);
    expect(tail(0).x).toBeCloseTo(0);
  });

  it("is shorter the slower a flare is", () => {
    const { burn, draw, tail } = createFire();

    burn(1, 200);
    burn(1, 40);
    draw();

    expect(tail(0).length()).toBeCloseTo(tail(1).length() * 5);
  });

  it("is not there until a flare lights, and dies down before it is out", () => {
    const { flares, burn, draw, width } = createFire();

    burn(-0.05);
    burn(1);
    burn(flares.burnTimeSeconds - 0.1);
    draw();

    expect(width(0)).toBe(0);
    expect(width(2)).toBeGreaterThan(0);
    expect(width(2)).toBeLessThan(width(1) / 2);
  });

  it("is gone with the last flare, and never more than there is room for", () => {
    const { flares, flames, burn, draw, width } = createFire();

    for (let index = 0; index <= MOST; index += 1) burn(1);
    draw();
    expect(flames.geometry.instanceCount).toBe(MOST);

    flares._burning.length = 0;
    draw();
    expect(flames.geometry.instanceCount).toBe(1);
    expect(width(0)).toBe(0);
  });
});
