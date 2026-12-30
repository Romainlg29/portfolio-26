import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Combat } from "@/dogfight/combat/Combat";
import { STEP_SECONDS } from "@/dogfight/flight/OwnJet";
import { Rules } from "@/dogfight/flight/Rules";
import { type Demand, PilotInput } from "@/dogfight/input/PilotInput";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import { CombatSeat } from "@/dogfight/seat/CombatSeat";
import { press, turnTo } from "@/jet/cockpit/actions";
import { type ControlId, controlNamed, controls } from "@/jet/cockpit/controls";
import { describeControl, poseOf } from "@/jet/cockpit/controlPose";
import {
  flyEnvironment,
  useEnvironment,
} from "@/jet/cockpit/environment/useEnvironment";
import { followJet } from "@/jet/cockpit/flyingActions";
import { switchesThrown } from "@/jet/cockpit/jetSwitches";
import { switchCautions } from "@/jet/cockpit/switchCautions";
import { openScreens, takeOff } from "@/jet/cockpit/takeOff";
import {
  isMissing,
  readSystemRows,
  stillEngines,
  wordOf,
} from "@/jet/cockpit/systemStates";
import { isOn, useCockpit } from "@/jet/cockpit/useCockpit";
import { flyEngines, useEngines } from "@/jet/engines";
import { flyPower, usePower } from "@/jet/power";

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const createRules = (): Rules => new Rules(new WebAssembly.Instance(module));
const LOADOUT = {
  assignment: { "left-wing-1": "aam_short_range", "bay-2": "aam_long_range" },
  arePylonsFitted: true,
};

/** What the hands ask for, for a test to change. */
const hands = { pitch: 0, roll: 0 };

const createFight = (): Combat => {
  const input = new PilotInput([
    {
      read: (demand: Demand) => void Object.assign(demand, hands),
      release: () => {},
      dispose: () => {},
    },
  ]);
  const line = new TrainingLine(createRules(), {
    onMessage: (message) => {
      if (message.type === "matched") combat.begin(message, LOADOUT);
      if (message.type === "view") combat.take(message);
    },
  } as ConstructorParameters<typeof TrainingLine>[1]);
  const combat = new Combat(createRules(), line, input);

  line.send({
    type: "playground",
    drill: "free",
    loadout: LOADOUT,
  });
  combat.beReady();

  return combat;
};

let combat: Combat;
let leave = (): void => undefined;

/** Flies on, with all that a frame of the page does for the cockpit. */
const fly = (seconds: number): void => {
  for (let passed = 0; passed < seconds; passed += STEP_SECONDS) {
    combat.advance(STEP_SECONDS);
    flyEngines(combat.own.systems.engines, STEP_SECONDS);
    flyPower(STEP_SECONDS);
    followJet();
  }
  flyEnvironment(seconds);
  // What springs back does so meanwhile
  vi.advanceTimersByTime(seconds * 1000);
};

const message = (): string => useCockpit.getState().message;
const speed = (): number => combat.own.velocity.length();
const words = (): readonly string[] =>
  new CombatSeat(combat).readCautions().map(({ word }) => word);

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(hands, { pitch: 0, roll: 0 });
  // One start and one wind for all, which are drawn by chance otherwise
  const draw = vi.spyOn(Math, "random").mockReturnValue(0.5);

  combat = createFight();
  draw.mockRestore();
  leave = takeOff(new CombatSeat(combat), "dogfight");
  // Past the wait before a fight
  while (combat.view?.phase !== "live") fly(0.5);
});

afterEach(() => {
  leave();
  vi.useRealTimers();
});

describe("the switches of a jet that flies", () => {
  it("begins with none thrown, and no light on", () => {
    expect(switchesThrown()).toBe(0);
    expect(combat.input.controls.switches).toBe(0);
    expect(words()).toEqual([]);
  });

  it("shuts an engine by its switch, and lights it again", () => {
    press("first-engine");
    fly(4);
    expect(combat.own.systems.engines).toEqual([0, 1]);
    expect(combat.view?.you.systems.engines[0]).toBe(0);
    expect(combat.shown.own.engines).toEqual([0, 1]);
    expect(isOn("first-engine")).toBe(false);
    expect(useEngines.getState().phases.left).toBe("off");
    expect(words()).toEqual(["L ENG"]);

    press("first-engine");
    expect(message()).toContain("relighting");
    fly(10);
    expect(combat.own.systems.engines).toEqual([1, 1]);
    expect(useEngines.getState().phases.left).toBe("running");
    expect(words()).toEqual([]);
  });

  it("glides with both engines off, and does not light them without a spark", () => {
    const before = speed();

    press("ignition");
    press("engine-master");
    fly(12);
    expect(combat.own.systems.engines).toEqual([0, 0]);
    expect(speed()).toBeLessThan(before - 8);
    expect(words()).toEqual(
      expect.arrayContaining(["HYD", "ON BATTERY", "L ENG", "R ENG"]),
    );

    press("engine-master");
    press("first-engine");
    fly(1);
    expect(message()).toContain("ignition is off");
    expect(isOn("first-engine")).toBe(false);

    press("engine-start");
    fly(14);
    expect(combat.own.systems.engines).toEqual([1, 1]);
    expect(isOn("ignition")).toBe(true);
  });
});

describe("the current of a jet that flies", () => {
  it("goes dark without generators and battery, and its trigger is dead", () => {
    press("first-generator");
    press("second-generator");
    fly(0.5);
    expect(usePower.getState()).toMatchObject({
      isPowered: true,
      isMainPowered: false,
    });
    expect(combat.view?.sensors.radar.mode).toBe("off");

    press("battery");
    fly(0.5);
    expect(usePower.getState().isPowered).toBe(false);
    expect(combat.input.isSafe).toBe(true);

    press("battery");
    press("first-generator");
    fly(2);
    expect(combat.input.isSafe).toBe(false);
    expect(combat.view?.sensors.radar.mode).not.toBe("off");
  });
});

describe("what a flying jet lowers and lets go of", () => {
  it("lowers the gear by its lever, which brakes and shows", () => {
    const lever = controlNamed("gear");
    const limits = { min: -30, max: 30 };

    expect(poseOf(lever, limits)).toBe(30);
    press("gear");
    fly(5);

    const braked = speed();

    expect(combat.own.systems.gear).toBe(1);
    expect([poseOf(lever, limits), describeControl(lever)]).toEqual([
      -30,
      "Down",
    ]);
    press("gear");
    fly(5);
    expect(combat.own.systems.gear).toBe(0);
    expect(speed()).toBeGreaterThan(braked);
  });

  it("jams a gear that stays out at a fighting speed, and says why", () => {
    press("gear");
    expect(message()).toContain("too much speed");
    fly(3);
    expect(combat.view!.you.overspeeds).toEqual(["gear"]);
    combat.input.controls.throttle = 1.1;
    fly(30);
    expect(combat.own.systems.gearWholeness).toBe(0);
    expect(switchCautions().map(({ word }) => word)).toContain("GEAR JAM");
    press("gear");
    fly(5);
    expect(message()).toContain("jammed");
    expect(combat.own.systems.gear).toBeGreaterThan(0);
  });

  it("dumps fuel until its guard falls", () => {
    press("fuel-dump");
    expect(isOn("fuel-guard")).toBe(true);

    const before = combat.own.fuelKilograms;

    fly(4);
    expect(combat.own.fuelKilograms).toBeLessThan(before - 90);
    press("fuel-guard");
    expect(isOn("fuel-dump")).toBe(false);
    expect(switchesThrown()).toBe(0);
  });

  it("lets go of what hangs under the wings, and of nothing in the bay", () => {
    press("jettison");
    fly(0.5);
    expect(Object.keys(combat.view!.you.stores)).toEqual(["bay-2"]);
  });

  it("leaves the engine master on as its guard falls", () => {
    press("engine-guard");
    press("engine-guard");
    expect(isOn("engine-master")).toBe(true);
  });
});

describe("the hands on a flying jet", () => {
  it("holds heading and height until the stick is moved", () => {
    hands.roll = 0.5;
    fly(0.6);
    hands.roll = 0;
    press("autopilot");

    const { y: height } = combat.own.position;
    const course = combat.own.velocity.clone().normalize();

    fly(30);
    expect(isOn("autopilot")).toBe(true);
    expect(Math.abs(combat.own.position.y - height)).toBeLessThan(40);
    expect(
      combat.own.velocity.clone().normalize().setY(0).angleTo(course.setY(0)),
    ).toBeLessThan(0.05);
    const up = new Vector3(0, 1, 0).applyQuaternion(combat.own.attitude);

    expect(up.y).toBeGreaterThan(0.99);

    hands.pitch = 0.6;
    fly(0.2);
    expect(isOn("autopilot")).toBe(false);
    expect(message()).toContain("you have the stick");
  });

  it("rolls by its trim, until the hat puts it back", () => {
    turnTo(controlNamed("trim-roll"), 1);
    fly(0.2);
    expect(combat.input.controls.roll).toBeCloseTo(0.2);
    press("trim");
    fly(0.2);
    expect(combat.input.controls.roll).toBe(0);
  });

  it("steps on a pedal for a moment", () => {
    press("right-pedal");
    fly(0.1);
    expect(combat.input.controls.yaw).toBe(1);
    fly(1);
    expect(combat.input.controls.yaw).toBe(0);
  });
});

describe("the air of who flies", () => {
  it("takes the oxygen off by any of what gives it", () => {
    for (const id of ["oxygen", "oxygen-supply"] as const) {
      press(id);
      expect(words()).toContain("OXYGEN");
      press(id);
      expect(words()).toEqual([]);
    }
    turnTo(controlNamed("oxygen-mixture"), 0);
    expect(words()).toContain("OXYGEN");
    press("oxygen-emergency");
    expect(words()).toEqual([]);
  });

  it("tires the pilot in a hot suit", () => {
    press("suit-vent");
    fly(60);
    expect(useEnvironment.getState().suitCelsius).toBeGreaterThan(30);
    expect(words()).toContain("SUIT HOT");
    turnTo(controlNamed("cabin-temperature"), 0);
    fly(60);
    expect(words()).toEqual([]);
  });
});

describe("any control in flight", () => {
  it("says why it refuses, and puts back what it cannot do", () => {
    for (const id of ["external-power", "canopy"] as const) {
      press(id);
      expect(message()).not.toBe("");
      fly(1);
      expect(isOn(id)).toBe(false);
    }
  });

  it("begins the next fight with all of it back", () => {
    for (const id of ["second-engine", "gear", "jammer", "battery"] as const) {
      press(id);
    }
    fly(1);
    openScreens("dogfight");
    expect(switchesThrown()).toBe(0);
    expect(combat.input.controls.switches).toBe(0);
  });

  it("has something to do or to say for every control", () => {
    /** What a drag moves, or the fight itself answers. */
    const dragged = new Set<ControlId>([
      "stick",
      "throttle",
      "eject",
      "trigger",
      "release",
    ]);
    const isKept = ({ id }: { id: ControlId }): boolean => !dragged.has(id);

    for (const { id } of controls.filter((control) => isKept(control))) {
      useCockpit.setState({ message: "" });

      const before = useCockpit.getState();
      const { switchedOn, knobs, page, smallPage } = before;

      press(id);
      vi.advanceTimersByTime(300);

      const after = useCockpit.getState();
      const isSame =
        after.message === "" &&
        after.switchedOn === switchedOn &&
        after.knobs === knobs &&
        after.page === page &&
        after.smallPage === smallPage;

      expect(isSame, id).toBe(false);
      expect(after.message, id).not.toContain("not in flight");
      expect(after.message, id).not.toContain("exercise");
    }
  });
});

/** What the systems screen has stand out, as `name word`. */
const missing = (): readonly string[] =>
  readSystemRows(new CombatSeat(combat))
    .filter((row) => isMissing(row))
    .map((row) => `${row.name} ${wordOf(row)}`);

describe("an engine that loses its fuel in the air", () => {
  it("goes on through a gust, and is out only once it has slowed down", () => {
    flyEngines([0.9, 1], STEP_SECONDS);
    flyPower(STEP_SECONDS);
    expect(useEngines.getState().phases.left).toBe("running");
    expect(missing()).toEqual([]);

    flyEngines([0.5, 1], STEP_SECONDS);
    flyPower(STEP_SECONDS);
    expect(useEngines.getState().phases.left).toBe("starting");
    expect(missing()).toEqual(["ENG 1 START", "GEN 1 OUT"]);
  });
});

describe("the systems screen of a jet that flies", () => {
  it("has nothing stand out as a fight begins", () => {
    expect(missing()).toEqual([]);
  });

  it.each([
    ["battery", "BATTERY OFF"],
    ["fuel-boost", "FUEL PUMP OFF"],
    ["ignition", "IGNITION OFF"],
    ["engine-control", "ENG CTRL SEC"],
    ["anti-ice", "ANTI-ICE OFF"],
    ["radar", "RADAR OFF"],
    ["air-conditioning", "CABIN AIR OFF"],
    ["pressurization", "CABIN AIR OFF"],
    ["oxygen", "OXYGEN OFF"],
    ["suit-vent", "SUIT FAN OFF"],
    ["defog", "DEFOG OFF"],
    ["second-generator", "GEN 2 OFF"],
  ] as const)("says that %s is off, and no more once it is on", (id, words) => {
    press(id);
    fly(0.5);
    expect(missing()).toEqual([words]);
    press(id);
    fly(2);
    expect(missing()).toEqual([]);
  });

  it("tells an engine that is off from its generator, which has none", () => {
    press("first-engine");
    fly(4);
    expect(missing()).toEqual(["ENG 1 OFF", "GEN 1 OUT"]);
    expect(stillEngines(new CombatSeat(combat))).toEqual(["leftEngine"]);

    press("first-engine");
    fly(4);
    expect(missing()).toContain("ENG 1 START");
    fly(8);
    expect(missing()).toEqual([]);
  });

  it("has what needs more than the battery out without generators", () => {
    press("jammer");
    press("first-generator");
    press("second-generator");
    fly(0.5);
    expect(missing()).toEqual([
      "GEN 1 OFF",
      "GEN 2 OFF",
      "FUEL PUMP OUT",
      "RADAR OUT",
      "JAMMER OUT",
      "CABIN AIR OUT",
    ]);
  });
});
