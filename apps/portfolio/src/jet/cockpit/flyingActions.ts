import { selectTrack } from "../sensors";
import type { Control, ControlId } from "./controlRow";
import { pressHandle } from "./ejectPull";
import { environmentActions } from "./environment/environmentSwitches";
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
  "brightness",
  ...[...lightActions, ...lightKnobs, ...environmentActions].map(([id]) => id),
]);

const whileArmed =
  (what: string, act: (seat: FlyingSeat) => void) =>
  (seat: FlyingSeat): void => {
    if (isOn("master-arm")) act(seat);
    else say(`${what}: master arm is safe`);
  };

/** Silent, the jet is not heard: and sees with its other sensors only. */
const switchRadar = (seat: FlyingSeat): void => {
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

/** Shuts the engine that burns, for its fire to go out. */
export const putOutFire = (seat: FlyingSeat): void => {
  seat.act("putOutFire");
  say("Engine shut down, fire out");
};

/** The switch of an engine only does something once it burns. */
const shutEngine =
  (engine: "leftEngine" | "rightEngine", name: string) =>
  (seat: FlyingSeat): void => {
    if (seat.readCondition()[engine] === "burning") putOutFire(seat);
    else say(`${name}: the jet minds it in flight`);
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
  [
    "air-brake",
    (seat) => say(`Air brake ${seat.toggleBrake() ? "out" : "in"}`),
  ],
  ["first-engine", shutEngine("leftEngine", "Engine 1")],
  ["second-engine", shutEngine("rightEngine", "Engine 2")],
  ["eject", pressHandle],
]);

/** Why the rest stays as it is. */
const HELD: ReadonlyMap<ControlId, string> = new Map([
  ["gear", "Gear: up and locked in a fight"],
  ["canopy", "Canopy: locked in flight"],
  ["jammer", "Jammer: not fitted for this flight"],
  ["laser", "Laser: not fitted for this flight"],
]);

/**
 * Has a press on a control do what it does in the air.
 * @returns Whether that is all there is to it
 */
export const pressInFlight = ({ id, kind, label }: Control): boolean => {
  const seat = flyingSeat();

  if (!seat || SAME.has(id)) return false;

  const act = FLYING.get(id);

  // It moves all the same: a control that stands still looks painted on
  if (id === "radar" || id === "flight-controls") {
    // They stand as the jet is: see `followRadar` and `followLimiter`
  } else if (kind === "toggle") {
    switchTo(id, true);
    springOff(id);
  } else {
    pressTo(id, true);
    setTimeout(() => pressTo(id, false), PRESS_MILLISECONDS);
  }
  if (act) act(seat);
  else say(HELD.get(id) ?? `${label}: the jet minds it in flight`);

  return true;
};
