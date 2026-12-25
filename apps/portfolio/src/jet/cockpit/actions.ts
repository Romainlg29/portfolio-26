import { MathUtils } from "three";
import { MAXIMUM_THROTTLE, useEngines } from "../engines";
import { summarize, useLoadout } from "../hardpoints";
import { flight, moveControl, useJetSettings } from "../settings";
import {
  type Control,
  type ControlId,
  controlNamed,
  guardOver,
} from "./controls";
import {
  isOn,
  pressTo,
  say,
  showPage,
  type SmallPageId,
  switchTo,
  type PageId,
  useCockpit,
} from "./useCockpit";

const PRESS_MILLISECONDS = 150;
const PEDAL_MILLISECONDS = 500;
/** How far one press turns a knob, of its travel. */
const KNOB_STEP = 0.25;

const show = (page: PageId, smallPage: SmallPageId) => (): void => {
  showPage(page);
  useCockpit.setState({ smallPage });
};

/** A button that stays on until it is pressed again. */
const latch = (id: ControlId, name: string) => (): void => {
  switchTo(id, !isOn(id));
  say(`${name} ${isOn(id) ? "on" : "off"}`);
};

/** The lights all together: on when none is, or else off. */
const toggleLights = (): void => {
  const { lights, toggleLight } = useJetSettings.getState();
  const wereOn = Object.values(lights).some(Boolean);

  for (const light of ["navigation", "anticollision", "landing"] as const) {
    if (lights[light] === wereOn) toggleLight(light);
  }
  say(`Outside lights ${wereOn ? "off" : "on"}`);
};

const toggleAirBrake = (): void => {
  const isOut = flight.values.airbrake > 0;

  moveControl("airbrake", isOut ? 0 : 1);
  say(`Air brake ${isOut ? "in" : "out"}`);
};

const pull = (what: string) => (): void => {
  const { assignment, arePylonsFitted } = useLoadout.getState();
  const { storeCount } = summarize(assignment, arePylonsFitted);

  if (!isOn("master-arm")) say(`${what}: master arm is safe`);
  else if (storeCount === 0) say(`${what}: nothing to release`);
  else say(`${what}: held, the jet is on its wheels`);
};

const startEngines = (): void => {
  const { phase, start } = useEngines.getState();

  if (phase === "starting" || phase === "running") {
    say(`Engine start: already ${phase}`);

    return;
  }

  start();
  say("Engines starting");
};

/** The master cuts the fuel. On, it lets the engines start, and starts none. */
const turnEngineMaster = (): void => {
  if (isOn("engine-master")) {
    say("Engine master on: press engine start");

    return;
  }

  useEngines.getState().stop();
  say("Engine master off: engines running down");
};

// The test bench runs them too, and the switch then stands as if thrown here
useEngines.subscribe(({ phase }) =>
  switchTo("engine-master", phase === "starting" || phase === "running"),
);

/** What a press does past moving the control. Those not named only click. */
const actions = new Map<ControlId, () => void>([
  ["menu", show("overview", "menu")],
  ["navigation", show("map", "horizon")],
  ["weapons", show("stores", "weapons")],
  ["systems", show("systems", "systems")],
  ["gear", () => say("Gear locked down: weight on wheels")],
  ["canopy", () => toggleCanopy()],
  ["air-brake", toggleAirBrake],
  ["all-lights", toggleLights],
  ["auxiliary-power", latch("auxiliary-power", "Auxiliary power")],
  ["oxygen", latch("oxygen", "Oxygen")],
  ["air-conditioning", latch("air-conditioning", "Air conditioning")],
  ["radar", latch("radar", "Radar")],
  ["engine-start", startEngines],
  ["trigger", pull("Trigger")],
  ["release", pull("Release")],
  ["trim", () => say("Trim neutral")],
  ["cursor", () => moveCursor()],
  [
    "master-arm",
    () => say(isOn("master-arm") ? "Master arm: armed" : "Master arm: safe"),
  ],
  ["engine-master", turnEngineMaster],
  ["fuel-dump", () => say("Fuel dump: not on the ground")],
  ["jettison", () => say("Jettison: not on the ground")],
]);

const PAGES: readonly PageId[] = [
  "overview",
  "systems",
  "map",
  "stores",
  "lights",
];

/** The throttle's hat goes through the wide screen's pages. */
const moveCursor = (): void => {
  const { page } = useCockpit.getState();

  showPage(PAGES[(PAGES.indexOf(page) + 1) % PAGES.length]!);
};

export const toggleCanopy = (): void => {
  const { isCanopyOpen } = useJetSettings.getState();

  useJetSettings.getState().toggleCanopy();
  say(isCanopyOpen ? "Canopy shutting" : "Canopy opening");
};

export const toggleBay = (): void => {
  const { isBayOpen } = useJetSettings.getState();

  useJetSettings.getState().toggleBay();
  say(isBayOpen ? "Weapon bay shutting" : "Weapon bay opening");
};

/** Moves a knob, the throttle or a pedal to a share of its travel. */
export const turnTo = ({ id, kind }: Control, value: number): void => {
  const most = kind === "throttle" ? MAXIMUM_THROTTLE : 1;
  const share = MathUtils.clamp(value, 0, most);

  if (kind === "knob") {
    useCockpit.setState(({ knobs }) => ({ knobs: { ...knobs, [id]: share } }));
  }
  if (kind === "throttle") {
    useJetSettings.getState().checkControls(false);
    flight.set({ throttle: share });
  }
};

/** Holds the stick, or the pedals through its yaw, each -1 to 1. */
export const hold = (pose: {
  roll?: number;
  pitch?: number;
  yaw?: number;
}): void => {
  useCockpit.setState({ isLetGo: false });
  useJetSettings.getState().checkControls(false);
  flight.set({
    roll: MathUtils.clamp(pose.roll ?? 0, -1, 1),
    pitch: MathUtils.clamp(pose.pitch ?? 0, -1, 1),
    yaw: MathUtils.clamp(pose.yaw ?? 0, -1, 1),
  });
};

export const letGo = (): void => useCockpit.setState({ isLetGo: true });

const pressDown = (id: ControlId): void => {
  pressTo(id, true);
  setTimeout(() => pressTo(id, false), PRESS_MILLISECONDS);
};

/** Lifts a guard, or shuts it, which puts its switch back off as it falls. */
const moveGuard = ({ id, guards }: Control): void => {
  const isUp = !isOn(id);

  switchTo(id, isUp);
  if (!isUp && guards && isOn(guards)) {
    switchTo(guards, false);
    actions.get(guards)?.();
  }
};

/** Whether something is in the way: a guard that is shut. */
export const isCovered = (id: ControlId): boolean => {
  const guard = guardOver(id);

  return guard !== null && !isOn(guard);
};

/** Does what pressing a control does. */
export const press = (id: ControlId): void => {
  const control = controlNamed(id);
  const { knobs } = useCockpit.getState();

  if (control.kind === "guard") {
    moveGuard(control);

    return;
  }
  if (control.kind === "toggle") {
    if (isCovered(id)) switchTo(guardOver(id)!, true);
    switchTo(id, !isOn(id));
  } else if (control.kind === "knob") {
    const next = (knobs[id] ?? 0) + KNOB_STEP;

    turnTo(control, next > 1 ? 0 : next);
  } else if (control.kind === "pedal") {
    hold({ yaw: id === "left-pedal" ? -1 : 1 });
    setTimeout(letGo, PEDAL_MILLISECONDS);
  } else {
    pressDown(id);
  }
  actions.get(id)?.();
};
