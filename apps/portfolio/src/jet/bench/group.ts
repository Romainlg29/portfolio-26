import type { Box, Tile } from "../cockpit/tile";
import type { GroupId } from "./useBench";

/** Something pressed, on the screen and as a button of the page. */
export type Control = Pick<
  Tile,
  "id" | "spoken" | "box" | "text" | "isOn" | "activate"
> & {
  /**
   * How it is drawn: only a button, which does something at once, has a box. A
   * row is a switch with its state, and a way leads off the bench.
   */
  shape: "tab" | "button" | "row" | "way";
  /** What a row is at, at its end */
  value?: string;
  /** What a row begins with: its number, or its tick */
  mark?: string;
  /** Whether it is the row to go on at */
  isNext?: boolean;
};

/** Something moved along a track, on the screen and as an input of the page. */
export type Slider = {
  id: string;
  label: string;
  box: Box;
  minimum: number;
  maximum: number;
  step: number;
  /** Where something begins on its way, with its name */
  detent?: { at: number; label: string };
  read: () => number;
  write: (value: number) => void;
  /** Where Enter puts it back to */
  rest: number;
  /** What a screen reader says it is at */
  describe: (value: number) => string;
};

/** A name, and what it is for engine 1 and engine 2. */
export type Dial = readonly [name: string, first: string, second: string];

/** One part of the bench: all there is to press, to move and to be told. */
export type Group = {
  id: GroupId;
  name: string;
  controls: () => readonly Control[];
  sliders: readonly Slider[];
  /** What is read on it: a name, then what each engine shows */
  dials?: () => readonly Dial[];
  /** A row that is only read */
  reading?: { name: string; box: Box; read: () => string };
  /** What the last press did, in the jet's words */
  message?: () => string;
};
