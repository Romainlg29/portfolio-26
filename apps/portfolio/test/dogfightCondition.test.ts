import { afterEach, describe, expect, it } from "vitest";
import {
  type Airframe,
  type Damage,
  NO_DAMAGE,
  type System,
  SYSTEMS,
  WHOLE,
} from "@/dogfight/combat/parts";
import { conditionOf } from "@/dogfight/hud/conditionOf";
import {
  resetHelmet,
  setCameras,
  toggleHelmet,
  useHelmet,
} from "@/dogfight/hud/useHelmet";
import { isHurt } from "@/jet/cockpit/pages/pictures/jetPlan";

const broken = (shares: Partial<Record<System, number>>): Damage => ({
  ...NO_DAMAGE,
  systems: SYSTEMS.map((system) => shares[system] ?? 1),
});

describe("the picture of the jet", () => {
  it("has nothing on a whole one", () => {
    expect(isHurt(conditionOf(WHOLE, NO_DAMAGE))).toBe(false);
  });

  it("tells a holed wing from one that is gone, and its rudder with it", () => {
    const holed: Airframe = [0.5, 1, 1, 1, 1];
    const torn: Airframe = [0, 1, 1, 1, 1];

    expect(conditionOf(holed, NO_DAMAGE).leftWing).toBe("weak");
    // The rules take half of the rudders with the wing
    expect(conditionOf(torn, broken({ rudders: 0.5 }))).toMatchObject({
      leftWing: "lost",
      leftRudder: "lost",
      rightWing: "whole",
      rightRudder: "whole",
    });
  });

  it("shows a fire over all else, and the engine that it leaves dead", () => {
    const dead: Airframe = [1, 1, 0, 1, 1];

    expect(
      conditionOf(dead, { ...NO_DAMAGE, fires: [0.5, 0, 0] }).leftEngine,
    ).toBe("burning");
    expect(conditionOf(dead, NO_DAMAGE).leftEngine).toBe("lost");
  });
});

describe("the helmet without the jet's cameras", () => {
  afterEach(resetHelmet);

  it("loses what they show, and keeps its own night view", () => {
    toggleHelmet("seeThrough");
    toggleHelmet("thermalView");
    setCameras(false);
    toggleHelmet("thermalView");

    expect(useHelmet.getState()).toMatchObject({
      isSeeThrough: false,
      isThermalView: false,
    });

    toggleHelmet("nightView");
    expect(useHelmet.getState().isNightView).toBe(true);
  });

  it("has them again in the next fight", () => {
    setCameras(false);
    resetHelmet();
    toggleHelmet("seeThrough");

    expect(useHelmet.getState().isSeeThrough).toBe(true);
  });
});
