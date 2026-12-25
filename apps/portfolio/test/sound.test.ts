import { describe, expect, it } from "vitest";
import { finish } from "@/scene/steps";
import { createEngineMix, isHeard, mixEngine } from "@/sound/engineMix";
import { TwinSpool } from "@/jet/TwinSpool";
import { bendLoud } from "@/sound/graph/Output";
import {
  type Cabin,
  hallShare,
  hearThroughCanopy,
  type Listener,
  roarBrightness,
  rumbleShare,
} from "@/sound/hearing";
import { MotionWatch } from "@/sound/MotionWatch";
import type { MovingPart } from "@/sound/movingParts";
import { cockpitPlace, NOZZLES } from "@/sound/places";
import { strikes } from "@/sound/strikes";
import { LOOP_LEVEL, type LoopName, makeLoop } from "@/sound/synthesis/noise";
import { makeStrike } from "@/sound/synthesis/strike";

const SAMPLE_RATE = 24_000;

const peakOf = (samples: Float32Array): number =>
  samples.reduce((most, value) => Math.max(most, Math.abs(value)), 0);

/** What an engine sounds like, settled at a throttle. */
const mixAt = (lever: number) => {
  const spool = new TwinSpool();
  const mix = createEngineMix();

  spool.step(8, "start", 0);
  spool.step(20, "run", lever);
  mixEngine(spool.readings, mix);

  return mix;
};

describe("an engine's sound", () => {
  const idle = mixAt(0);
  const military = mixAt(1);
  const reheat = mixAt(1.1);

  it("is nothing at rest", () => {
    const { readings } = new TwinSpool();
    const mix = createEngineMix();

    mixEngine(readings, mix);
    expect(isHeard(readings)).toBe(false);
    expect([mix.fanLevel, mix.coreLevel, mix.roarLevel]).toEqual([0, 0, 0]);
  });

  it("goes from a whine to a roar with the throttle", () => {
    expect(military.fanHertz).toBeGreaterThan(2 * idle.fanHertz);
    expect(military.roarLevel / military.fanLevel).toBeGreaterThan(
      2 * (idle.roarLevel / idle.fanLevel),
    );
    expect(military.roarHertz).toBeGreaterThan(idle.roarHertz);
  });

  it("grows by its low end most, and only burns with a crackle", () => {
    const louder = (name: "roarLevel" | "rumbleLevel") =>
      reheat[name] / military[name];

    expect(louder("rumbleLevel")).toBeGreaterThan(louder("roarLevel"));
    expect(reheat.crackleLevel).toBeGreaterThan(10 * military.crackleLevel);
  });

  it("starts with a whine alone: the fuel is not lit yet", () => {
    const spool = new TwinSpool();
    const mix = createEngineMix();

    spool.step(1, "start", 0);
    mixEngine(spool.readings, mix);
    expect(mix.coreLevel).toBeGreaterThan(0);
    expect(mix.roarLevel).toBe(0);
  });
});

describe("where it is heard from", () => {
  const at = (x: number, y: number, z: number): Listener => ({
    position: [x, y, z],
    forward: [0, 0, 1],
    up: [0, 1, 0],
  });

  it("has a roar brighter behind the jet than ahead of it", () => {
    const behind = roarBrightness(at(0, 0, 20), NOZZLES.left);
    const beside = roarBrightness(at(-12, 0, 7), NOZZLES.left);
    const ahead = roarBrightness(at(0, 0, -16), NOZZLES.left);

    expect(behind).toBeGreaterThan(beside);
    expect(beside).toBeGreaterThan(ahead);
  });

  it("leaves more of the hall, and less of the engine, farther away", () => {
    expect(hallShare(25)).toBeGreaterThan(hallShare(2));
    expect(rumbleShare(25)).toBeLessThan(rumbleShare(2));
  });

  it("is muffled in the cockpit until the canopy opens", () => {
    const cutoffAt = (isInCockpit: boolean, canopyShare: number) => {
      const cabin: Cabin = { cutoffHertz: 0, level: 0 };

      hearThroughCanopy(cabin, isInCockpit, canopyShare);

      return cabin.cutoffHertz;
    };

    expect(cutoffAt(true, 0)).toBeLessThan(1000);
    expect(cutoffAt(true, 0.3)).toBeGreaterThan(cutoffAt(true, 0));
    expect(cutoffAt(true, 1)).toBeCloseTo(cutoffAt(false, 0));
  });

  it("puts a control on the side of the seat it is on", () => {
    expect(cockpitPlace("CTRL_Toggle_Console_L_01")[0]).toBeLessThan(0);
    expect(cockpitPlace("CTRL_Toggle_MasterArm_R")[0]).toBeGreaterThan(0);
    expect(cockpitPlace("CTRL_Btn_Panel_C_01")[0]).toBe(0);
  });
});

describe("what is made in the page", () => {
  it("loops without a step where its end meets its start", () => {
    for (const name of ["pink", "deep", "drift"] satisfies LoopName[]) {
      const loop = finish(makeLoop(name, 1, SAMPLE_RATE));
      let largest = 0;

      for (let i = 1; i < loop.length; i += 1) {
        largest = Math.max(largest, Math.abs(loop[i]! - loop[i - 1]!));
      }

      const power = loop.reduce((sum, value) => sum + value * value, 0);

      expect(Math.abs(loop[0]! - loop.at(-1)!)).toBeLessThanOrEqual(largest);
      expect(Math.sqrt(power / loop.length)).toBeCloseTo(LOOP_LEVEL, 3);
    }
  });

  it("starts and ends each short sound at nothing", () => {
    for (const [name, recipe] of strikes) {
      const samples = makeStrike(recipe, SAMPLE_RATE, 1);
      const peak = peakOf(samples);

      expect(peak, name).toBeGreaterThan(0.05);
      expect(peak * recipe.level, name).toBeLessThan(2);
      expect(Math.abs(samples[0]!), name).toBeLessThan(0.02);
      expect(Math.abs(samples.at(-1)!), name).toBeLessThan(0.001);
    }
  });

  it("never leaves the page above a decibel under full scale", () => {
    expect(bendLoud(0.5)).toBe(0.5);
    expect(bendLoud(3)).toBeLessThanOrEqual(0.89);
    expect(bendLoud(-3)).toBeGreaterThanOrEqual(-0.89);
    expect(bendLoud(0.9)).toBeGreaterThan(bendLoud(0.7));
  });
});

describe("the parts that move", () => {
  const door: MovingPart = {
    name: "door",
    place: [0, 0, 0],
    hertz: 100,
    level: 1,
    fullSpeed: 0.5,
    stop: "partStop",
  };

  /** All that is told of a door that goes through these places. */
  const hear = (part: MovingPart, places: readonly number[]) => {
    const told: { speed: number; isAtEnd: boolean }[] = [];
    let place = places[0]!;
    const watch = new MotionWatch([part], () => place);

    for (const next of places.slice(1)) {
      place = next;
      watch.step(0.1, (_part, speed, isAtEnd) => told.push({ speed, isAtEnd }));
    }

    return told;
  };

  it("are heard while they move, and stop where they end", () => {
    const told = hear(door, [0, 0.05, 0.05, 0.9, 0.95, 1]);

    expect(told.map(({ isAtEnd }) => isAtEnd)).toEqual([false, false, true]);
    expect(told[0]!.speed).toBeCloseTo(1);
  });

  it("are not heard to jump, nor to shut when their latches are", () => {
    expect(hear(door, [0, 1])).toEqual([]);

    const latched = { ...door, stopsAt: [0.9] };
    const stopsOf = (places: readonly number[]) =>
      hear(latched, places).filter(({ isAtEnd }) => isAtEnd).length;

    expect(stopsOf([0.05, 0])).toBe(0);
    expect(stopsOf([0.8, 0.95, 0.9004, 0.9])).toBe(1);
  });
});
