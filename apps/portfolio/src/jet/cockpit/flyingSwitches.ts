import {
  type EngineSide,
  isTurning,
  type EnginePhases,
  useEngines,
} from "../engines";
import {
  act,
  engineNumber,
  isAuxiliaryRunning,
  type PowerState,
  usePower,
} from "../power";
import type { ControlId } from "./controlRow";
import { flyingSeat, type FlyingSeat } from "./seat";
import { isOn, say, springOff } from "./useCockpit";

/** As `crates/combat/src/systems.rs` has it: what lights an engine in the air. */
const WINDMILL_METERS_PER_SECOND = 140;
const RELIGHT_METERS = 12_000;

const OTHER = { left: "right", right: "left" } as const;
const ENGINES = { left: "leftEngine", right: "rightEngine" } as const;
const NOT_ABOARD = { state: "isPowered", words: "no current" } as const;
const NO_GENERATOR = {
  state: "isMainPowered",
  words: "no current but the battery's",
} as const;

type Lack = typeof NOT_ABOARD | typeof NO_GENERATOR;

type Air = { metersPerSecond: number; altitudeMeters: number };

/** Why an engine that stands still does not light in the air, or null. */
export const whyNoRelight = (
  power: PowerState & { isPowered: boolean },
  phases: EnginePhases,
  side: EngineSide,
  { metersPerSecond, altitudeMeters }: Air,
): string | null => {
  if (!power.engineMaster) return "engine master is off";
  if (!power.isPowered) return "no current for a spark";
  if (!power.ignition) return "ignition is off, set normal";
  if (altitudeMeters > RELIGHT_METERS) return "air too thin, go below 12 km";

  const hasAir =
    metersPerSecond > WINDMILL_METERS_PER_SECOND ||
    isAuxiliaryRunning(power) ||
    phases[OTHER[side]] === "running";

  return hasAir ? null : "too slow to light it: dive, or start the APU";
};

/** Which of two that burn is shut, the jet's rules say a moment later. */
let isShutting = false;

/** Shuts the engine that burns, for its fire to go out. */
export const putOutFire = (seat: FlyingSeat): void => {
  seat.act("putOutFire");
  isShutting = true;
  say("Engine shut down, fire out");
};

/** Has the switch of the engine that was shut for its fire stand so too. */
export const followFire = (): void => {
  const condition = isShutting ? flyingSeat()?.readCondition() : undefined;

  if (!condition) return;

  for (const side of ["left", "right"] as const) {
    if (condition[ENGINES[side]] !== "lost") continue;

    isShutting = false;
    useEngines.getState().stopEngine(side);
  }
};

/** An engine's switch shuts its fuel, and lights it again. */
const throwEngine =
  (side: EngineSide, id: ControlId) =>
  (seat: FlyingSeat): void => {
    const engines = useEngines.getState();
    const condition = seat.readCondition()[ENGINES[side]];
    const name = `Engine ${engineNumber(side)}`;

    if (condition === "burning") {
      engines.stopEngine(side);
      springOff(id);
      putOutFire(seat);

      return;
    }
    if (!isOn(id)) {
      engines.stopEngine(side);
      say(`${name}: shut down`);

      return;
    }

    const refusal =
      condition === "lost"
        ? "destroyed, it will not start"
        : whyNoRelight(
            usePower.getState(),
            engines.phases,
            side,
            seat.readFlown(),
          );

    if (refusal === null) {
      engines.startEngine(side);
      say(`${name}: relighting`);
    } else {
      springOff(id);
      say(`${name}: ${refusal}`);
    }
  };

/** Puts back whatever a start needs, and lights what stands still. */
const relightBoth = (seat: FlyingSeat): void => {
  const engines = useEngines.getState();
  const isRunning = Object.values(engines.phases).every((phase) =>
    isTurning(phase),
  );

  if (isRunning) {
    say("Engine start: both engines run");

    return;
  }
  for (const action of [
    "battery-on",
    "master-on",
    "ignition-on",
    "control-primary",
    "boost-on",
    "auxiliary-on",
  ] as const) {
    act(action);
  }
  for (const side of ["left", "right"] as const) {
    if (seat.readCondition()[ENGINES[side]] !== "lost") {
      engines.startEngine(side);
    }
  }
  say("Automatic relight: APU and both engines");
};

const telling =
  (
    id: ControlId,
    name: string,
    words: readonly [on: string, off: string],
    { state, words: lack }: Lack = NOT_ABOARD,
  ) =>
  (): void => {
    if (isOn(id) && !usePower.getState()[state]) say(`${name}: ${lack}`);
    else say(`${name} ${words[isOn(id) ? 0 : 1]}`);
  };

const throwAutopilot = (seat: FlyingSeat): void => {
  if (isOn("autopilot") && !usePower.getState().isMainPowered) {
    springOff("autopilot");
    say(`Autopilot: ${NO_GENERATOR.words}`);

    return;
  }
  seat.holdCourse(isOn("autopilot"));
  say(
    isOn("autopilot")
      ? "Autopilot on: holds heading and height, the stick takes over"
      : "Autopilot off",
  );
};

/**
 * What its wind breaks no motor moves: `overspeed.rs` of the rules. And a jet that
 * stands on its legs does not fold them, whatever its lever says.
 */
const throwGear = (seat: FlyingSeat): void => {
  const { gearWholeness } = seat.readSystems();

  if (gearWholeness <= 0) say("Gear: jammed, it was let down too fast");
  else if (isOn("gear")) {
    say("Gear coming down: it brakes hard, and too much speed jams it");
  } else if (seat.readIsOnRunway()) say("Gear: it comes up once you fly");
  else say("Gear coming up");
};

/** What stays where it is thrown in the air, and what follows. */
export const latchedInFlight: ReadonlyMap<
  ControlId,
  (seat: FlyingSeat) => void
> = new Map([
  ["first-engine", throwEngine("left", "first-engine")],
  ["second-engine", throwEngine("right", "second-engine")],
  ["autopilot", throwAutopilot],
  ["gear", throwGear],
  [
    "fuel-dump",
    telling("fuel-dump", "Fuel dump", [
      "open: 25 kg a second, down to 700 kg",
      "shut",
    ]),
  ],
  [
    "jettison",
    telling("jettison", "Jettison:", [
      "all under the wings let go",
      "switch back off",
    ]),
  ],
  [
    "jammer",
    telling(
      "jammer",
      "Jammer",
      ["on: hides how far you are, and is heard", "off"],
      NO_GENERATOR,
    ),
  ],
  [
    "laser",
    telling(
      "laser",
      "Laser",
      ["armed: ranges what the infrared sees, and is noticed", "safe"],
      NO_GENERATOR,
    ),
  ],
]);

/** What a push does, and is over with. */
export const pushedInFlight: readonly (readonly [
  ControlId,
  (seat: FlyingSeat) => void,
])[] = [
  ["engine-start", relightBoth],
  [
    "left-pedal",
    (seat) => {
      seat.pushPedal(-1);
      say("Left pedal: nose to the left");
    },
  ],
  [
    "right-pedal",
    (seat) => {
      seat.pushPedal(1);
      say("Right pedal: nose to the right");
    },
  ],
];
