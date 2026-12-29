/*
 * The dogfight's menu as a screen of the cockpit has it: words, keys and the
 * names of pictures, and nothing that is drawn. It can go from the dogfight's document to the hangar's,
 * whose screen then shows it and says by its name which key was pressed.
 */

/** What a key or a page is shown by. `pages/pictures` draws each. */
export type PictureName =
  | "people"
  | "bots"
  | "playground"
  | "ranked"
  | "rooms"
  | "invite"
  | "join"
  | "rookie"
  | "veteran"
  | "ace"
  | "ai"
  | "dogfight"
  | "bvr"
  | "guns"
  | "day"
  | "night"
  | "storm"
  | "nightStorm"
  | "free"
  | "drones"
  | "bandit"
  | "school"
  | "daily"
  | "locked"
  | "locker"
  | "paintGrey"
  | "paintOcean"
  | "paintDesert"
  | "paintAggressor"
  | "paintGold"
  | "visorGreen"
  | "visorAmber"
  | "visorAqua"
  | "visorViolet"
  | "visorRose"
  | "patchCadet"
  | "patchWingman"
  | "patchFlightLead"
  | "patchAce"
  | "patchLegend"
  | "gates"
  | "hardTurn"
  | "loop"
  | "gunPass"
  | "checkride"
  | "breakTurn"
  | "yoYo"
  | "twoCircle"
  | "oneCircle"
  | "flares"
  | "scissors"
  | "overShoulder"
  | "notch"
  | "longShot"
  | "cobra"
  | "canyon"
  | "oneStar"
  | "twoStars"
  | "threeStars"
  | "weapons"
  | "engine"
  | "headset"
  | "goOn"
  | "leave"
  | "search"
  | "won"
  | "drawn"
  | "lost"
  | "soundOn"
  | "soundOff"
  | "fullscreen"
  | "callsign"
  | "bellOn"
  | "bellOff"
  | "clock"
  | "slower"
  | "faster"
  | "lookUpNormal"
  | "lookUpInverted"
  | "lookAsideNormal"
  | "lookAsideInverted"
  | "center"
  | "positionLights"
  | "beacons"
  | "landingLights"
  | "dimmer"
  | "brighter"
  | "map"
  | "shield"
  | "gauge"
  | "bulb"
  | "horizon"
  | "reset"
  | "split"
  | "scan"
  | "camera"
  | "passkey"
  | "morePasskeys"
  | "newPilot"
  | "codes"
  | "nameTag"
  | "signOut"
  | "signOutAll"
  | "visor"
  | "planeVoice"
  | "instructorVoice"
  | "gunAid"
  | "seatCloser"
  | "seatFarther"
  | "seatHigher"
  | "seatLower"
  | "arrange";

/** Something to be pressed. */
export type BoardKey = {
  id: string;
  name: string;
  /** Makes a large card of it, with this over its name */
  picture?: PictureName;
  /** What a card says under its name */
  note?: string;
  /** How far something is turned up, from 0 to 1: a bar on a card */
  level?: number;
  /** How many of three stars a card has. Without a count it shows none at all */
  stars?: number;
  /** The keys of a keyboard that it is on, each drawn beside its name */
  caps?: readonly string[];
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
  /** For cards that stay this many to a row on an upright phone too */
  isSmall?: boolean;
  /** Whether it goes beside the one before, where there is room */
  isBeside?: boolean;
};

/** A line of a table: a name at the left, and what there is to it at the right. */
export type BoardEntry = { name: string; value: string; isOwn?: boolean };

/** Somebody among those who fly best. */
export type BoardPilot = {
  /** From 1, or null for a visitor who is not among them */
  place: number | null;
  name: string;
  wins: number;
  losses: number;
  rating: number;
  isOwn?: boolean;
};

/** What a page is about, large: a picture, and a word or a code beside it. */
export type BoardHero = {
  picture: PictureName;
  text: string;
  /** Written in red: it went badly */
  isBad?: boolean;
  /** What it came to: a few numbers in a row, each large over its name */
  figures?: readonly BoardEntry[];
};

/** Which step of how many a choice is at, from 1. */
export type BoardProgress = { at: number; count: number };

export type Board = {
  title: string;
  /** What leads to the page before, or out of the menu */
  back: BoardKey | null;
  progress: BoardProgress | null;
  hero: BoardHero | null;
  /** The other pages, small, under the choice that one came for */
  tabs: readonly BoardKey[];
  lines: readonly string[];
  /** A line that must not be missed */
  alert: string | null;
  entries: readonly BoardEntry[];
  /** The best first */
  pilots: readonly BoardPilot[];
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
