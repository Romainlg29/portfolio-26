import { useEffect, useReducer, useState, useSyncExternalStore } from "react";
import { useAccount } from "@/account/useAccount";
import type { Board } from "@/deck/board";
import { useDaily } from "@/deck/useDaily";
import { useLook } from "@/deck/useLook";
import { useRecords } from "@/deck/useRecords";
import { goToStep, useStep } from "@/deck/useStep";
import { useWornKeys } from "@/deck/wornKeys";
import { useIsFullscreen } from "@/shell/fullscreen";
import { useSound } from "@/sound/useSound";
import type { Dogfight } from "../combat/Dogfight";
import { flownDay, flownLesson, useDogfight } from "../combat/useDogfight";
import { useEmbed } from "../embed/useEmbed";
import { stopArranging, useArranging } from "../hud/arrange/useArranging";
import { useHelmet } from "../hud/useHelmet";
import { useControls } from "../input/useControls";
import { useNotices } from "../notices/useNotices";
import { useSharing } from "../gallery/useSharing";
import { useFlightReplay } from "../replay/useFlightReplay";
import { useAids } from "../school/useAids";
import { useSchool } from "../school/useSchool";
import { useVr } from "../vr/useVr";
import { boardContext, SIDEWAYS_QUERY, SMALL_QUERY } from "./boardContext";
import { askLayout } from "./keyNames";
import { readBoard, toBoard } from "./readBoard";
import { openPage, useBoard } from "./useBoard";

const SHAPES = [SMALL_QUERY, SIDEWAYS_QUERY] as const;

const followShape = (onChange: () => void): (() => void) => {
  const queries = SHAPES.map((shape) => matchMedia(shape));

  for (const query of queries) query.addEventListener("change", onChange);

  return () => {
    for (const query of queries) query.removeEventListener("change", onChange);
  };
};

/** One word, for a component to compare. */
const readShape = (): string =>
  SHAPES.map((shape) => matchMedia(shape).matches).join(" ");

/** Whether there is a menu now: not while one flies, or sees a flight again. */
const useIsWanted = (): boolean => {
  const isFilm = useFlightReplay((state) => state.flight !== null);
  const isInFlight = useDogfight(
    ({ stage, isPaused }) => stage === "fight" && !isPaused,
  );
  // The end is seen first, and then talked about
  const isEnding = useDogfight(
    ({ stage, isEndSeen }) => stage === "debrief" && !isEndSeen,
  );

  const isArranging = useArranging((state) => state.isOn);

  return !isFilm && !isInFlight && !isEnding && !isArranging;
};

/** A fight, or a pause of one, leaves the menu at its first page. */
const useFirstPage = (): void => {
  const stage = useDogfight((state) => state.stage);
  const isPaused = useDogfight((state) => state.isPaused);

  useEffect(() => {
    stopArranging();

    const flown = useDogfight.getState();
    const isBack = stage === "lobby";

    openPage(isBack && flownDay(flown) !== null ? "daily" : "fight");
    // Whoever comes from a lesson is still at school
    if (isBack && flownLesson(flown) !== null) goToStep("school");
  }, [stage, isPaused]);
};

/** Draws the component again when anything changes that the menu tells of. */
const useAllItTells = (): void => {
  useBoard();
  useAccount();
  useSharing();
  useDogfight();
  useEmbed();
  useStep();
  useRecords();
  useDaily();
  useLook();
  useSchool();
  useControls();
  useWornKeys();
  useFlightReplay(({ loading, failed }) => `${loading} ${failed}`);
  useNotices();
  useSound();
  useVr();
  useHelmet();
  useAids();
  useIsFullscreen();
  useSyncExternalStore(followShape, readShape);
};

/** The menu as it is to be shown, the same one for as long as it says the same. */
export const useShownBoard = (dogfight: Dogfight): Board | null => {
  const [, readAgain] = useReducer((count: number) => count + 1, 0);
  const isWanted = useIsWanted();

  useAllItTells();
  useFirstPage();
  useEffect(() => void askLayout().then(readAgain), []);

  const board = isWanted ? toBoard(readBoard(boardContext(dogfight))) : null;
  const [shown, setShown] = useState(board);

  if (JSON.stringify(shown) === JSON.stringify(board)) return shown;

  setShown(board);

  return board;
};
