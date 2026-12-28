import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wideScreenTiles } from "@/jet/cockpit/paintWideScreen";
import { engineTraces, TRACE_LENGTH } from "@/jet/cockpit/pages/engineTraces";
import { nextNode } from "@/jet/cockpit/pages/powerNodes";
import { showPage, useCockpit } from "@/jet/cockpit/useCockpit";
import { turnEngines, useEngines } from "@/jet/engines";
import { act, runPower, startEverything, usePower } from "@/jet/power";
import { flight } from "@/jet/settings";

const FRAME_SECONDS = 1 / 60;
const parked = usePower.getState();

const turnFor = (seconds: number): void => {
  for (let i = 0; i < seconds * 60; i += 1) {
    runPower(FRAME_SECONDS);
    turnEngines(FRAME_SECONDS);
  }
};

const tile = (name: string) =>
  wideScreenTiles(null).find(({ id }) => id === name)!;
const press = (name: string): void => tile(name).activate();

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  useEngines.getState().stop();
  for (let i = 0; i < 20 * 60; i += 1) turnEngines(FRAME_SECONDS);
  usePower.setState(parked, true);
  runPower(0);
  vi.runAllTimers();
  vi.useRealTimers();
});

describe("the power map", () => {
  it("starts the jet when what is marked is pressed each time", () => {
    const pressed: string[] = [];

    showPage("checklist");
    for (let node = nextNode(); node !== null; node = nextNode()) {
      expect(pressed, "is not asked for twice").not.toContain(node);
      expect(tile(`node-${node}`).spoken).toContain("next");
      pressed.push(node);
      press(`node-${node}`);
      turnFor(20);
    }

    expect(pressed).toEqual([
      "battery",
      "auxiliary",
      "master",
      "left",
      "right",
      "external",
    ]);
    expect(useEngines.getState().phases).toEqual({
      left: "running",
      right: "running",
    });
    expect(usePower.getState().externalPower).toBe(false);
    expect(usePower.getState().isMainPowered).toBe(true);
  });

  it("turns a part off with a second press, but not the last power", () => {
    showPage("checklist");
    press("node-battery");
    press("node-external");
    expect(usePower.getState().externalPower).toBe(false);

    press("node-battery");
    expect(usePower.getState().battery, "left on").toBe(true);
    expect(useCockpit.getState().message).toContain("last power");

    press("node-external");
    press("node-battery");
    expect(usePower.getState().battery).toBe(false);
    expect(usePower.getState().isPowered).toBe(true);
  });

  it("asks for a generator that is off before the cable is unplugged", () => {
    act("right-generator-off");
    startEverything();
    turnFor(1);
    act("right-generator-off");
    for (const action of ["auxiliary-on", "master-on"] as const) act(action);
    turnFor(5);
    act("left-on");
    act("right-on");
    turnFor(20);

    expect(nextNode()).toBe("right-generator");
  });

  it("marks nothing while the jet shuts down by itself", () => {
    startEverything();
    turnFor(30);
    showPage("checklist");
    press("automatic");
    expect(usePower.getState().automatic?.id).toBe("shutdown");
    expect(nextNode()).toBeNull();
  });
});

describe("the engines' page", () => {
  it("starts one, runs it up and stops it", () => {
    act("auxiliary-on");
    act("master-on");
    turnFor(5);
    showPage("engines");
    press("engine-left");
    expect(useEngines.getState().phases.left).toBe("starting");
    turnFor(20);
    press("throttle-reheat");
    expect(flight.values.throttle).toBeCloseTo(1.1);
    press("engine-left");
    expect(useEngines.getState().phases.left).toBe("stopping");
    expect(flight.values.throttle).toBe(0);
  });

  it("keeps the last half minute of what they read, and no more", () => {
    startEverything();
    turnFor(60);
    expect(engineTraces.left.coreShare).toHaveLength(TRACE_LENGTH);
    expect(engineTraces.left.coreShare.at(-1)).toBeGreaterThan(0.5);
    expect(engineTraces.right.fuel).toHaveLength(TRACE_LENGTH);
  });
});

describe("the whole jet", () => {
  it("tells how each part is, and leads to its page", () => {
    showPage("overview");
    expect(tile("part-battery").spoken).toBe("Battery, off");
    act("battery-on");
    expect(tile("part-battery").spoken).toBe("Battery, on");

    for (const [part, page] of [
      ["part-battery", "checklist"],
      ["part-left", "engines"],
      ["part-weapons", "stores"],
      ["part-radar", "radar"],
    ] as const) {
      showPage("overview");
      press(part);
      expect(useCockpit.getState().page).toBe(page);
    }
  });
});
