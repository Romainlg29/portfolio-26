import { MathUtils } from "three";
import { describe, expect, it } from "vitest";
import { fitFraming, frameScreen, type Framing } from "@/camera/framing";
import { shotOf } from "@/camera/shots";
import { viewOf } from "@/camera/stations";
import { passageBetween } from "@/camera/useCut";
import { matchRoute } from "@/router";
import { Spring } from "@/scene/Spring";

const wide: Framing = {
  position: [0, 0, 10],
  target: [0, 0, 0],
  fov: 30,
  motion: { right: 0, up: 0, forward: 0 },
};

const widthSeen = (framing: Framing, aspect: number): number =>
  2 * 10 * Math.tan(MathUtils.degToRad(framing.fov) / 2) * aspect;

describe("fitFraming", () => {
  it("leaves a view alone in the window it was framed for", () => {
    expect(fitFraming(wide, 16 / 9)).toBe(wide);
    expect(fitFraming(wide, 21 / 9)).toBe(wide);
  });

  it("keeps the middle seven tenths across in a narrower one", () => {
    const seen = widthSeen(fitFraming(wide, 1.1), 1.1);

    expect(seen).toBeCloseTo(widthSeen(wide, 16 / 9) * 0.7, 5);
  });
});

describe("frameScreen", () => {
  const screen = {
    center: [1, 2, 3] as [number, number, number],
    normal: [0, 0, 2] as [number, number, number],
    widthMeters: 0.5,
    heightMeters: 0.33,
  };

  it("stands square to the screen, further back in a narrow window", () => {
    const landscape = frameScreen(screen, 16 / 9);
    const portrait = frameScreen(screen, 9 / 19);

    expect(landscape.position.slice(0, 2)).toEqual([1, 2]);
    expect(portrait.position[2]).toBeGreaterThan(landscape.position[2]);
  });

  it("holds the whole width of the screen", () => {
    const aspect = 9 / 19;
    const { position, fov } = frameScreen(screen, aspect);
    const distance = position[2] - 3;
    const across =
      2 * distance * Math.tan(MathUtils.degToRad(fov) / 2) * aspect;

    expect(across).toBeGreaterThanOrEqual(screen.widthMeters);
  });
});

describe("a monitor read at the desk", () => {
  const screen = {
    center: [1, 1, 3] as [number, number, number],
    normal: [0, 0, 1] as [number, number, number],
    widthMeters: 0.5,
    heightMeters: 0.33,
  };
  const isAlone = (width: number, height: number): boolean => {
    const { target } = shotOf(
      matchRoute("/projects"),
      "front",
      { width, height },
      () => screen,
    );

    return target.every((value, axis) => value === screen.center[axis]);
  };

  it("has a phone's window to itself, upright or sideways", () => {
    expect(isAlone(393, 852)).toBe(true);
    expect(isAlone(852, 393)).toBe(true);
  });

  it("shares a wide window with the other", () => {
    expect(isAlone(1440, 900)).toBe(false);
  });
});

describe("the sides of the jet", () => {
  it("are only chosen at the jet's station", () => {
    expect(viewOf(matchRoute("/jet"), "rear")).toBe("jet-rear");
    expect(viewOf(matchRoute("/"), "rear")).toBe("desk");
  });

  it("are flown between, but for a flight through the jet", () => {
    expect(passageBetween("jet", "jet-rear", false)).toBe("fly");
    expect(passageBetween("jet-bay", "jet-rear", false)).toBe("cut");
    expect(passageBetween("jet-rear", "jet-flames", false)).toBe("fly");
    expect(passageBetween("jet-flames", "jet-nozzles", false)).toBe("fly");
    expect(passageBetween("jet-nozzles", "jet", false)).toBe("cut");
    expect(passageBetween("jet-flames", "jet-bay", false)).toBe("cut");
  });

  it("are climbed from, into the cockpit and back, but from under it", () => {
    expect(passageBetween("jet", "cockpit", false)).toBe("climb");
    expect(passageBetween("cockpit", "jet-rear", false)).toBe("climb");
    expect(passageBetween("jet-bay", "cockpit", false)).toBe("cut");
    expect(passageBetween("cockpit", "desk", false)).toBe("cut");
  });

  it("are cut to for who asked for less motion, and at the first view", () => {
    expect(passageBetween("jet", "cockpit", true)).toBe("cut");
    expect(passageBetween(null, "cockpit", false)).toBe("cut");
    expect(passageBetween("jet", "jet", true)).toBe("stay");
  });
});

describe("Spring", () => {
  const run = (spring: Spring, seconds: number, frames: number): void => {
    for (let i = 0; i < frames; i += 1) spring.step(seconds / frames);
  };

  it("moves the same at any frame rate", () => {
    const slow = new Spring(1, 3);
    const quick = new Spring(1, 3);

    for (const spring of [slow, quick]) spring.goals[0] = 5;
    run(slow, 1, 10);
    run(quick, 1, 240);

    expect(slow.values[0]).toBeCloseTo(quick.values[0]!, 9);
  });

  it("turns to a new goal without a jump, and never passes it", () => {
    const spring = new Spring(1, 3);

    spring.goals[0] = 5;
    run(spring, 0.4, 24);

    const before = spring.values[0]!;

    spring.goals[0] = 20;
    spring.step(1 / 240);
    expect(Math.abs(spring.values[0]! - before)).toBeLessThan(0.1);

    run(spring, 10, 600);
    expect(spring.values[0]).toBe(20);
    expect(spring.step(1 / 60)).toBe(false);
  });
});
