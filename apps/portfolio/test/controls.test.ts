import { readFileSync } from "node:fs";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { press, turnTo } from "@/jet/cockpit/actions";
import { controlNamed, controls, panels } from "@/jet/cockpit/controls";
import { describeControl } from "@/jet/cockpit/controlPose";
import { answerTo } from "@/jet/cockpit/dataEntry/codes";
import { useDataEntry } from "@/jet/cockpit/dataEntry/useDataEntry";
import {
  type EnvironmentDemand,
  settledEnvironment,
  stepEnvironment,
} from "@/jet/cockpit/environment/environmentModel";
import { useEnvironment } from "@/jet/cockpit/environment/useEnvironment";
import type { KeypadKey } from "@/jet/cockpit/controlRow";
import { wideScreenTiles } from "@/jet/cockpit/paintWideScreen";
import { stepInPanel } from "@/jet/cockpit/panelSteps";
import { trimOf } from "@/jet/cockpit/trim";
import { isOn, showPage, useCockpit } from "@/jet/cockpit/useCockpit";
import { act, usePower } from "@/jet/power";
import {
  ABOARD,
  hangarRangeMeters,
  useMeasures,
  useSensors,
  useWeightOnWheels,
} from "@/jet/sensors";
import { useJetSettings } from "@/jet/settings";

// Before the modules, which may set one as they load
vi.hoisted(() => void vi.useFakeTimers());

type ModelNode = { name?: string; extras?: { group?: string } };

/** The names and groups of a model's nodes, without its meshes. */
const nodesOf = (file: string): readonly ModelNode[] => {
  const bytes = readFileSync(
    new URL(`../public/models/${file}`, import.meta.url),
  );
  const length = bytes.readUInt32LE(12);
  const { nodes } = JSON.parse(bytes.toString("utf8", 20, 20 + length)) as {
    nodes: readonly ModelNode[];
  };

  return nodes;
};

/** What the pilot's hands and feet are on, by the rig's own groups. */
const IN_HAND =
  /^(?:console_buttons|guards|knobs|levers|panel_buttons|pedals|stick|stick_grip|throttle|throttle_grip|toggles)$/;
/** One stick on two axes: it is pressed by its first. */
const SILENT = new Set(["CTRL_Stick_Roll"]);

const first = useCockpit.getState();
const parked = usePower.getState();
const message = (): string => useCockpit.getState().message;
const type = (keys: readonly KeypadKey[]): void => {
  for (const key of keys) press(`keypad-${key}`);
};

beforeEach(() => {
  useJetSettings.getState().checkControls(false);
  usePower.setState(parked, true);
  useCockpit.setState(first, true);
  useSensors.setState({ steerpoint: null });
  useWeightOnWheels.setState({ isOnWheels: true });
  useDataEntry.setState({ line: "", answer: "" });
});

afterEach(() => void vi.runAllTimers());
afterAll(() => void vi.useRealTimers());

describe("the table of the controls", () => {
  it("has a row for every control of the finest jet", () => {
    const inHand = nodesOf("jet-0.glb")
      .filter(({ extras }) => IN_HAND.test(extras?.group ?? ""))
      .map(({ name }) => name!);
    const named = controls.map(({ node }) => node);

    expect(inHand.length).toBeGreaterThan(80);
    expect(named.toSorted()).toEqual(
      inHand.filter((name) => !SILENT.has(name)).toSorted(),
    );
  });

  it("gives the Tab key few stops, and each control one name", () => {
    const labels = controls.map(({ label }) => label);

    expect(panels.length).toBeLessThanOrEqual(15);
    // The button for all the lights is in another panel than their knobs
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("answers in words that fit the foot of the wide screen", () => {
    for (const { id, kind } of controls) {
      // An ejection needs a page to flash
      if (["stick", "throttle", "pedal", "handle"].includes(kind)) continue;

      for (const _time of ["first", "again"]) {
        press(id);
        expect(message().length, message()).toBeLessThanOrEqual(62);
      }
      vi.runAllTimers();
    }
  });
});

describe("the arrow keys on a panel", () => {
  const keypad = { count: 16, columnCount: 4 };

  it("go along a row, from row to row, and stay at the ends", () => {
    expect(stepInPanel("ArrowRight", 4, keypad)).toBe(5);
    expect(stepInPanel("ArrowDown", 5, keypad)).toBe(9);
    expect(stepInPanel("ArrowUp", 2, keypad)).toBe(2);
    expect(stepInPanel("ArrowDown", 14, keypad)).toBe(14);
    expect(stepInPanel("End", 3, keypad)).toBe(15);
    expect(stepInPanel("Tab", 3, keypad)).toBeNull();
  });

  it("leave up and down to a slider", () => {
    expect(stepInPanel("ArrowUp", 1, { count: 3 }, true)).toBeNull();
    expect(stepInPanel("ArrowRight", 1, { count: 3 }, true)).toBe(2);
  });
});

describe("the outside lights", () => {
  const lights = () => useJetSettings.getState().lights;

  it("follow their switch and knob, and move them when lit elsewhere", () => {
    press("strobe");
    expect(lights().anticollision).toBe(true);
    turnTo(controlNamed("navigation-light"), 0.4);
    expect(lights().navigation).toBe(true);
    turnTo(controlNamed("navigation-light"), 0);
    expect(lights().navigation).toBe(false);

    useJetSettings.getState().toggleLight("navigation");
    expect(useCockpit.getState().knobs["navigation-light"]).toBe(0.4);
    press("all-lights");
    expect(isOn("strobe")).toBe(false);
    expect(useCockpit.getState().knobs["navigation-light"]).toBe(0);
  });
});

describe("the trim and the flight controls", () => {
  it("move the stick's neutral, a little, to either side", () => {
    expect(trimOf(0.5)).toBe(0);
    expect(trimOf(1)).toBe(-trimOf(0));
    expect(trimOf(1)).toBeLessThan(0.3);
    turnTo(controlNamed("trim-roll"), 0.75);
    expect(describeControl(controlNamed("trim-roll"))).toBe("Right 50 %");
    expect(useCockpit.getState().isLetGo).toBe(true);
    press("trim");
    expect(describeControl(controlNamed("trim-roll"))).toBe("Neutral");
  });

  it("test themselves by the switch, which falls back when it is over", () => {
    press("flight-controls");
    expect(useJetSettings.getState().isCheckingControls).toBe(true);
    useJetSettings.getState().checkControls(false);
    expect(isOn("flight-controls")).toBe(false);
  });

  it("refuse the autopilot on the ground", () => {
    press("autopilot");
    expect(message()).toContain("not on the ground");
    vi.runAllTimers();
    expect(isOn("autopilot")).toBe(false);
  });
});

describe("what the jet defends itself with", () => {
  const pressTile = (id: string): void =>
    wideScreenTiles(null)
      .find((tile) => tile.id === id)!
      .activate();

  it("throws chaff out only while its switch lets it, and has it all back", () => {
    useWeightOnWheels.setState({ isOnWheels: false });
    showPage("defence");
    pressTile("chaff");
    expect(useMeasures.getState().chaff).toBe(ABOARD.chaff);
    expect(useCockpit.getState().pointedOut).toBe("chaff");
    press("chaff");
    pressTile("chaff");
    expect(useMeasures.getState().chaff).toBeLessThan(ABOARD.chaff);
    press("chaff");
    expect(useMeasures.getState().chaff).toBe(ABOARD.chaff);
    vi.runAllTimers();
  });

  it("measures the hangar with its laser: the far wall, then the desk", () => {
    const ahead = { bearingDegrees: 0, elevationDegrees: 0 };

    expect(hangarRangeMeters(ahead)).toBeCloseTo(24.3);
    expect(
      hangarRangeMeters({ bearingDegrees: -26, elevationDegrees: -11 }),
    ).toBeCloseTo(11.9, 0);
    expect(hangarRangeMeters({ ...ahead, elevationDegrees: 40 })).toBeLessThan(
      14,
    );
  });
});

describe("the keypad", () => {
  it("sets a steerpoint, and clears it", () => {
    type(["0", "4", "5", "Dash", "6", "0", "Point", "5"]);
    expect(useDataEntry.getState().line).toBe("045-60.5");
    type(["ENT"]);
    expect(useSensors.getState().steerpoint).toEqual({
      bearingDegrees: 45,
      rangeMeters: 60_500,
    });
    type(["CLR"]);
    expect(useSensors.getState().steerpoint).toBeNull();
  });

  it("marks the chosen track, and takes back one character at a time", () => {
    type(["MRK"]);
    // On the ground there is none
    expect(useSensors.getState().steerpoint).toBeNull();
    useWeightOnWheels.setState({ isOnWheels: false });
    type(["MRK"]);
    expect(useSensors.getState().steerpoint?.rangeMeters).toBeGreaterThan(0);
    type(["1", "2", "CLR"]);
    expect(useDataEntry.getState().line).toBe("1");
  });

  it("refuses what is not a place, and knows a few dates", () => {
    expect(answerTo("400-10").steerpoint).toBeUndefined();
    expect(answerTo("090-900").steerpoint).toBeUndefined();
    expect(answerTo("360-10").steerpoint?.bearingDegrees).toBe(0);
    expect(answerTo("7").words).toContain("045-60");
    expect(answerTo("1964").words).toContain("SR-71");
    for (const line of ["1903", "1964", "1969", "404", "400-1", "1-999", "7"]) {
      expect(answerTo(line).words.length, line).toBeLessThanOrEqual(62);
    }
  });

  it("is dead without power", () => {
    act("external-off");
    type(["1"]);
    expect(useDataEntry.getState().line).toBe("");
  });
});

describe("the cockpit's air", () => {
  const demand: EnvironmentDemand = {
    isCooling: true,
    isCanopyOpen: false,
    isPressurized: true,
    isDefogging: false,
    isSuitVented: true,
    isOxygenSupplied: true,
    isOxygenEmergency: false,
    temperatureShare: 1,
    flowShare: 0.5,
    mixtureShare: 0.4,
    altitudeMeters: 0,
  };

  it("settles slowly on what is asked, then stays as it is", () => {
    const off = settledEnvironment({ ...demand, isCooling: false });
    const goal = settledEnvironment(demand);
    let now = stepEnvironment(off, goal, 1);

    expect(now.cabinCelsius).toBeGreaterThan(off.cabinCelsius);
    expect(now.cabinCelsius).toBeLessThan(off.cabinCelsius + 2);
    for (let i = 0; i < 120; i += 1) now = stepEnvironment(now, goal, 1);
    expect(now).toEqual(goal);
    expect(stepEnvironment(now, goal, 1)).toBe(now);
  });

  it("follows the canopy, the emergency oxygen and the dump", () => {
    const goal = settledEnvironment(demand);

    expect(
      settledEnvironment({ ...demand, isCanopyOpen: true }).cabinKilopascals,
    ).toBeLessThan(goal.cabinKilopascals);
    expect(
      settledEnvironment({ ...demand, isOxygenEmergency: true }).oxygenPercent,
    ).toBe(100);
    expect(
      settledEnvironment({ ...demand, isOxygenSupplied: false })
        .oxygenLitersPerMinute,
    ).toBe(0);
  });

  it("asks for no more time once it has settled", () => {
    press("oxygen");
    vi.runAllTimers();
    expect(useEnvironment.getState().oxygenLitersPerMinute).toBeGreaterThan(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
