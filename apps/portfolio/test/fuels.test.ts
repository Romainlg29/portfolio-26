import { Color, type HSL, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_FUEL,
  type FlameColors,
  flameColors,
  FUEL_COLORS,
  FuelBlend,
  type FuelName,
} from "@/hangar/flameColors";
import { groupNamed } from "@/jet/bench/benchControls";
import { FUELS, useFuel } from "@/jet/fuel";
import { HOOKS } from "@/jet/engine/plumeLook";
import { TunnelPuffs } from "@/jet/engine/tunnelPuffs";

// The models' decoder starts its workers as it is imported
vi.hoisted(() => vi.stubGlobal("Worker", vi.fn()));

const FRAME_SECONDS = 1 / 60;
const NAMES = Object.keys(FUEL_COLORS) as FuelName[];
const PARTS = Object.keys(flameColors) as (keyof FlameColors)[];

/** What is seen of the fuel off the flame itself. */
const LIT = ["light", "mouth", "onLip", "inFloor", "steam", "dust"] as const;

const hueOf = (part: keyof FlameColors, fuel: FuelName): number => {
  const [red, green, blue] = FUEL_COLORS[fuel][part];
  // A flame is given less than none of what AgX would grey it with
  const color = new Color(
    Math.max(0, red),
    Math.max(0, green),
    Math.max(0, blue),
  );

  return color.getHSL({} as HSL).h * 360;
};

const degreesApart = (one: number, other: number): number => {
  const apart = Math.abs(one - other) % 360;

  return Math.min(apart, 360 - apart);
};

const expectFuel = (fuel: FuelName): void => {
  for (const part of PARTS) {
    const { x, y, z } = flameColors[part].value;

    expect([x, y, z], part).toEqual([...FUEL_COLORS[fuel][part]]);
  }
};

afterEach(() => {
  useFuel.setState({ fuel: DEFAULT_FUEL });
  const { fuel } = useFuel.getState();

  new FuelBlend(fuel).settle();
});

describe.each(NAMES)("the %s fuel", (fuel) => {
  it("says the colour of everything a flame gives", () => {
    expect(Object.keys(FUEL_COLORS[fuel]).toSorted()).toEqual(PARTS.toSorted());
    expect(FUELS.filter((choice) => choice.fuel === fuel)).toHaveLength(1);
  });

  it("lights the hangar in the hue its flame ends in", () => {
    for (const part of LIT) {
      expect(
        degreesApart(hueOf(part, fuel), hueOf("end", fuel)),
        part,
      ).toBeLessThan(35);
    }
  });

  it("is blue where it leaves the nozzle", () => {
    const [red, green, blue] = FUEL_COLORS[fuel].root;

    expect(blue).toBeGreaterThan(Math.max(red, green) * 2);
  });

  it("gives off some light in what every shader asks for", () => {
    for (const part of ["light", "mouth"] as const) {
      expect(Math.max(...FUEL_COLORS[fuel][part])).toBeCloseTo(1, 0);
    }
  });
});

describe("the jet as its fuel changes", () => {
  it.each(NAMES.flatMap((from) => NAMES.map((to) => [from, to] as const)))(
    "never shows a colour on the jet that neither has, from %s to %s",
    (from, to) => {
      const blend = new FuelBlend(from);
      const seen = () =>
        flameColors.light.value.clone().multiply(flameColors.onPaint.value);
      const before = seen();
      const after = new Vector3(...FUEL_COLORS[to].light).multiply(
        new Vector3(...FUEL_COLORS[to].onPaint),
      );
      const least = before.clone().min(after).subScalar(1e-6);
      const most = before.clone().max(after).addScalar(1e-6);

      blend.turnTo(to);
      while (blend.step(FRAME_SECONDS)) {
        expect(seen().clamp(least, most)).toEqual(seen());
      }
    },
  );
});

describe("the change to another fuel", () => {
  it("is pink as the page opens", () => {
    expect(useFuel.getState().fuel).toBe("pink");
    expectFuel("pink");
  });

  it("takes half a second, and ends on its colours to the last digit", () => {
    const blend = new FuelBlend("standard");
    let frames = 0;

    expectFuel("standard");
    blend.turnTo("blue");
    while (blend.step(FRAME_SECONDS)) frames += 1;

    expect(frames * FRAME_SECONDS).toBeCloseTo(0.5, 1);
    expectFuel("blue");
    expect(blend.step(FRAME_SECONDS)).toBe(false);
  });

  it("goes on from where it is when another is chosen half way", () => {
    const blend = new FuelBlend("standard");
    const { value: light } = flameColors.light;

    blend.turnTo("blue");
    for (let i = 0; i < 15; i += 1) blend.step(FRAME_SECONDS);

    const before = light.clone();

    blend.turnTo("pink");
    blend.step(FRAME_SECONDS);
    expect(light.distanceTo(before)).toBeLessThan(0.05);
    while (blend.step(FRAME_SECONDS));
    expectFuel("pink");
  });

  it("writes in the same uniforms, so no shader is made anew", () => {
    const puffs = new TunnelPuffs();
    const before = PARTS.map((part) => [
      flameColors[part],
      flameColors[part].value,
    ]);
    const { emission, radiance } = HOOKS;
    const { material } = puffs.group.children[0] as unknown as {
      material: { colorNode: unknown; version: number };
    };
    const { version } = material;
    const blend = new FuelBlend("pink");

    for (const { fuel } of FUELS) {
      blend.turnTo(fuel);
      blend.settle();
    }

    for (const [index, part] of PARTS.entries()) {
      expect(flameColors[part]).toBe(before[index]![0]);
      expect(flameColors[part].value).toBe(before[index]![1]);
      expect(flameColors[part].value).toBeInstanceOf(Vector3);
    }
    expect(HOOKS).toEqual({ emission, radiance });
    expect(material.colorNode).toBe(flameColors.steam);
    expect(material.version).toBe(version);
    puffs.dispose();
  });
});

describe("the bench's fuel", () => {
  const fuelTile = () =>
    groupNamed("engines")
      .tiles()
      .find(({ id }) => id === "fuel")!;

  it("goes round all of them, and says which is in and which comes", () => {
    const seen: string[] = [];

    for (const { name } of FUELS) {
      const { spoken, value } = fuelTile();

      expect(value).toBe(name);
      expect(spoken).toContain(`Fuel: ${name}`);
      seen.push(useFuel.getState().fuel);
      fuelTile().activate();
    }

    expect(seen.toSorted()).toEqual(NAMES.toSorted());
    expect(useFuel.getState().fuel).toBe(DEFAULT_FUEL);
  });

  it("is as large as the engines' own button", () => {
    const [engines] = groupNamed("engines").tiles();

    expect(fuelTile().box.width).toBe(engines!.box.width);
    expect(fuelTile().box.height).toBe(engines!.box.height);
  });
});
