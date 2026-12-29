import { playCue } from "@/sound/cues";
import { selectTrack } from "../sensors";
import { usePower } from "../power";
import { type Control, type ControlId, KEYPAD_KEYS } from "./controlRow";
import { guardOver } from "./controls";
import { pressHandle } from "./ejectPull";
import { environmentActions } from "./environment/environmentSwitches";
import { flightKnobs } from "./flightSwitches";
import { followFire, latchedInFlight, pushedInFlight } from "./flyingSwitches";
import { lightActions, lightKnobs } from "./lightSwitches";
import { flyingSeat, type FlyingSeat, type HelmetSetting } from "./seat";
import { isOn, pressTo, say, springOff, switchTo } from "./useCockpit";

const PRESS_MILLISECONDS = 150;

/** What does the same in the air as on the ground. */
const SAME: ReadonlySet<ControlId> = new Set<ControlId>([
  "menu",
  "navigation",
  "weapons",
  "systems",
  "cursor",
  "master-arm",
  "arm-guard",
  "engine-guard",
  "fuel-guard",
  "jettison-guard",
  "engine-master",
  "ignition",
  "engine-control",
  "fuel-boost",
  "first-generator",
  "second-generator",
  "battery",
  "auxiliary-power",
  "trim",
  "brightness",
  "panel-volume",
  "first-volume",
  "second-volume",
  "formation-light",
  "console-light",
  "flood-light",
  "cabin-temperature",
  "oxygen-flow",
  "oxygen-mixture",
  ...KEYPAD_KEYS.map((key) => `keypad-${key}` as const),
  ...[
    ...lightActions,
    ...lightKnobs,
    ...flightKnobs,
    ...environmentActions,
  ].map(([id]) => id),
]);

const whileArmed =
  (what: string, act: (seat: FlyingSeat) => void) =>
  (seat: FlyingSeat): void => {
    if (isOn("master-arm")) act(seat);
    else say(`${what}: master arm is safe`);
  };

/** Silent, the jet is not heard: and sees with its other sensors only. */
const switchRadar = (seat: FlyingSeat): void => {
  if (!usePower.getState().isMainPowered) {
    say("Radar: no current but the battery's");

    return;
  }

  const mode = seat.readRadar();

  if (mode === "broken") {
    say("Radar: no picture");

    return;
  }

  seat.act("switchRadar");
  say(mode === "off" ? "Radar on: others can hear it" : "Radar silent");
};

/** Has its switch stand as the radar is, whatever turned it on or off. */
export const followRadar = (): void => {
  const mode = flyingSeat()?.readRadar();
  const isSweeping = mode === "search" || mode === "track";

  if (mode && isOn("radar") !== isSweeping) switchTo("radar", isSweeping);
};

let lastTarget: string | null = null;

/**
 * Has the screens show the numbers of the target, each time it is another one.
 * Until then they stay with what was picked, as a missile.
 */
export const followTarget = (): void => {
  const target = flyingSeat()?.readTargetId() ?? null;

  if (target !== null && target !== lastTarget) selectTrack(target);
  lastTarget = target;
};

/** Off, the stick may pull past the angle where the wings let go. */
const switchLimiter = (seat: FlyingSeat): void => {
  seat.act("toggleLimiter");
  say(
    seat.readIsLimiterOff()
      ? "AoA limiter off: it can stall"
      : "AoA limiter on",
  );
};

/** Has its switch stand as the limiter is, whatever turned it off or on. */
export const followLimiter = (): void => {
  const isOff = flyingSeat()?.readIsLimiterOff();

  if (isOff !== undefined && isOn("flight-controls") !== isOff) {
    switchTo("flight-controls", isOff);
  }
};

/** Has its switch stand as the air brake is, whichever way it was asked for. */
export const followAirBrake = (): void => {
  const isOut = flyingSeat()?.readIsBrakeOut();

  if (isOut !== undefined && isOn("air-brake-switch") !== isOut) {
    switchTo("air-brake-switch", isOut);
  }
};

const toggleAirBrake = (seat: FlyingSeat): void => {
  say(`Air brake ${seat.toggleBrake() ? "out" : "in"}`);
  followAirBrake();
};

/** Has its switch fall back once the pilot has taken the stick. */
const followAutopilot = (): void => {
  const seat = flyingSeat();

  if (!seat || !isOn("autopilot")) return;
  if (!usePower.getState().isMainPowered) seat.holdCourse(false);
  if (seat.readIsCourseHeld()) return;

  switchTo("autopilot", false);
  playCue("tone");
  say("Autopilot off: you have the stick");
};

/** Has all the switches that the jet itself can move stand as it is. */
export const followJet = (): void => {
  followRadar();
  followLimiter();
  followAirBrake();
  followAutopilot();
  followFire();
  followTarget();
};

/** What each of the helmet's views is called when it is set. */
export const HELMET_VIEWS: Readonly<Record<HelmetSetting, string>> = {
  seeThrough: "DAS view",
  nightView: "Night vision",
  thermalView: "Thermal view",
  helmetMarks: "Helmet symbology",
};

/** Turns one of the helmet's views on or off, and says which it now is. */
export const toggleHelmetView = (setting: HelmetSetting): void => {
  const seat = flyingSeat();

  if (!seat) return;

  const wasOn = seat.readHelmet()[setting];

  seat.act(setting);

  const isNowOn = seat.readHelmet()[setting];

  say(
    isNowOn === wasOn
      ? `${HELMET_VIEWS[setting]}: no picture`
      : `${HELMET_VIEWS[setting]} ${isNowOn ? "on" : "off"}`,
  );
};

const FLYING: ReadonlyMap<ControlId, (seat: FlyingSeat) => void> = new Map([
  ["trigger", whileArmed("Trigger", (seat) => seat.act("fire"))],
  ["release", whileArmed("Release", (seat) => seat.act("launch"))],
  [
    "flares",
    (seat) => {
      seat.act("releaseFlares");
      say("Flares out");
    },
  ],
  [
    "chaff",
    (seat) => {
      const isLeft = seat.readArms().chaff > 0;

      if (isLeft) seat.act("releaseChaff");
      say(isLeft ? "Chaff out" : "Chaff: none left");
    },
  ],
  ["radar", switchRadar],
  ["flight-controls", switchLimiter],
  ["air-brake", toggleAirBrake],
  ["air-brake-switch", toggleAirBrake],
  ...pushedInFlight,
  ["eject", pressHandle],
]);

/** What a jet that flies cannot do, and why. */
const HELD: ReadonlyMap<ControlId, string> = new Map([
  ["canopy", "Canopy: the air holds it shut. Pull the handle to eject"],
  ["external-power", "External power: its cable stayed in the hangar"],
  ["stick", "Stick: take it, and fly"],
  ["throttle", "Throttle: drag it"],
]);

/** Those that stand as the jet is: see `followJet`. */
const FOLLOWING: ReadonlySet<ControlId> = new Set([
  "radar",
  "flight-controls",
  "air-brake-switch",
]);

/** Leaves the switch where it is thrown: what it stands for follows it. */
const latch = (id: ControlId, act: (seat: FlyingSeat) => void): void => {
  const guard = guardOver(id);

  if (guard !== null && !isOn(guard)) switchTo(guard, true);
  switchTo(id, !isOn(id));
  act(flyingSeat()!);
};

/**
 * Has a press on a control do what it does in the air.
 * @returns Whether that is all there is to it
 */
export const pressInFlight = ({ id, kind, label }: Control): boolean => {
  const seat = flyingSeat();

  if (!seat || SAME.has(id)) return false;

  const latched = latchedInFlight.get(id);

  if (latched) {
    latch(id, latched);

    return true;
  }

  const act = FLYING.get(id);

  // It moves all the same: a control that stands still looks painted on
  if (kind === "toggle" && !FOLLOWING.has(id)) {
    switchTo(id, true);
    springOff(id);
  } else if (!FOLLOWING.has(id)) {
    pressTo(id, true);
    setTimeout(() => pressTo(id, false), PRESS_MILLISECONDS);
  }
  if (act) act(seat);
  else say(HELD.get(id) ?? `${label}: not in flight`);

  return true;
};
