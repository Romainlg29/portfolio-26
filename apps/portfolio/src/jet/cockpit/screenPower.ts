import { create } from "zustand";
import type { Paint, Painter } from "@/consoles";
import { useEngines } from "../engines";
import { usePower } from "../power";
import { isOnWheels } from "../sensors";
import { showPage } from "./useCockpit";

/** What the screens write one after another as they come on. */
const BOOT_LINES = [
  "MISSION COMPUTER  1 OK  2 OK",
  "DATA BUS  OK",
  "STORES  READ",
] as const;
const LAST_LINE = {
  onWheels: "WEIGHT ON WHEELS  EMITTERS HELD",
  inFlight: "IN FLIGHT  EMITTERS FREE",
} as const;

const bootLines = (): readonly string[] => [
  ...BOOT_LINES,
  isOnWheels() ? LAST_LINE.onWheels : LAST_LINE.inFlight,
];
const LINE_MILLISECONDS = 260;

type ScreenPower = {
  /** How many lines are written: none with the screens dark, null once lit */
  bootLines: number | null;
  isDark: boolean;
};

/** Whether the cockpit's screens are lit, dark, or on their way. */
export const useScreenPower = create<ScreenPower>()(() => ({
  bootLines: null,
  isDark: false,
}));

/** Whether they show their pages, and answer. */
export const areScreensLit = ({ bootLines, isDark }: ScreenPower): boolean =>
  !isDark && bootLines === null;

let timer: ReturnType<typeof setTimeout> | undefined;

const writeNextLine = (): void => {
  const lines = (useScreenPower.getState().bootLines ?? 0) + 1;

  if (lines > bootLines().length) {
    useScreenPower.setState({ bootLines: null });

    return;
  }
  useScreenPower.setState({ bootLines: lines });
  timer = setTimeout(writeNextLine, LINE_MILLISECONDS);
};

usePower.subscribe(({ isPowered }, before) => {
  if (isPowered === before.isPowered) return;

  clearTimeout(timer);
  useScreenPower.setState({ isDark: !isPowered, bootLines: 0 });
  if (!isPowered) return;

  // Whoever brings it back most likely wants to go on from there
  if (useEngines.getState().phase === "off") showPage("checklist");
  timer = setTimeout(writeNextLine, LINE_MILLISECONDS);
});

const paintBoot = (painter: Painter, lineCount: number): void => {
  const size = painter.height / 18;
  const left = painter.width * 0.06;

  for (const [index, line] of bootLines().slice(0, lineCount).entries()) {
    painter.text(line, left, size * (2.4 + index * 2), {
      size,
      isMono: true,
      shade: index === lineCount - 1 ? "bright" : "dim",
    });
  }
};

/** A page that a screen shows only while it has power, and has come on. */
export const whileLit =
  (paint: Paint): Paint =>
  (painter, ...rest) => {
    const state = useScreenPower.getState();

    if (areScreensLit(state)) return paint(painter, ...rest);
    if (!state.isDark) paintBoot(painter, state.bootLines ?? 0);

    // Dark or not, there is nothing on it to press or to scroll
    return 0;
  };
