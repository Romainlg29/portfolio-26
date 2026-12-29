import { MathUtils } from "three";
import { MAXIMUM_THROTTLE } from "../engines";
import { flight, moveControl, useJetSettings } from "../settings";
import {
  type Control,
  type ControlId,
  controlNamed,
  guardOver,
} from "./controls";
import { keypadActions } from "./dataEntry/useDataEntry";
import { defenceActions } from "./defenceSwitches";
import { pressHandle } from "./ejectPull";
import { environmentActions } from "./environment/environmentSwitches";
import { refuseHeld } from "./heldSwitches";
import { pressInFlight } from "./flyingActions";
import { flyingSeat } from "./seat";
import { flightActions, flightKnobs } from "./flightSwitches";
import { lightActions, lightKnobs } from "./lightSwitches";
import { powerActions } from "./powerSwitches";
import { pull } from "./weapon";
import {
  isOn,
  pressTo,
  say,
  showPage,
  type SmallPageId,
  switchTo,
  pagesShown,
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

/** The radar sweeps, or waits: turned on, its page is what one wants to see. */
const toggleRadar = (): void => {
  if (refuseHeld("radar")) {
    showPage("radar");

    return;
  }
  switchTo("radar", !isOn("radar"));
  if (isOn("radar")) showPage("radar");
  say(isOn("radar") ? "Radar on: exercise" : "Radar on standby");
};

const toggleAirBrake = (): void => {
  const isOut = flight.values.airbrake > 0;

  moveControl("airbrake", isOut ? 0 : 1);
  say(`Air brake ${isOut ? "in" : "out"}`);
};

/** What a press does past moving the control. Those not named only click. */
const actions = new Map<ControlId, () => void>([
  ...powerActions,
  ...lightActions,
  ...flightActions,
  ...defenceActions,
  ...environmentActions,
  ...keypadActions,
  ["menu", show("home", "menu")],
  ["navigation", show("tactical", "horizon")],
  ["weapons", show("stores", "weapons")],
  ["systems", show("systems", "systems")],
  ["gear", () => say("Gear locked down: weight on wheels")],
  ["canopy", () => toggleCanopy()],
  ["eject", pressHandle],
  ["air-brake", toggleAirBrake],
  ["radar", toggleRadar],
  ["trigger", pull("Trigger")],
  ["release", pull("Release")],
  ["cursor", () => moveCursor()],
  [
    "master-arm",
    () => {
      flyingSeat()?.arm(isOn("master-arm"));
      say(isOn("master-arm") ? "Master arm: armed" : "Master arm: safe");
    },
  ],
  [
    "fuel-dump",
    () => say(flyingSeat() ? "Fuel dump shut" : "Fuel dump: not on the ground"),
  ],
  [
    "jettison",
    () =>
      say(
        flyingSeat()
          ? "Jettison: switch back off"
          : "Jettison: not on the ground",
      ),
  ],
]);

/** What follows as a knob turns. The others are only read where they matter. */
const knobActions = new Map<ControlId, (share: number) => void>([
  ...lightKnobs,
  ...flightKnobs,
]);

/** The throttle's hat goes through the wide screen's pages. */
const moveCursor = (): void => {
  const { page } = useCockpit.getState();

  const pages = pagesShown();

  showPage(pages[(pages.indexOf(page) + 1) % pages.length]!);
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

/** The test of the controls gives way to a hand, which may move every frame. */
const stopTest = (): void => {
  const { isCheckingControls, checkControls } = useJetSettings.getState();

  if (isCheckingControls) checkControls(false);
};

/** Moves a knob, the throttle or a pedal to a share of its travel. */
export const turnTo = ({ id, kind }: Control, value: number): void => {
  const most = kind === "throttle" ? MAXIMUM_THROTTLE : 1;
  const share = MathUtils.clamp(value, 0, most);

  if (kind === "knob") {
    useCockpit.setState(({ knobs }) => ({ knobs: { ...knobs, [id]: share } }));
    knobActions.get(id)?.(share);
  }
  if (kind === "throttle") {
    const seat = flyingSeat();

    // The hand on it is the pilot's own: the jet's lever follows theirs
    if (seat) {
      seat.moveLever(share);

      return;
    }
    stopTest();
    flight.set({ throttle: share });
  }
};

/** Holds the stick, or the pedals through its yaw, each -1 to 1. */
export const hold = (pose: {
  roll?: number;
  pitch?: number;
  yaw?: number;
}): void => {
  stopTest();
  if (useCockpit.getState().isLetGo) useCockpit.setState({ isLetGo: false });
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
  // Over a switch that is on for as long as the jet flies, it falls clear of it
  if (id === "engine-guard" && flyingSeat()) return;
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

  if (pressInFlight(control)) return;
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
