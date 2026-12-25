import type { Box, Tile } from "../cockpit/tile";
import type { GroupId } from "./useBench";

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
  describe: (value: number) => string;
};

/** A name, and what it is for engine 1 and engine 2. */
export type Dial = readonly [name: string, first: string, second: string];

/** One part of the bench: all there is to press, to move and to be told. */
export type Group = {
  id: GroupId;
  name: string;
  tiles: () => readonly Tile[];
  sliders: readonly Slider[];
  /** What is read on it: a name, then what each engine shows */
  dials?: () => readonly Dial[];
  /** What is told of it in a line, a name and its values */
  line?: { box: Box; read: () => readonly string[] };
  /** The place to go on at, marked by a second line round it */
  next?: () => Box | null;
  /** What the last press did, in the jet's words */
  message?: () => string;
  /** Something that is as it is, and why */
  note?: { title: string; value: string; reason: string; box: Box };
};
