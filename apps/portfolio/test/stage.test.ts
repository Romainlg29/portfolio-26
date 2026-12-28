import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dropHandle,
  pressHandle,
  pullHandle,
  takeHandle,
} from "@/jet/cockpit/ejectPull";
import { Canopy } from "@/stage/Canopy";
import {
  CLOSING_SECONDS,
  closingDegrees,
  OPEN_DEGREES,
  OPENING_SECONDS,
  openingDegrees,
} from "@/stage/canopyCurves";
import { Climb } from "@/stage/Climb";
import { ClimbPath, POSE_SIZE } from "@/stage/climbPath";
import { Ejection, ejection, poseEjected } from "@/stage/ejection";
import {
  DARK_SECONDS,
  ejectionShake,
  riseMeters,
} from "@/stage/ejectionCurves";
import { shake } from "@/stage/shake";
import { engineShake, feltAt, mainsLeft, rumble } from "@/stage/tremorCurves";
import { useAct } from "@/stage/useAct";

vi.mock("@/scene/isCalm", () => ({ isCalm: () => false }));
vi.stubGlobal("document", { documentElement: { dataset: {} } });

const FRAME = 1 / 60;
const SEAT = Float64Array.of(0, 1.02, -3.62, 0, 0.8, -4.7, 62, 0.05, 0.04);

/** The most a curve moves in a frame, all along it. */
const quickest = (read: (at: number) => number, seconds: number): number => {
  let most = 0;

  for (let at = 0; at < seconds; at += FRAME) {
    most = Math.max(most, Math.abs(read(at + FRAME) - read(at)));
  }

  return most;
};

describe("the canopy", () => {
  it("opens and shuts from end to end, over seconds and never in a jump", () => {
    expect(openingDegrees(0)).toBe(0);
    expect(openingDegrees(OPENING_SECONDS)).toBeCloseTo(OPEN_DEGREES);
    expect(closingDegrees(0)).toBeCloseTo(OPEN_DEGREES);
    expect(closingDegrees(CLOSING_SECONDS)).toBeCloseTo(0);
    expect(quickest(openingDegrees, OPENING_SECONDS)).toBeLessThan(0.5);
    expect(quickest(closingDegrees, CLOSING_SECONDS)).toBeLessThan(0.5);
  });

  it("lets go of its latches before it rises, and shuts slowly on its seal", () => {
    expect(openingDegrees(0.45)).toBeGreaterThan(0);
    expect(openingDegrees(0.45)).toBeLessThan(1);
    expect(closingDegrees(CLOSING_SECONDS - 1.2)).toBeLessThan(3);
  });

  it("turns back from where it is", () => {
    const canopy = new Canopy();

    canopy.turnTo(true);
    for (let i = 0; i < 150; i += 1) canopy.step(FRAME);

    const { degrees } = canopy;

    expect(degrees).toBeGreaterThan(10);
    canopy.turnTo(false);
    canopy.step(FRAME);
    expect(Math.abs(canopy.degrees - degrees)).toBeLessThan(0.6);
    for (let i = 0; canopy.isMoving && i < 1000; i += 1) canopy.step(FRAME);
    expect(canopy.degrees).toBe(0);
  });
});

describe("climbing in", () => {
  const beside = [
    Float64Array.of(-7.19, -0.98, -15.7, -2.55, -0.83, -6.7, 37, 0.9, 0.35),
    Float64Array.of(-5.2, 2.2, 15, 1, -0.2, 8, 38, 0.9, 0.35),
  ];

  it("ends in the seat, and starts where the camera is", () => {
    const pose = new Float64Array(POSE_SIZE);

    for (const outside of beside) {
      const path = new ClimbPath(outside, SEAT);

      path.read(0, pose);
      expect([...pose]).toEqual([...outside]);
      path.read(1, pose);
      for (let i = 0; i < POSE_SIZE; i += 1) {
        expect(pose[i]).toBeCloseTo(SEAT[i]!, 6);
      }
    }
  });

  it("goes over the jet's skin, and never looks straight down", () => {
    const pose = new Float64Array(POSE_SIZE);
    const eye = new Vector3();
    const ahead = new Vector3();

    for (const outside of beside) {
      const path = new ClimbPath(outside, SEAT);

      for (let share = 0; share <= 1; share += 0.01) {
        path.read(share, pose);
        eye.fromArray(pose, 0);
        ahead.fromArray(pose, 3).sub(eye);

        const isOverJet = Math.abs(eye.x) < 1.2 && eye.z > -8 && eye.z < -4.6;

        if (isOverJet) expect(eye.y).toBeGreaterThan(1.1);
        expect(ahead.length()).toBeGreaterThan(0.5);
        expect(Math.abs(ahead.normalize().y)).toBeLessThan(0.95);
      }
    }
  });
});

describe("a climb", () => {
  const beside = Float64Array.of(
    -7.19,
    -0.98,
    -15.7,
    -2.55,
    -0.83,
    -6.7,
    37,
    0.9,
    0.35,
  );

  /** The seconds it takes to be there. */
  const finish = (climb: Climb, pose: Float64Array): number => {
    let seconds = 0;

    while (!climb.step(FRAME, pose) && seconds < 20) seconds += FRAME;

    return seconds;
  };

  it("is over in four seconds, each way", () => {
    const climb = new Climb();
    const pose = new Float64Array(POSE_SIZE);

    climb.start(true, beside, SEAT);
    expect(finish(climb, pose)).toBeLessThanOrEqual(4.05);
    climb.end();
    climb.start(false, SEAT, beside);
    expect(finish(climb, pose)).toBeLessThanOrEqual(4.05);
    expect(pose[2]).toBeCloseTo(beside[2]!);
  });

  it("turns back from where it is", () => {
    const climb = new Climb();
    const pose = new Float64Array(POSE_SIZE);
    const before = new Float64Array(POSE_SIZE);

    climb.start(true, beside, SEAT);
    for (let i = 0; i < 120; i += 1) climb.step(FRAME, before);
    climb.start(false, before, beside);
    climb.step(FRAME, pose);
    expect(Math.abs(pose[2]! - before[2]!)).toBeLessThan(0.4);
    finish(climb, pose);
    expect(pose[0]).toBeCloseTo(beside[0]!);
  });
});

describe("an ejection", () => {
  afterEach(() => {
    vi.useRealTimers();
    ejection.end();
    useAct.setState({ act: null });
  });

  it("comes to each of its moments once, however long a frame is", () => {
    const seat = new Ejection();
    const reached: string[] = [];

    seat.start();
    for (let i = 0; i < 100; i += 1) {
      const moment = seat.step(0.05);

      if (moment) reached.push(moment);
    }

    expect(reached).toEqual(["rocket", "dark", "awake"]);
  });

  it("goes dark under the roof, and looks down without turning over", () => {
    const pose = new Float64Array(POSE_SIZE);

    for (let at = 0; at <= DARK_SECONDS; at += FRAME) {
      poseEjected(at, SEAT, pose);
      expect(pose[1]).toBeLessThan(9);
      // Ahead stays ahead: past the vertical the picture would flip
      expect(pose[5]! - pose[2]!).toBeLessThan(-0.3);
    }
    expect(riseMeters(DARK_SECONDS)).toBeGreaterThan(5);
    expect(ejectionShake(0.75)).toBeGreaterThan(ejectionShake(0.5));
  });

  it("takes a pull, a long hold or two presses, and nothing less", () => {
    vi.useFakeTimers();
    takeHandle();
    vi.advanceTimersByTime(300);
    dropHandle();
    vi.advanceTimersByTime(2000);
    pressHandle();
    vi.advanceTimersByTime(9000);
    pressHandle();
    expect(useAct.getState().act).toBeNull();
    pressHandle();
    expect(useAct.getState().act).toBe("ejection");

    ejection.end();
    useAct.setState({ act: null });
    takeHandle();
    pullHandle(20);
    expect(useAct.getState().act).toBeNull();
    pullHandle(90);
    expect(useAct.getState().act).toBe("ejection");
  });
});

describe("the tremor", () => {
  it("grows with the throttle, and jumps as the reheat lights", () => {
    expect(engineShake(0.1, 0, 0)).toBe(0);
    expect(engineShake(0.9, 0, 0)).toBeGreaterThan(engineShake(0.5, 0, 0));
    expect(engineShake(1, 0.05, 0)).toBeGreaterThan(engineShake(1, 0, 0) + 0.3);
    expect(engineShake(1.1, 1, 9)).toBeLessThan(engineShake(1.1, 1, 0));
  });

  it("shakes less in the seat than beside the jet", () => {
    expect(feltAt("cockpit", false)).toBeGreaterThan(0);
    expect(feltAt("cockpit", false)).toBeLessThan(feltAt("jet", false));
  });

  it("leaves a page that is read alone", () => {
    expect(feltAt("console", false)).toBe(0);
    expect(feltAt("jet", true)).toBeGreaterThan(feltAt("jet", false));
    expect(mainsLeft(0, 3)).toBe(1);
  });

  it("stays small, and leaves a still camera as it is", () => {
    const camera = new PerspectiveCamera();

    shake(camera, 0, 1);
    expect(camera.position.length()).toBe(0);
    shake(camera, 1, 1);
    expect(camera.position.length()).toBeLessThan(0.01);
    for (let at = 0; at < 3; at += 0.01) {
      expect(Math.abs(rumble(at, 2))).toBeLessThanOrEqual(1);
    }
  });
});
