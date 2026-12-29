import { Quaternion, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Combat } from "../src/dogfight/combat/Combat";
import { CombatSeat } from "../src/dogfight/seat/CombatSeat";
import { press } from "../src/jet/cockpit/actions";
import { describeControl } from "../src/jet/cockpit/controlPose";
import { controlNamed } from "../src/jet/cockpit/controls";
import {
  followAirBrake,
  followLimiter,
} from "../src/jet/cockpit/flyingActions";
import { flightStateTiles } from "../src/jet/cockpit/pages/flightState";
import type { FlightCaution, FlyingSeat } from "../src/jet/cockpit/seat";
import { takeOff } from "../src/jet/cockpit/takeOff";
import { isOn } from "../src/jet/cockpit/useCockpit";
import { inFuelKilograms } from "../src/jet/fuel";

const own = {
  fuelKilograms: 2994,
  attitude: new Quaternion(),
  velocity: new Vector3(),
  position: new Vector3(),
};
const you = { secondsOutside: 0 };
const controls = { isLimiterOff: false };

const input = { controls, trim: {}, isBrakeOut: false };

const combat = {
  own,
  view: { you },
  input,
  act: () => {
    controls.isLimiterOff = !controls.isLimiterOff;
  },
} as unknown as Combat;

/** The fight's seat, with no word of what is broken aboard. */
class QuietSeat extends CombatSeat {
  cautions: readonly FlightCaution[] = [];

  override readonly readCautions = (): readonly FlightCaution[] =>
    this.cautions;
}

let seat = new QuietSeat(combat);
let leave = (): void => undefined;

const tiles = () => {
  const [fuel, limiter] = flightStateTiles(seat as FlyingSeat);

  return { fuel: fuel!, limiter: limiter! };
};

beforeEach(() => {
  own.fuelKilograms = 2994;
  you.secondsOutside = 0;
  controls.isLimiterOff = false;
  input.isBrakeOut = false;
  seat = new QuietSeat(combat);
  leave = takeOff(seat, "dogfight");
});

afterEach(() => leave());

describe("what stays in sight beside the tabs", () => {
  it("writes fuel as a gauge does", () => {
    expect(inFuelKilograms(2994)).toBe("2 990");
    expect(inFuelKilograms(640)).toBe("640");
    expect(inFuelKilograms(-3)).toBe("0");
  });

  it("has the fuel low only once the caution panel does", () => {
    expect(tiles().fuel).toMatchObject({ value: "2 990", look: "plain" });
    seat.cautions = [{ word: "FUEL LOW", level: "caution" }];
    expect(tiles().fuel.look).toBe("alarm");
  });

  it("counts down once the jet has left the fight", () => {
    you.secondsOutside = 3.5;
    expect(tiles().fuel).toMatchObject({
      text: "TURN BACK",
      value: "27 S",
      look: "alarm",
    });
    you.secondsOutside = 40;
    expect(tiles().fuel.value).toBe("0 S");
  });

  it("switches the limiter off by its switch, and says so", () => {
    expect(tiles().limiter).toMatchObject({ value: "ON", look: "plain" });
    press("flight-controls");
    followLimiter();
    expect(controls.isLimiterOff).toBe(true);
    expect(tiles().limiter).toMatchObject({ value: "OFF", look: "alarm" });
    expect(isOn("flight-controls")).toBe(true);
    expect(describeControl(controlNamed("flight-controls")!)).toBe(
      "Limiter off",
    );
  });

  it("has the switch follow a limiter that a key turned", () => {
    controls.isLimiterOff = true;
    followLimiter();
    expect(isOn("flight-controls")).toBe(true);
    controls.isLimiterOff = false;
    followLimiter();
    expect(isOn("flight-controls")).toBe(false);
  });

  it("puts the air brake out by its switch, which stays there", () => {
    press("air-brake-switch");
    expect(input.isBrakeOut).toBe(true);
    expect(isOn("air-brake-switch")).toBe(true);
    press("air-brake-switch");
    expect(input.isBrakeOut).toBe(false);
    expect(isOn("air-brake-switch")).toBe(false);
  });

  it("has the switch follow an air brake that a key or a button moved", () => {
    input.isBrakeOut = true;
    followAirBrake();
    expect(isOn("air-brake-switch")).toBe(true);
    press("air-brake");
    expect(isOn("air-brake-switch")).toBe(false);
  });
});
