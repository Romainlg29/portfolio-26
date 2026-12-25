/** What something in the air, or on the ground, is. */
export type ContactKind =
  | "fighter"
  | "bomber"
  | "earlyWarning"
  | "tanker"
  | "helicopter"
  | "groundRadar"
  | "missile";

export type Allegiance = "friendly" | "hostile" | "unknown";

/** Something out there, as it truly is, from the jet: its nose is north. */
export type Contact = {
  id: string;
  kind: ContactKind;
  allegiance: Allegiance;
  eastMeters: number;
  northMeters: number;
  altitudeMeters: number;
  /** Clockwise from north */
  headingDegrees: number;
  metersPerSecond: number;
};

/**
 * Everything there is round the jet at a time. The sensors know nothing else
 * of the world: a dogfight gives its own.
 */
export type AirPicture = {
  contactsAt: (seconds: number) => readonly Contact[];
};

export type KindTraits = {
  /** On a screen, three letters */
  code: string;
  name: string;
  /** How far off the radar sees it, and the infrared, metres */
  radarMeters: number;
  infraredMeters: number;
  /** What a warning receiver writes for its radar, null for one without */
  emitter: string | null;
};

const TRAITS: Readonly<Record<ContactKind, KindTraits>> = {
  fighter: {
    code: "FTR",
    name: "fighter",
    radarMeters: 120_000,
    infraredMeters: 85_000,
    emitter: "F",
  },
  bomber: {
    code: "BMR",
    name: "bomber",
    radarMeters: 170_000,
    infraredMeters: 110_000,
    emitter: null,
  },
  earlyWarning: {
    code: "AEW",
    name: "early warning aircraft",
    radarMeters: 200_000,
    infraredMeters: 100_000,
    emitter: "A",
  },
  tanker: {
    code: "TKR",
    name: "tanker",
    radarMeters: 200_000,
    infraredMeters: 100_000,
    emitter: null,
  },
  helicopter: {
    code: "HEL",
    name: "helicopter",
    radarMeters: 60_000,
    infraredMeters: 25_000,
    emitter: null,
  },
  groundRadar: {
    code: "SAM",
    name: "ground radar",
    radarMeters: 0,
    infraredMeters: 0,
    emitter: "S",
  },
  missile: {
    code: "MSL",
    name: "missile",
    radarMeters: 45_000,
    infraredMeters: 60_000,
    emitter: "M",
  },
};

export const traitsOf = (kind: ContactKind): KindTraits => TRAITS[kind];
