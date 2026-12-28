import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Painter } from "@/consoles";
import { press } from "@/jet/cockpit/actions";
import { isTesting, readTest, runTest } from "@/jet/cockpit/builtInTest";
import { describeControl } from "@/jet/cockpit/controlPose";
import { type ControlId, controlNamed } from "@/jet/cockpit/controls";
import { answerMissile, throwOut } from "@/jet/cockpit/defenceSwitches";
import { isWorking } from "@/jet/cockpit/heldSwitches";
import { pageOf, wideScreenTiles } from "@/jet/cockpit/paintWideScreen";
import { isRadarOn, readTracks } from "@/jet/cockpit/readTracks";
import { isOn, PAGES, showPage, useCockpit } from "@/jet/cockpit/useCockpit";
import {
  ABOARD,
  INTERLOCKS,
  missileWarning,
  recording,
  useMeasures,
  useSensors,
  useWeightOnWheels,
} from "@/jet/sensors";
import { useThermal } from "@/jet/sensors/thermal/useThermal";
import { Object3D } from "three";
import { ThermalView } from "@/jet/sensors/thermal/ThermalView";

// Before the modules, which may set one as they load
vi.hoisted(() => void vi.useFakeTimers());

const cockpit = useCockpit.getState();
const sensors = useSensors.getState();
const HELD: readonly ControlId[] = [
  "radar",
  "jammer",
  "chaff",
  "flares",
  "laser",
];

beforeEach(() => {
  useWeightOnWheels.setState({ isOnWheels: true });
  useCockpit.setState(cockpit, true);
  useSensors.setState(sensors, true);
  useMeasures.setState({ ...ABOARD });
  // Well into the exercise, with its missile on the way
  recording.seconds = 120;
});

afterEach(() => void vi.runAllTimers());
afterAll(() => void vi.useRealTimers());

const lift = (): void => useWeightOnWheels.setState({ isOnWheels: false });
const message = (): string => useCockpit.getState().message;

type Press = (at?: { x: number; y: number }) => void;

/** What can be pressed on the page that was painted last, but its tiles. */
const places = new Map<string, Press>();

/** All the words a page writes, tiles included, without a canvas. */
const wordsOn = (page: (typeof PAGES)[number]): string => {
  places.clear();
  const words: string[] = [];
  const context = {
    createLinearGradient: () => ({ addColorStop: () => {} }),
    setLineDash: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    stroke: () => {},
    fill: () => {},
    fillRect: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
  };
  const nothing = () => {};
  const painter = {
    context,
    width: 720,
    height: 222,
    text: (word: string) => words.push(word),
    scrolled: (_box: unknown, _scroll: number, draw: () => void) => draw(),
    measure: () => 10,
    isActive: () => false,
    press: (id: string, _box: unknown, activate: Press) =>
      places.set(id, activate),
    pan: nothing,
    ring: nothing,
    stroke: nothing,
    outline: nothing,
    fillBox: nothing,
  } as unknown as Painter;

  showPage(page);
  pageOf(page, null).paint(painter);
  for (const { text, value, spoken } of wideScreenTiles(null)) {
    words.push(text, value ?? "", spoken);
  }

  return words.join("\n");
};

describe("the weight on the wheels", () => {
  it.each(HELD)("keeps %s from working, and says why", (id) => {
    press(id);
    expect(isWorking(id)).toBe(false);
    expect(message()).toContain("weight on wheels");
    expect(message().length).toBeLessThanOrEqual(62);
    vi.runAllTimers();
    expect(isOn(id)).toBe(false);
    expect(describeControl(controlNamed(id))).toContain("weight on wheels");
  });

  it("lets each work once the jet is in the air, and not again after", () => {
    lift();
    for (const id of HELD) press(id);
    vi.runAllTimers();
    expect(HELD.every((id) => isWorking(id))).toBe(true);
    expect(isRadarOn()).toBe(true);
    useWeightOnWheels.setState({ isOnWheels: true });
    expect(HELD.some((id) => isWorking(id))).toBe(false);
    lift();
    expect(HELD.some((id) => isWorking(id))).toBe(false);
  });

  it("throws nothing out, by hand or by itself", () => {
    useCockpit.setState({ switchedOn: new Set(["chaff", "flares"]) });
    throwOut("chaff");
    answerMissile();
    expect(useMeasures.getState()).toEqual(ABOARD);
  });

  it("has nobody round a parked jet, and no warning of them", () => {
    expect(readTracks()).toEqual([]);
    expect(missileWarning(readTracks())).toBeNull();
    lift();
    expect(missileWarning(readTracks())).not.toBeNull();
  });
});

describe("the pages in the hangar", () => {
  it.each(PAGES)("show nothing of the exercise on %s", (page) => {
    const words = wordsOn(page);

    expect(words).not.toMatch(/\bSIM\b|TRK|Track \d|MISSILE APPROACH|XMIT/);
  });

  it("have the interlocks as they are, a press on each saying why", () => {
    const words = wordsOn("defence");

    for (const [name, { code, state, inhibits }] of Object.entries(
      INTERLOCKS,
    )) {
      expect(words).toContain(code);
      expect(words).toContain(state);
      expect(words).toContain(inhibits);
      wideScreenTiles(null)
        .find(({ id }) => id === `interlock-${name}`)!
        .activate();
      expect(message()).toContain("weight on wheels");
    }
  });

  it("say it on the radar's, the tactical, the stores' and the checklist's", () => {
    expect(wordsOn("radar")).toContain("RADIATE INHIBITED");
    expect(wordsOn("tactical")).toContain("STBY");
    expect(wordsOn("stores")).toContain("RELEASE INHIBITED");
    expect(wordsOn("checklist")).toContain("RADAR STBY");
    expect(wordsOn("infrared")).toContain("LASER SAFE");
  });
});

describe("the plan in the hangar", () => {
  it("puts the steerpoint where it is pressed, and clears it", () => {
    wordsOn("tactical");
    // Half the scale to the right of the jet
    places.get("plan")!({ x: 203 + 29, y: 120 });
    expect(useSensors.getState().steerpoint).toEqual({
      bearingDegrees: 90,
      rangeMeters: 40_000,
    });
    expect(wordsOn("tactical")).toContain("090° 40 km".toUpperCase());
    wideScreenTiles(null)
      .find(({ id }) => id === "steerpoint-clear")!
      .activate();
    expect(useSensors.getState().steerpoint).toBeNull();
  });
});

describe("the infrared in the hangar", () => {
  it("stays on, and turns to what is warm", () => {
    useThermal.setState({ view: new ThermalView([new Object3D()], 2) });
    expect(wordsOn("infrared")).toContain("IRST LIVE");
    wideScreenTiles(null)
      .find(({ id }) => id === "sight-lamp")!
      .activate();

    const { bearingDegrees, elevationDegrees } = useSensors.getState().gaze;

    expect(bearingDegrees).toBeCloseTo(-27.7, 0);
    expect(elevationDegrees).toBeCloseTo(8.9, 0);
    useThermal.setState({ view: null });
  });
});

describe("a built-in test", () => {
  it("goes through its parts, and never drives a transmitter", () => {
    runTest("radar");
    expect(isTesting("radar")).toBe(true);
    expect(readTest("radar")[0]![1]).toBe("Testing");
    vi.runAllTimers();
    expect(isTesting("radar")).toBe(false);
    expect(Object.fromEntries(readTest("radar"))).toMatchObject({
      Receiver: "Pass",
      Transmitter: "Not driven",
    });
    expect(message()).toContain("nothing radiated");
  });
});
