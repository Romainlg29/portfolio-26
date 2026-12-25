import { describe, expect, it } from "vitest";
import {
  burnTunnel,
  fireDepth,
  fireStrength,
  TUNNEL,
} from "@/hangar/tunnelFire";
import { FLAME, flameUniforms } from "@/hangar/flameLines";
import {
  FlameFronts,
  flameLight,
  flameRadii,
  MOST_POWER,
} from "@/jet/engine/flameFront";
import { darkenEngines, lightByEngines } from "@/jet/engine/flameLight";
import { LightUp } from "@/jet/engine/lightUp";
import { plumeThrottle } from "@/jet/engine/plumePower";
import type { JetEngineReadings } from "@/jet/engines";
import { TwinSpool } from "@/jet/TwinSpool";

const FRAME_SECONDS = 1 / 60;
const MOUTH_METERS = TUNNEL.mouthMeters - FLAME.exitMeters;
/** The line of light a nozzle's hot metal has without any flame. */
const DRY_METERS = 0.9;
const FLAME_STRENGTH = 13;
const FLICKER_MOST = 1.07;

type Frame = {
  reheatShare: number;
  seconds: number;
  power: number;
  light: number;
  meters: number;
  /** What it lights: the jet and the room, then the tunnel */
  jetLight: number;
  jetMeters: number;
  tunnelLight: number;
  tunnelMeters: number;
};

/** Slams the lever from idle, and tells each frame from the fuel's on. */
const lightTheReheat = (lever: number, seconds: number): Frame[] => {
  const spool = new TwinSpool();
  const fronts = new FlameFronts();
  const lightUp = new LightUp();
  const readings: JetEngineReadings = {
    ...spool.readings,
    left: spool.readings,
    right: spool.readings,
  };
  const frames: Frame[] = [];

  while (!spool.isAtIdle) spool.step(FRAME_SECONDS, "start", 0);
  while (frames.length * FRAME_SECONDS < seconds) {
    spool.step(FRAME_SECONDS, "run", lever);
    Object.assign(readings, spool.readings);
    lightUp.step(FRAME_SECONDS, readings.reheatShare);
    fronts.step(FRAME_SECONDS, readings, lightUp.flash);

    const { left, right } = fronts;

    burnTunnel({ left, right, heatShare: 0, seconds: 0, dip: 0 });
    const lights = lightByEngines(readings, fronts, 0);

    if (readings.reheatShare === 0) continue;

    frames.push({
      reheatShare: readings.reheatShare,
      seconds: frames.length * FRAME_SECONDS,
      power: left.power,
      light: left.light,
      meters: left.meters,
      jetLight: lights.left.color.x,
      jetMeters: flameUniforms.leftMeters.value,
      tunnelLight: fireStrength.value,
      tunnelMeters: fireDepth.value + MOUTH_METERS,
    });
  }
  darkenEngines();

  return frames;
};

describe("the light of a flame", () => {
  const frames = lightTheReheat(1.1, 4);

  it("never leads the flame, from an engine at idle on", () => {
    for (const frame of frames) {
      const glowing = 0.1;

      expect(frame.jetLight).toBeLessThanOrEqual(
        frame.light * FLAME_STRENGTH * FLICKER_MOST + glowing,
      );
      expect(frame.jetMeters).toBeLessThanOrEqual(
        Math.max(DRY_METERS, frame.meters),
      );
      expect(frame.tunnelLight).toBeLessThanOrEqual(frame.light);
      expect(frame.tunnelMeters).toBeLessThan(Math.max(0.01, frame.meters));
    }
  });

  it("leaves the tunnel dark until the flame has come near it", () => {
    const early = frames.filter(({ meters }) => meters < MOUTH_METERS / 3);

    expect(early.length).toBeGreaterThan(5);
    expect(
      Math.max(...early.map(({ tunnelLight }) => tunnelLight)),
    ).toBeLessThan(0.1);
  });

  it("is as it was for a whole reheat that has settled", () => {
    const last = frames.at(-1)!;

    expect(last.light).toBeCloseTo(1, 1);
    expect(last.tunnelLight).toBeCloseTo(1, 1);
  });
});

describe("a flame that is lit", () => {
  const frames = lightTheReheat(1.1, 4);
  const at = (seconds: number): Frame =>
    frames[Math.round(seconds / FRAME_SECONDS)]!;

  it("flashes first, then takes root, then grows aft", () => {
    expect(at(0.05).light).toBeGreaterThan(0.3);
    expect(at(0.05).meters).toBeLessThan(0.1);
    expect(at(0.2).meters).toBeGreaterThan(0.5);
    expect(at(0.2).meters).toBeLessThan(MOUTH_METERS / 2);
    expect(at(0.6).meters).toBeGreaterThan(at(0.2).meters * 2);
  });

  it("shoots some 15 % too far, once, and is back in 0.4 s", () => {
    const powers = frames.map(({ power }) => power);
    const most = Math.max(...powers);
    const peak = powers.indexOf(most) * FRAME_SECONDS;

    expect(most).toBeGreaterThan(1.12);
    expect(most).toBeLessThan(1.17);
    expect(at(peak + 0.4).power).toBeLessThan(1.02);

    const later = powers.slice(powers.indexOf(most));

    expect(later.every((power, i) => i === 0 || power <= later[i - 1]!)).toBe(
      true,
    );
  });

  it("is much shorter and dimmer at half reheat", () => {
    const half = lightTheReheat(1.05, 4).at(-1)!;
    const whole = frames.at(-1)!;

    expect(half.meters).toBeLessThan(whole.meters * 0.55);
    expect(half.light).toBeLessThan(whole.light * 0.8);
    // It reaches the mouth all the same
    expect(half.meters).toBeGreaterThan(MOUTH_METERS);
  });

  it("goes out with its fuel", () => {
    const fronts = new FlameFronts();
    const spool = new TwinSpool();
    const dry = { ...spool.readings, throttle: 1, reheatShare: 0 };
    const burning = { ...dry, throttle: 1.1, reheatShare: 1 };

    fronts.settle({ ...burning, left: burning, right: dry });
    expect(fronts.left.power).toBe(1);
    expect(fronts.right.power).toBe(0);
    fronts.step(FRAME_SECONDS, { ...dry, left: dry, right: dry }, 1);
    expect(fronts.left).toMatchObject({ power: 0, light: 0, meters: 0 });
  });

  it("only grows and brightens with its power", () => {
    for (let power = 0.1; power <= MOST_POWER; power += 0.1) {
      expect(flameRadii(power)).toBeGreaterThan(flameRadii(power - 0.1));
      expect(flameLight(power)).toBeGreaterThan(flameLight(power - 0.1));
    }
  });
});

describe("the throttle a plume is given", () => {
  it("is the engine's own without a flame", () => {
    expect(plumeThrottle(0, 0)).toBe(0);
    expect(plumeThrottle(0.6, 0)).toBe(0.6);
  });

  it("lights the plume while the fan is not at its full speed yet", () => {
    // Its library shows a whole first zone from 1.03 on
    expect(plumeThrottle(0.92, 0.001)).toBeGreaterThanOrEqual(1.03);
  });

  it("only grows with the flame's power, to the end of the lever", () => {
    let last = plumeThrottle(1, 0.01);

    for (let power = 0.1; power <= MOST_POWER; power += 0.1) {
      const next = plumeThrottle(1, power);

      expect(next).toBeGreaterThan(last);
      last = next;
    }
    expect(plumeThrottle(1, MOST_POWER)).toBeCloseTo(1.1, 6);
  });

  it("tells the shader the power it was given", () => {
    // aeronautic's burner, as its `plume_jet` has it, and `powerOf` undone
    const smooth = (share: number): number => share * share * (3 - 2 * share);
    const least = 0.35 + 0.65 * smooth(0.3);

    for (const power of [0.05, 0.4, 1, 1.15]) {
      const staged = smooth((plumeThrottle(1, power) - 1) / 0.1);
      const burner = 0.35 + 0.65 * staged;

      expect(((burner - least) / (1 - least)) * MOST_POWER).toBeCloseTo(
        power,
        6,
      );
    }
  });
});
