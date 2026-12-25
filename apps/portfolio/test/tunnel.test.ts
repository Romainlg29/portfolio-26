import { describe, expect, it } from "vitest";
import { burnTunnel, lampsLeft } from "../src/hangar/tunnelFire";
import {
  BURST_SECONDS,
  burstAt,
  flashAt,
  LightUp,
} from "../src/jet/engine/lightUp";

const FRAME_SECONDS = 1 / 60;

const NO_FLAME = { light: 0, meters: 0 };
const DARK = {
  left: NO_FLAME,
  right: NO_FLAME,
  heatShare: 0,
  seconds: 0,
  dip: 0,
};

/** Counts the flashes seen while something moves the reheat. */
const countFlashes = (
  reheatAt: (seconds: number) => number,
  seconds: number,
): number => {
  const lightUp = new LightUp();
  let flashes = 0;
  let wasBright = false;

  for (let at = 0; at < seconds; at += FRAME_SECONDS) {
    lightUp.step(FRAME_SECONDS, reheatAt(at));

    const isBright = lightUp.flash > 0.5;

    if (isBright && !wasBright) flashes += 1;
    wasBright = isBright;
  }

  return flashes;
};

describe("the reheat's lighting", () => {
  it("flashes once, and is gone within a second", () => {
    expect(countFlashes(() => 1, 5)).toBe(1);
    expect(flashAt(0)).toBe(0);
    expect(flashAt(1)).toBeLessThan(0.01);
  });

  it("does not strobe for a throttle that is thrown to and fro", () => {
    const seconds = 6;
    const flashes = countFlashes(
      (at) => (Math.floor(at * 5) % 2 === 0 ? 1 : 0),
      seconds,
    );

    // WCAG 2.3.1 allows three in any second
    expect(flashes).toBeGreaterThan(1);
    expect(flashes / seconds).toBeLessThan(1);
  });

  it("sweeps something up for a moment only", () => {
    expect(burstAt(0)).toBe(0);
    expect(burstAt(BURST_SECONDS / 8)).toBeGreaterThan(0.7);
    expect(burstAt(BURST_SECONDS)).toBe(0);
  });

  it("has the lamps dip once with it, and gives their light back", () => {
    const lightUp = new LightUp();
    let deepest = 0;

    for (let at = 0; at < 3; at += FRAME_SECONDS) {
      lightUp.step(FRAME_SECONDS, 1);
      burnTunnel({ ...DARK, dip: lightUp.dip });
      deepest = Math.max(deepest, 1 - lampsLeft.value);
    }

    // To be felt, and far from a lamp that flashes
    expect(deepest).toBeGreaterThan(0.1);
    expect(deepest).toBeLessThan(0.25);
    expect(lampsLeft.value).toBeGreaterThan(0.995);
    burnTunnel(DARK);
    expect(lampsLeft.value).toBe(1);
  });

  it("leaves the tunnel hot, then lets it go cold, to ask for no frame", () => {
    const lightUp = new LightUp();

    for (let at = 0; at < 8; at += FRAME_SECONDS) {
      lightUp.step(FRAME_SECONDS, 1);
    }
    expect(lightUp.heatShare).toBeGreaterThan(0.9);
    lightUp.step(FRAME_SECONDS, 0);
    expect(lightUp.heatShare).toBeGreaterThan(0.9);
    for (let at = 0; at < 20; at += FRAME_SECONDS) {
      lightUp.step(FRAME_SECONDS, 0);
    }
    expect(lightUp.heatShare).toBe(0);
  });

  it("is lit and still at once for who asked for less motion", () => {
    const lightUp = new LightUp();

    lightUp.settle(1);

    expect(lightUp.flash).toBe(0);
    expect(lightUp.burst).toBe(0);
    expect(lightUp.dip).toBe(0);
    expect(lightUp.heatShare).toBe(1);
  });
});
