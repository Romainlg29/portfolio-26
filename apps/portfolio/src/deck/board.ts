/*
 * The dogfight's menu as a screen of the cockpit has it: words and keys, and
 * nothing that is drawn. It can go from the dogfight's document to the hangar's,
 * whose screen then shows it and says by its name which key was pressed.
 */

/** Something to be pressed. */
export type BoardKey = {
  id: string;
  name: string;
  /** Under the name, for a key that says how something stands */
  value?: string;
  /** What a screen reader says, where the name is not enough */
  spoken?: string;
  isOn?: boolean;
  /** What one most likely wants */
  isMain?: boolean;
};

/** Keys that belong together, row by row. */
export type BoardGroup = {
  label?: string;
  /** How many keys there are to a row */
  columns: number;
  keys: readonly BoardKey[];
  /** Whether it goes beside the one before, where there is room */
  isBeside?: boolean;
};

/** A line of a table: a name at the left, and what there is to it at the right. */
export type BoardEntry = { name: string; value: string; isOwn?: boolean };

export type Board = {
  title: string;
  /** The pages there are, the one that is shown among them */
  tabs: readonly BoardKey[];
  lines: readonly string[];
  /** A line that must not be missed */
  alert: string | null;
  entries: readonly BoardEntry[];
  groups: readonly BoardGroup[];
  /** What it waits to hear of the keyboard: letters, or any key at all */
  listens: "letters" | "anything" | null;
  /** For a small screen, whose keys have to be as large as a finger */
  isCompact: boolean;
  /** Whether a small one is wider than it is high */
  isSideways: boolean;
  /** Whether it is read in a headset, which shows less of what is small */
  isWorn: boolean;
};

/** One key of a keyboard, or what else was heard in its place. */
export type Heard = {
  /** As `KeyboardEvent.code`, or `Mouse2`, `WheelUp`, `Paste` */
  code: string;
  /** What it writes, or all that was pasted */
  text: string;
  /** Whether it was let go of, and not pressed */
  isLift?: boolean;
};
