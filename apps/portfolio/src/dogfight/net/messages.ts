import * as z from "zod/mini";
import { FULL_FUEL_KILOGRAMS } from "@/jet/fuel";
import { lessonProgress, vector } from "./lessonMessages";
import { look } from "./look";
import { FIRES, LEAKS, NO_DAMAGE, SYSTEMS, WHOLE } from "../combat/parts";

/** What the combat server and a page say to each other: `crates/README.md`. */

const motion = {
  position: vector,
  velocity: vector,
  attitude: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  throttle: z.number(),
  /**
   * Elevons as they pitch and as they roll, split rudders, air brake: nose up,
   * right wing down and nose right are positive. An older server has none
   */
  surfaces: z._default(
    z.tuple([z.number(), z.number(), z.number(), z.number()]),
    [0, 0, 0, 0],
  ),
};

const missileKind = z.enum(["aam_long_range", "aam_short_range"]);

/**
 * The jets of a fight, in the order that the rules number them: `Side::ALL` in
 * `crates/combat/src/fight.rs`. A fight between two has the first two.
 */
export const SIDES = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
] as const;

const side = z.enum(SIDES);
const weapon = z.enum(["gun", "longRange", "shortRange"]);
const ending = z.enum([
  "shotDown",
  "crashed",
  "collided",
  "leftArena",
  "timeUp",
  "forfeited",
]);

/** A server from before there was damage to parts says nothing of them. */
const airframe = z._default(
  z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]),
  [...WHOLE],
);

const shares = (count: number) => z.array(z.number()).check(z.length(count));

/** Only said of a jet that has some, and never by an older server. */
const damage = z._default(
  z.object({
    systems: shares(SYSTEMS.length),
    fires: shares(FIRES.length),
    leaks: shares(LEAKS.length),
  }),
  () => ({
    systems: [...NO_DAMAGE.systems],
    fires: [...NO_DAMAGE.fires],
    leaks: [...NO_DAMAGE.leaks],
  }),
);

const engineShares = z.tuple([z.number(), z.number()]);

/** Only said once a switch was thrown, and never by an older server. */
const systems = z._default(
  z.object({
    engines: engineShares,
    auxiliary: z.number(),
    gear: z.number(),
    ice: z.number(),
  }),
  () => ({
    engines: [1, 1] as [number, number],
    auxiliary: 0,
    gear: 0,
    ice: 0,
  }),
);

/** What of that others see: a jet whose engine stands still, or its gear. */
const seenSystems = z._default(
  z.object({ engines: engineShares, gear: z.number() }),
  () => ({ engines: [1, 1] as [number, number], gear: 0 }),
);

/** Which sensor holds a lock: a radar is heard by the other jet, infrared not. */
const lockSensor = z.enum(["radar", "infrared"]);

/** What is locked or being locked: `crates/README.md`, "Locking". */
const lockOn = z.object({
  /** By the helmet, or by the nose pointing at it */
  by: z.enum(["helmet", "boresight"]),
  sensor: lockSensor,
  /** From 0 to 1, where it is locked */
  progress: z.number(),
});

/** Why the chosen missile cannot be launched now. */
const launchRefusal = z.enum([
  "noMissile",
  "fireHeld",
  "noRadar",
  "noHeat",
  "tooClose",
  "tooFar",
  "offAxis",
  "noLock",
  "reloading",
]);

const ownJet = z.object({
  ...motion,
  /** Nose up, right wing down and nose right, radians a second */
  rates: vector,
  loadFactor: z.number(),
  angleOfAttackRadians: z.number(),
  /** What is left in its tanks: an older server does not say */
  fuelKilograms: z._default(z.number(), FULL_FUEL_KILOGRAMS),
  /** What is left of the pilot, from 1 to 0: an older server lets none grow tired */
  stamina: z._default(z.number(), 1),
  /** The number of the last controls that went into it */
  acknowledged: z.number(),
  health: z.number(),
  airframe,
  damage,
  systems,
  rounds: z.number(),
  /** Flares, against what goes by heat */
  decoys: z.number(),
  /** Against radars. A server from before it was apart from flares has none */
  chaff: z._default(z.number(), 0),
  stores: z.record(z.string(), z.string()),
  weapon: missileKind,
  isBayOpen: z._default(z.boolean(), false),
  /** How far towards a launch, from 0 to 1 */
  lock: z.number(),
  /** Null without one. An older server never says */
  lockOn: z._default(z.nullable(lockOn), null),
  /** Null when the missile can go. An older server never says */
  launchRefusal: z._default(z.nullable(launchRefusal), null),
  /** The radius of the helmet's circle. 0 from a server that has no helmet lock */
  helmetRadians: z._default(z.number(), 0),
  isFiring: z.boolean(),
  /** The other radar is locked on, or a missile's own seeker is */
  isTracked: z.boolean(),
  secondsOutside: z.number(),
});

const seenJet = z.object({
  ...motion,
  health: z.number(),
  airframe,
  damage,
  systems: seenSystems,
  isFiring: z.boolean(),
  isBayOpen: z.boolean(),
  wingStores: z.record(z.string(), z.string()),
  seenBy: z.object({
    eyes: z.boolean(),
    radar: z.boolean(),
    infrared: z.boolean(),
    das: z._default(z.boolean(), false),
  }),
});

/** Among many: a jet beside the one that the visitor goes for. */
const otherJet = z.extend(seenJet, {
  /** Its place in `SIDES`, as its track has it */
  id: z.number(),
  isFriend: z.boolean(),
});

const seenMissile = z.object({
  id: z.number(),
  kind: missileKind,
  isYours: z.boolean(),
  /** Of the visitor's team, and not their own. Only said when it is */
  isFriend: z._default(z.boolean(), false),
  isGuided: z.nullable(z.boolean()),
  /** The jet it was launched at, by its place in `SIDES`. Only of one's own */
  target: z._default(z.nullable(z.number()), null),
  isBurning: z.boolean(),
  position: vector,
  velocity: vector,
});

/** Which sensor has a contact: by eye, radar, IRST, or the cameras all round. */
const contactSource = z.enum(["eyes", "radar", "infrared", "das"]);

/** What a pilot knows of another jet, all sensors taken together. */
const sensorTrack = z.object({
  /** The jet's place in `SIDES` */
  id: z.number(),
  /** Who has it now. None, while it is only remembered */
  sources: z.array(contactSource),
  /** From the own jet, a unit vector along the world's axes */
  direction: vector,
  /** Null while only its direction is known */
  rangeMeters: z.nullable(z.number()),
  velocity: z.nullable(vector),
  /** Metres a second, positive while it comes nearer */
  closingSpeed: z.nullable(z.number()),
  /** Since a sensor last had it */
  ageSeconds: z.number(),
});

const radarWarning = z.object({
  kind: z.enum(["search", "track", "launch"]),
  /** Clockwise from north, in the world, and coarse */
  bearingRadians: z.number(),
  /** From 0 to 1 */
  strength: z.number(),
});

/** A missile that the cameras all round see come, until it has passed. */
const missileWarning = z.object({
  id: z.number(),
  direction: vector,
  isBurning: z.boolean(),
});

/** All that is aboard to know of others by: `crates/README.md`, "Sensors". */
const sensors = z.object({
  radar: z.object({
    mode: z.enum(["off", "search", "track", "broken"]),
    rangeMeters: z.number(),
    /** Each way off the nose */
    reachRadians: z.number(),
  }),
  tracks: z.array(sensorTrack),
  /** The track that a missile is locked on, or a lock is being built on */
  selectedTrackId: z.nullable(z.number()),
  /** The track that the pilot goes for, whether or not a lock is being built */
  targetId: z._default(z.nullable(z.number()), null),
  radarWarnings: z.array(radarWarning),
  missileWarnings: z.array(missileWarning),
});

/** From a server that does not tell of them yet. */
const NO_SENSORS: z.infer<typeof sensors> = {
  radar: { mode: "search", rangeMeters: 0, reachRadians: 0 },
  tracks: [],
  selectedTrackId: null,
  targetId: null,
  radarWarnings: [],
  missileWarnings: [],
};

/** From how far off a fight begins, and by which rules. */
export const BATTLES = ["dogfight", "bvr", "guns"] as const;
const battle = z.enum(BATTLES);

/**
 * What the sky of a fight is like, in the order that the rules number them:
 * `Sky::ALL` in `crates/combat/src/sky.rs`.
 */
export const SKIES = ["day", "night", "storm", "nightStorm"] as const;

const view = {
  /** An older server knows only fair days */
  sky: z._default(z.enum(SKIES), "day"),
  /** What the wind is worked out from. An older server has none, nor has an old flight */
  windSeed: z._default(z.nullable(z.number()), null),
  step: z.number(),
  phase: z.enum(["waiting", "countdown", "live", "over"]),
  seconds: z.number(),
  /** Until anybody may fire at the latest. Null once they may */
  isFireHeld: z.optional(z.boolean()),
  /** From a server that still holds fire by a clock, in place of the above */
  holdSeconds: z.optional(z.nullable(z.number())),
  you: ownJet,
  /** The jet that the visitor goes for, while a sensor has it */
  foe: z.nullable(seenJet),
  /** All others that a sensor has, and those of the visitor's team */
  others: z._default(z.array(otherJet), () => []),
  /** How the visitor's jet was lost, while the others go on */
  fallen: z._default(z.nullable(ending), null),
  missiles: z.array(seenMissile),
  sensors: z._default(sensors, () => structuredClone(NO_SENSORS)),
};

const event = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("launched"),
    by: side,
    missile: z.number(),
    weapon,
  }),
  z.object({ type: z.literal("decoyReleased"), by: side }),
  z.object({ type: z.literal("chaffReleased"), by: side }),
  z.object({
    type: z.literal("hit"),
    on: side,
    weapon,
    damage: z.number(),
    /** Where on the jet, in its own frame. An older server does not tell */
    place: z.optional(vector),
  }),
  z.object({
    type: z.literal("missileEnded"),
    missile: z.number(),
    hasHit: z.boolean(),
  }),
  z.object({ type: z.literal("targetDowned") }),
  /** Among many: one is out, and the others go on */
  z.object({
    type: z.literal("downed"),
    side,
    ending,
    /** Who hit it last */
    by: z.nullable(side),
  }),
]);

const pilot = z.object({
  /** Their flights are asked for by it. An older server does not say it */
  id: z.optional(z.number()),
  callsign: z.string(),
  rating: z.number(),
  deviation: z.number(),
  wins: z.number(),
  draws: z.number(),
  losses: z.number(),
});

/** `room` is a fight among many: `crates/README.md`, "Rooms". */
const mode = z.enum(["ranked", "friendly", "training", "room"]);
const refusal = z.enum([
  "unclear",
  "badLoadout",
  "alreadyFighting",
  "noSuchCode",
  "roomFull",
  "tooMany",
  "takenOver",
  "unavailable",
]);

/** What whoever opens a room chooses. */
const terms = {
  isPublic: z.boolean(),
  format: z.enum(["freeForAll", "teams"]),
  battle,
  sky: z.enum(SKIES),
  /** How many jets, bots too */
  jets: z.number(),
  /** The bots' */
  skill: z.string(),
};

const listedRoom = z.object({
  code: z.string(),
  ...terms,
  pilots: z.number(),
  startsInSeconds: z.nullable(z.number()),
});

/** The fight of a room that has begun, to be watched. */
const listedFight = z.object({
  code: z.string(),
  ...terms,
  pilots: z.number(),
  /** For how long it has been on */
  seconds: z.number(),
});

/** Among many: who flies, a pilot or a bot. */
const player = z.object({
  side,
  /** The first side of the team */
  team: side,
  isBot: z.boolean(),
  callsign: z.string(),
  /** None for a bot, or from an older server */
  look: z.nullish(look),
});

/** Among many: how one jet did, the best first. */
const standing = z.object({
  side,
  team: side,
  kills: z.number(),
  damageTaken: z.number(),
  /** How it was lost, or null if it was not */
  fallen: z.nullable(ending),
});

/** How often to be told of who looks for a fight, at most. */
const frequency = z.enum(["eachTime", "hourly", "daily"]);

/** `none` on a server without accounts. */
const ACCOUNT_STATES = ["none", "signedOut", "signedIn"] as const;

export type AccountState = (typeof ACCOUNT_STATES)[number];

const message = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("welcome"),
    pilot,
    /** Only for a new pilot */
    token: z.nullable(z.string()),
    /** Lets the server send this browser notices. An older one has none */
    pushKey: z.optional(z.string()),
    /** An older one has no accounts */
    account: z._default(z.enum(ACCOUNT_STATES), "none"),
  }),
  z.object({
    type: z.literal("subscribed"),
    isSubscribed: z.boolean(),
    frequency: z.optional(z.nullable(frequency)),
  }),
  z.object({ type: z.literal("renamed"), callsign: z.string() }),
  z.object({
    type: z.literal("queued"),
    seconds: z.number(),
    pilotsWaiting: z.number(),
  }),
  z.object({ type: z.literal("hosting"), code: z.string() }),
  z.object({ type: z.literal("cancelled") }),
  /** The room that the pilot is in, at each change of it */
  z.object({
    type: z.literal("room"),
    code: z.string(),
    ...terms,
    members: z.array(
      z.object({
        callsign: z.string(),
        /** 0 or 1, where there are teams */
        team: z.number(),
        isYou: z.boolean(),
      }),
    ),
    /** Whether it is for this pilot to begin it */
    isHost: z.boolean(),
    startsInSeconds: z.nullable(z.number()),
  }),
  z.object({
    type: z.literal("rooms"),
    rooms: z.array(listedRoom),
    /** An older server lets nobody watch */
    fights: z._default(z.array(listedFight), []),
  }),
  z.object({
    type: z.literal("matched"),
    fight: z.number(),
    mode,
    /** An older server knows only dogfights */
    battle: z._default(battle, "dogfight"),
    side,
    opponent: z.object({
      callsign: z.string(),
      rating: z.nullable(z.number()),
      look: z.nullish(look),
    }),
    isResumed: z.boolean(),
    /** The code of a fight that is only watched, by whoever flies none of its jets */
    watching: z.optional(z.string()),
    /** Flown to get skill: no clock, and what is down is followed by the next */
    isPlayground: z.optional(z.boolean()),
    /** Among many, all of them */
    players: z.optional(z.array(player)),
    stepsPerSecond: z.number(),
    arenaMeters: z.number(),
  }),
  z.object({ type: z.literal("view"), fight: z.number(), ...view }),
  z.object({ type: z.literal("events"), events: z.array(event) }),
  z.object({ type: z.literal("opponentAway"), isAway: z.boolean() }),
  z.object({
    type: z.literal("ended"),
    score: z.enum(["won", "drawn", "lost"]),
    ending,
    rating: z.nullable(z.object({ before: z.number(), after: z.number() })),
    /** Among many */
    standings: z.optional(z.array(standing)),
    /** The code to watch it by, where the others fight on */
    goesOn: z.optional(z.string()),
  }),
  z.object({ type: z.literal("refused"), reason: refusal }),
  z.object({ type: z.literal("closing") }),
]);

/** What a fight in the page tells of itself. */
const pageReport = z.object({
  view: z.object(view),
  events: z.array(event),
  end: z.nullable(z.object({ winner: z.nullable(side), ending })),
});

export const trainingReport = z.extend(pageReport, {
  /** Only of a flight that is judged */
  lesson: z.optional(lessonProgress),
});

/** A frame of a recording, as the rules tell it. */
export const recordedFrame = z.extend(pageReport, {
  /** How each jet turns, by its place in `SIDES` */
  turns: z.array(z.object({ rates: vector, loadFactor: z.number() })),
});

export type ServerMessage = z.infer<typeof message>;
export type View = Extract<ServerMessage, { type: "view" }>;
export type Welcome = Extract<ServerMessage, { type: "welcome" }>;
export type Matched = Extract<ServerMessage, { type: "matched" }>;
export type Ended = Extract<ServerMessage, { type: "ended" }>;
export type Motion = Pick<View["you"], keyof typeof motion>;
export type SeenMissile = z.infer<typeof seenMissile>;
export type FightEvent = z.infer<typeof event>;
export type Room = Extract<ServerMessage, { type: "room" }>;
export type ListedRoom = z.infer<typeof listedRoom>;
export type ListedFight = z.infer<typeof listedFight>;
export type Player = z.infer<typeof player>;
export type Standing = z.infer<typeof standing>;
export type Format = Room["format"];
export type Pilot = z.infer<typeof pilot>;
export type Refusal = z.infer<typeof refusal>;
export type Mode = z.infer<typeof mode>;
export type Frequency = z.infer<typeof frequency>;
export type Sky = (typeof SKIES)[number];
export type Battle = z.infer<typeof battle>;
export type Sensors = z.infer<typeof sensors>;
export type LockOn = z.infer<typeof lockOn>;
export type LockSensor = z.infer<typeof lockSensor>;
export type LaunchRefusal = z.infer<typeof launchRefusal>;
export type SensorTrack = z.infer<typeof sensorTrack>;
export type RadarWarning = z.infer<typeof radarWarning>;
export type MissileWarning = z.infer<typeof missileWarning>;
export type Side = z.infer<typeof side>;
export type SeenJet = z.infer<typeof seenJet>;
export type OtherJet = z.infer<typeof otherJet>;
export type MissileKind = z.infer<typeof missileKind>;

export {
  type Drill,
  DRILLS,
  type LessonProgress,
  type Skill,
  SKILLS,
} from "./lessonMessages";
export type { Loadout, PilotMessage, RoomTerms } from "./pilotMessages";

/** Reads a message, or null if it is none a page of this age knows. */
export const readMessage = (text: string): ServerMessage | null => {
  try {
    const read = z.safeParse(message, JSON.parse(text));

    return read.success ? read.data : null;
  } catch {
    return null;
  }
};
