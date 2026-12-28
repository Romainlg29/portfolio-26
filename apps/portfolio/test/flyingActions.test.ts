import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { press, turnTo } from "../src/jet/cockpit/actions";
import { followRadar } from "../src/jet/cockpit/flyingActions";
import { controlNamed } from "../src/jet/cockpit/controls";
import {
  type Condition,
  type FlyingSeat,
  type RadarMode,
  takeSeat,
} from "../src/jet/cockpit/seat";
import { isOn, switchTo, useCockpit } from "../src/jet/cockpit/useCockpit";
import { useEngines } from "../src/jet/engines";

const act = vi.fn<FlyingSeat["act"]>();
const moveLever = vi.fn<FlyingSeat["moveLever"]>();
const arm = vi.fn<FlyingSeat["arm"]>();
let chaffLeft = 1;
let firstEngine: Condition = "whole";
let radarMode: RadarMode = "search";
const seat = {
  act,
  moveLever,
  arm,
  toggleBrake: () => true,
  readIsBrakeOut: () => false,
  readArms: () => ({ chaff: chaffLeft }),
  readRadar: () => radarMode,
  readCondition: () => ({ leftEngine: firstEngine }),
} as unknown as FlyingSeat;

let leave = (): void => undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  switchTo("master-arm", true);
  leave = takeSeat(seat);
});

afterEach(() => {
  leave();
  vi.useRealTimers();
});

const message = (): string => useCockpit.getState().message;

describe("the controls in a fight", () => {
  it("fires and launches from the stick", () => {
    press("trigger");
    press("release");

    expect(act.mock.calls).toEqual([["fire"], ["launch"]]);
  });

  it("holds the weapons while the master arm is safe", () => {
    switchTo("master-arm", false);
    press("trigger");
    press("release");

    expect(act).not.toHaveBeenCalled();
    expect(message()).toContain("master arm is safe");
  });

  it("puts flares out each time the switch is thrown", () => {
    press("flares");
    vi.runAllTimers();
    press("flares");

    expect(act.mock.calls).toEqual([["releaseFlares"], ["releaseFlares"]]);
  });

  it("throws chaff only while there is some", () => {
    press("chaff");
    chaffLeft = 0;
    press("chaff");

    expect(act.mock.calls).toEqual([["releaseChaff"]]);
    expect(message()).toContain("none left");
  });

  it("stands the radar's switch as the radar is", () => {
    followRadar();
    expect(isOn("radar")).toBe(true);

    press("radar");
    expect(act).toHaveBeenCalledWith("switchRadar");

    radarMode = "off";
    followRadar();
    expect(isOn("radar")).toBe(false);
  });

  it("gives the lever to the pilot's own", () => {
    turnTo(controlNamed("throttle"), 0.4);

    expect(moveLever).toHaveBeenCalledWith(0.4);
  });

  it("leaves the engines alone, and says why", () => {
    const before = useEngines.getState();

    press("first-engine");
    vi.runAllTimers();

    expect(useEngines.getState()).toEqual(before);
    expect(message()).toContain("in flight");
  });

  it("puts a fire out with the switch of the engine that burns", () => {
    firstEngine = "burning";
    press("second-engine");
    expect(act).not.toHaveBeenCalled();

    press("first-engine");
    firstEngine = "whole";
    expect(act.mock.calls).toEqual([["putOutFire"]]);
  });
});
