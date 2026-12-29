import { create } from "zustand";
import { usePower } from "../../power";
import { isOnWheels, type Steerpoint, useSensors } from "../../sensors";
import { KEYPAD_KEYS, type KeypadId, type KeypadKey } from "../controlRow";
import { runControlTest } from "../flightSwitches";
import { readTracks } from "../readTracks";
import { say, useCockpit } from "../useCockpit";
import { answerTo } from "./codes";

/** As long as the longest steerpoint: 045-120.5 */
const LONGEST_LINE = 9;

type DataEntry = {
  /** What is typed and not entered yet */
  line: string;
  /** What the last line was answered with */
  answer: string;
};

/** The keypad's scratchpad. The steerpoint it sets is the sensors'. */
export const useDataEntry = create<DataEntry>()(() => ({
  line: "",
  answer: "",
}));

const show = (entry: DataEntry): void => {
  useDataEntry.setState(entry);
  // At once, for the screens to be drawn once
  useCockpit.setState({
    smallPage: "entry",
    message: entry.answer || `Entry: ${entry.line || "empty"}`,
  });
};

const answer = (words: string): void => show({ line: "", answer: words });

const type = (character: string): void => {
  const { line } = useDataEntry.getState();

  if (line.length < LONGEST_LINE) {
    show({ line: line + character, answer: "" });
  }
};

const setSteerpoint = (steerpoint: Steerpoint | null): void =>
  useSensors.setState({ steerpoint });

const enter = (): void => {
  const { line } = useDataEntry.getState();

  if (line === "") return;

  const { words, steerpoint } = answerTo(line);

  if (steerpoint) setSteerpoint(steerpoint);
  answer(words);
};

/** Takes the last character away, or, with none left, the steerpoint. */
const clear = (): void => {
  const { line } = useDataEntry.getState();

  if (line !== "") {
    show({ line: line.slice(0, -1), answer: "" });

    return;
  }

  const hadSteerpoint = useSensors.getState().steerpoint !== null;

  setSteerpoint(null);
  answer(hadSteerpoint ? "Steerpoint cleared" : "Nothing to clear");
};

/** Puts the steerpoint where the chosen track of the exercise is now. */
const mark = (): void => {
  const { selectedId } = useSensors.getState();
  const track = readTracks().find(({ id }) => id === selectedId);

  if (!track) {
    answer(
      isOnWheels()
        ? "Mark: nothing tracked, weight on wheels"
        : "Mark: choose a track first",
    );

    return;
  }

  setSteerpoint({
    bearingDegrees: track.bearingDegrees,
    rangeMeters: track.rangeMeters,
  });
  answer(
    `Mark: steerpoint on track ${track.id}${isOnWheels() ? ", exercise" : ""}`,
  );
};

const KEYS: Readonly<Partial<Record<KeypadKey, () => void>>> = {
  BIT: () => {
    answer(
      isOnWheels()
        ? "Built-in test: computers pass, moving the surfaces"
        : "Built-in test: computers pass, surfaces left to fly",
    );
    runControlTest();
  },
  MRK: mark,
  CLR: clear,
  ENT: enter,
  Dash: () => type("-"),
  Point: () => type("."),
};

const pressKey = (key: KeypadKey) => (): void => {
  if (!usePower.getState().isPowered) say("Data entry: no power");
  else (KEYS[key] ?? (() => type(key)))();
};

/** What a press on each key does. */
export const keypadActions: readonly (readonly [KeypadId, () => void])[] =
  KEYPAD_KEYS.map((key) => [`keypad-${key}`, pressKey(key)] as const);
