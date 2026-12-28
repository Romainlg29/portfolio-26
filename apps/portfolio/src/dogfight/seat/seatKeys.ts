import { press } from "@/jet/cockpit/actions";
import { toggleHelmetView } from "@/jet/cockpit/flyingActions";
import { smallPageAfter } from "@/jet/cockpit/screenSetup";
import {
  pagesShown,
  say,
  showPage,
  useCockpit,
} from "@/jet/cockpit/useCockpit";
import { flyingSeat } from "@/jet/cockpit/seat";
import { changeScale } from "@/jet/sensors";
import { nextCamera } from "../hud/useHelmet";
import { type Action, SEAT_KEYS, type SeatKey } from "../input/PilotInput";
import type { HoldAction } from "../input/ways";

const NAMES: ReadonlySet<string> = new Set(SEAT_KEYS);

export const isSeatKey = (action: Action): action is SeatKey =>
  NAMES.has(action);

/** Opens a tab by its place, as they were put in order in the hangar. */
const showTab = (place: number) => (): void => {
  const page = pagesShown()[place - 1];

  if (page) showPage(page);
  else say(`Screen: no tab ${place}`);
};

const nextTab = (): void => {
  const pages = pagesShown();
  const place = pages.indexOf(useCockpit.getState().page) + 1;

  showPage(pages[place % pages.length]!);
};

/**
 * By the same controls that a hand presses, for their levers to move and the
 * cockpit to say the same.
 */
const KEYS: Readonly<Record<SeatKey, () => void>> = {
  switchRadar: () => press("radar"),
  toggleBrake: () => press("air-brake"),
  toggleMasterArm: () => press("master-arm"),
  showPage1: showTab(1),
  showPage2: showTab(2),
  showPage3: showTab(3),
  showPage4: showTab(4),
  showPage5: showTab(5),
  showPage6: showTab(6),
  nextPage: nextTab,
  nextSmallPage: () =>
    useCockpit.setState(({ smallPage }) => ({
      smallPage: smallPageAfter(smallPage),
    })),
  shorterRange: () => changeScale(-1),
  longerRange: () => changeScale(1),
  eject: () => press("eject"),
  seeThrough: () => toggleHelmetView("seeThrough"),
  nightView: () => toggleHelmetView("nightView"),
  thermalView: () => toggleHelmetView("thermalView"),
  nextCamera: () => toggleHelmetView(nextCamera()),
  helmetMarks: () => toggleHelmetView("helmetMarks"),
};

export const pressSeatKey = (key: SeatKey): void => KEYS[key]();

type HeldKey = HoldAction & SeatKey;

/** Whether a press has turned it from how it is when nobody touches it. */
const isTurned = (key: HeldKey): boolean => {
  const seat = flyingSeat();

  if (!seat) return false;
  if (key === "toggleBrake") return seat.readIsBrakeOut();

  // The symbology is there at first: a press takes it away
  return seat.readHelmet()[key] !== (key === "helmetMarks");
};

const OTHER_CAMERA: ReadonlyMap<SeatKey, "nightView" | "thermalView"> = new Map(
  [
    ["nightView", "thermalView"],
    ["thermalView", "nightView"],
  ] as const,
);

/** The camera that each held one took the place of, to be put back after. */
const replaced = new Map<SeatKey, SeatKey>();

/** Keeps on what a press would turn on, for as long as it is held. */
export const holdSeatKey = (key: HeldKey, isHeld: boolean): void => {
  const other = OTHER_CAMERA.get(key);
  const before = replaced.get(key);

  replaced.delete(key);
  if (isHeld && other && isTurned(other)) replaced.set(key, other);
  // It may have been turned by another hand meanwhile
  if (isTurned(key) === isHeld) return;

  pressSeatKey(key);
  if (!isHeld && before) pressSeatKey(before);
};
