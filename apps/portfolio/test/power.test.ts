import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { controlNamed } from "@/jet/cockpit/controls";
import { press } from "@/jet/cockpit/actions";
import { poseOf } from "@/jet/cockpit/controlPose";
import { areScreensLit, useScreenPower } from "@/jet/cockpit/screenPower";
import { isOn, useCockpit } from "@/jet/cockpit/useCockpit";
import { isTurning, turnEngines, useEngines } from "@/jet/engines";
import {
  act,
  cautionsOf,
  type ChecklistId,
  checklists,
  nextItem,
  readStatus,
  runPower,
  startEverything,
  stopEverything,
  usePower,
} from "@/jet/power";
import { flight } from "@/jet/settings";
import { type Cue, onCue } from "@/sound/cues";

const FRAME_SECONDS = 1 / 60;
const parked = usePower.getState();

/** Lets time pass, as the scene's frames do. */
const turnFor = (seconds: number): void => {
  for (let i = 0; i < seconds * 60; i += 1) {
    runPower(FRAME_SECONDS);
    turnEngines(FRAME_SECONDS);
  }
};

const phases = () => useEngines.getState().phases;
const doneOf = (id: ChecklistId): string[] =>
  checklists[id].filter((item) => item.isDone(readStatus())).map((i) => i.id);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  useEngines.getState().stop();
  for (let i = 0; i < 20 * 60; i += 1) turnEngines(FRAME_SECONDS);
  usePower.setState(parked, true);
  runPower(0);
  vi.runAllTimers();
  vi.useRealTimers();
});

describe("the jet's power", () => {
  it("is the desk's cables when nobody has touched it", () => {
    expect(usePower.getState().isPowered).toBe(true);
    expect(usePower.getState().battery).toBe(false);
    expect(cautionsOf(usePower.getState(), phases())).toEqual([]);
    expect(runPower(FRAME_SECONDS), "asks for no frame").toBe(false);
  });

  it("goes with the last source, and comes back with any", () => {
    act("external-off");
    expect(usePower.getState().isPowered).toBe(false);
    act("battery-on");
    expect(usePower.getState().isPowered).toBe(true);
    expect(usePower.getState().isMainPowered).toBe(false);
    act("auxiliary-on");
    turnFor(4);
    expect(usePower.getState().isMainPowered).toBe(true);
    act("battery-off");
    expect(usePower.getState().isPowered).toBe(true);
  });

  it("does not turn the auxiliary unit without a battery", () => {
    act("external-off");
    act("auxiliary-on");
    expect(usePower.getState().auxiliaryPower).toBe(false);
    expect(usePower.getState().message).toContain("battery off");
  });
});

describe("an engine's start", () => {
  it("says what is missing, one thing after another, then starts", () => {
    const answers: string[] = [];
    const attempt = (): void => {
      act("left-on");
      answers.push(usePower.getState().message);
    };

    act("external-off");
    attempt();
    act("battery-on");
    attempt();
    act("master-on");
    flight.set({ throttle: 0.4 });
    attempt();
    flight.set({ throttle: 0 });
    attempt();
    expect(phases().left).toBe("off");
    act("auxiliary-on");
    turnFor(4);
    attempt();

    expect(answers).toEqual([
      "Engine 1: no power: battery off",
      "Engine 1: engine master is off",
      "Engine 1: throttle not at idle",
      "Engine 1: no start air: start the APU",
      "Engine 1: starting",
    ]);
  });

  it("is lost with its air until the fuel is lit, and not after", () => {
    act("battery-on");
    act("master-on");
    act("left-on");
    turnFor(0.3);
    act("external-off");
    turnFor(0.1);
    expect(phases().left).toBe("stopping");

    act("external-on");
    act("left-on");
    turnFor(2.5);
    act("external-off");
    turnFor(4);
    expect(phases().left).toBe("running");
  });

  it("has air from the engine that runs, whose generator is on line", () => {
    act("battery-on");
    act("master-on");
    act("left-on");
    turnFor(7);
    act("external-off");
    expect(usePower.getState().generatorShares).toEqual({ left: 1, right: 0 });
    expect(usePower.getState().isMainPowered).toBe(true);
    act("right-on");
    turnFor(7);
    expect(phases()).toEqual({ left: "running", right: "running" });
    act("master-off");
    expect(phases()).toEqual({ left: "stopping", right: "stopping" });
  });
});

describe("the switches that are left on", () => {
  it("needs the switches that are left on, and says which is not", () => {
    act("battery-on");
    act("master-on");
    for (const [off, on, words] of [
      ["ignition-off", "ignition-on", "ignition is off"],
      ["control-secondary", "control-primary", "not on primary"],
      ["boost-off", "boost-on", "fuel boost is off"],
    ] as const) {
      act(off);
      expect(cautionsOf(usePower.getState(), phases())).toHaveLength(3);
      act("left-on");
      expect(usePower.getState().message).toContain(words);
      act(on);
    }
    expect(phases().left).toBe("off");
    act("left-on");
    turnFor(0.3);
    act("ignition-off");
    turnFor(0.1);
    expect(phases().left).toBe("stopping");
    expect(usePower.getState().message).toContain("no spark");
  });
});

describe("a generator's switch", () => {
  it("takes it off the line, and the light with the last one", () => {
    startEverything();
    turnFor(17);
    act("battery-off");
    act("auxiliary-off");
    turnFor(4);
    act("left-generator-off");
    expect(usePower.getState().isPowered).toBe(true);
    act("right-generator-off");
    expect(usePower.getState().isPowered).toBe(false);
    act("left-generator-on");
    turnFor(2);
    expect(usePower.getState().generatorShares).toEqual({ left: 1, right: 0 });
    expect(usePower.getState().isPowered).toBe(true);
  });
});

describe("the checklists", () => {
  it("tick themselves in any order, and name the first left", () => {
    act("master-on");
    expect(doneOf("start")).toEqual(["external", "master"]);
    expect(nextItem("start", readStatus())?.id).toBe("battery");
    act("battery-on");
    expect(nextItem("start", readStatus())?.id).toBe("auxiliary");
    act("left-on");
    act("right-on");
    turnFor(8);
    // Both engines run without it: there is nothing left to start with it
    expect(nextItem("start", readStatus())?.id).toBe("unplug");
    act("external-off");
    expect(nextItem("start", readStatus())).toBeNull();
  });

  it("open on the desk's cables, and ask for them back without generators", () => {
    expect(doneOf("start")).toEqual(["external"]);
    act("external-off");
    expect(nextItem("start", readStatus())?.id).toBe("external");
    expect(doneOf("start")).toEqual([]);
  });

  it.each(["start", "shutdown"] as const)(
    "come to their end when only the next item of the %s is pressed",
    (id) => {
      if (id === "shutdown") {
        startEverything();
        turnFor(15);
        flight.set({ throttle: 0.8 });
      }
      for (let i = 0; i < 12; i += 1) {
        const action = nextItem(id, readStatus())?.action;

        if (action) act(action);
        turnFor(6);
      }

      expect(nextItem(id, readStatus())).toBeNull();
    },
  );
});

describe("the automatic sequence", () => {
  it("starts engine 1, then engine 2, and leaves the cables", () => {
    const cues: Cue[] = [];
    const stop = onCue((cue) => cues.push(cue));

    flight.set({ throttle: 0.7 });
    startEverything();
    turnFor(2);
    expect(phases()).toEqual({ left: "starting", right: "off" });
    turnFor(3);
    expect(isTurning(phases().right)).toBe(true);
    turnFor(8);
    expect(nextItem("start", readStatus())).toBeNull();
    expect(usePower.getState().automatic).toBeNull();
    expect(usePower.getState().externalPower).toBe(false);
    expect(cues.filter(({ name }) => name === "igniter")).toHaveLength(2);
    expect(cues.at(-1)?.name).toBe("tone");
    stop();
  });

  it("starts a jet that is cold and dark, and shuts it with the light on", () => {
    let wasDark = false;
    const stop = usePower.subscribe(({ isPowered }) => {
      wasDark ||= !isPowered;
    });

    act("external-off");
    startEverything();
    turnFor(17);
    expect(nextItem("start", readStatus())).toBeNull();

    wasDark = false;
    stopEverything();
    turnFor(16);
    expect(nextItem("shutdown", readStatus())).toBeNull();
    expect(wasDark).toBe(false);
    stop();
  });

  it("puts back what was switched off before it starts", () => {
    act("ignition-off");
    act("boost-off");
    act("control-secondary");
    act("right-generator-off");
    startEverything();
    turnFor(18);
    expect(nextItem("start", readStatus())).toBeNull();
    expect(cautionsOf(usePower.getState(), phases())).toEqual([]);
  });

  it("leaves the switches to the hand that takes one", () => {
    startEverything();
    turnFor(0.5);
    act("battery-off");
    turnFor(4);
    expect(usePower.getState().automatic).toBeNull();
    expect(phases().left).toBe("off");
  });
});

describe("the cockpit's power switches", () => {
  it("stand as the jet does, whoever threw them", () => {
    act("battery-on");
    expect(isOn("battery")).toBe(true);
    expect(isOn("external-power")).toBe(true);
    press("external-power");
    expect(usePower.getState().externalPower).toBe(false);
    press("auxiliary-power");
    expect(usePower.getState().auxiliaryPower).toBe(true);
  });

  it("go back by themselves when the jet refuses", () => {
    const limits = { min: -25, max: 25 };
    const atRest = poseOf(controlNamed("first-engine"), limits);

    press("first-engine");
    expect(poseOf(controlNamed("first-engine"), limits)).not.toBe(atRest);
    expect(useCockpit.getState().message).toContain("engine master is off");
    vi.advanceTimersByTime(400);
    expect(poseOf(controlNamed("first-engine"), limits)).toBe(atRest);
  });

  it("darken the screens, which come back in their own time", () => {
    const areLit = () => areScreensLit(useScreenPower.getState());

    press("external-power");
    expect(useScreenPower.getState().isDark).toBe(true);
    press("battery");
    expect(useScreenPower.getState().isDark).toBe(false);
    expect(areLit()).toBe(false);
    vi.advanceTimersByTime(3000);
    expect(areLit()).toBe(true);
  });
});
