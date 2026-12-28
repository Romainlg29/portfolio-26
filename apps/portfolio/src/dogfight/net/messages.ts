import * as z from "zod/mini";
import { FIRES, LEAKS, NO_DAMAGE, SYSTEMS, WHOLE } from "../combat/parts";

/** What the combat server and a page say to each other: `crates/README.md`. */

const vector = z.tuple([z.number(), z.number(), z.number()]);

const motion = {
  position: vector,
  velocity: vector,
  attitude: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  throttle: z.number(),
};

const missileKind = z.enum(["aam_long_range", "aam_short_range"]);
const side = z.enum(["one", "two"]);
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

const ownJet = z.object({
  ...motion,
  /** Nose up, right wing down and nose right, radians a second */
  rates: vector,
  loadFactor: z.number(),
  angleOfAttackRadians: z.number(),
  /** The number of the last controls that went into it */
  acknowledged: z.number(),
  health: z.number(),
  airframe,
  damage,
  /** What is left in its tanks. An older server does not tell */
  fuelKilograms: z.optional(z.number()),
  rounds: z.number(),
  decoys: z.number(),
  stores: z.record(z.string(), z.string()),
  weapon: missileKind,
  isBayOpen: z._default(z.boolean(), false),
  lock: z.number(),
  isFiring: z.boolean(),
  isTracked: z.boolean(),
  secondsOutside: z.number(),
});

const seenJet = z.object({
  ...motion,
  health: z.number(),
  airframe,
  damage,
  isFiring: z.boolean(),
  isBayOpen: z.boolean(),
  wingStores: z.record(z.string(), z.string()),
  seenBy: z.object({
    eyes: z.boolean(),
    radar: z.boolean(),
    infrared: z.boolean(),
  }),
});

const seenMissile = z.object({
  id: z.number(),
  kind: missileKind,
  isYours: z.boolean(),
  isGuided: z.nullable(z.boolean()),
  isBurning: z.boolean(),
  position: vector,
  velocity: vector,
});

const view = {
  step: z.number(),
  phase: z.enum(["waiting", "countdown", "live", "over"]),
  seconds: z.number(),
  /** Until anybody may fire at the latest. Null once they may */
  isFireHeld: z.optional(z.boolean()),
  /** From a server that still holds fire by a clock, in place of the above */
  holdSeconds: z.optional(z.nullable(z.number())),
  you: ownJet,
  foe: z.nullable(seenJet),
  missiles: z.array(seenMissile),
};

const event = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("launched"),
    by: side,
    missile: z.number(),
    weapon,
  }),
  z.object({ type: z.literal("decoyReleased"), by: side }),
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
]);

const pilot = z.object({
  callsign: z.string(),
  rating: z.number(),
  deviation: z.number(),
  wins: z.number(),
  draws: z.number(),
  losses: z.number(),
});

const mode = z.enum(["ranked", "friendly", "training"]);
const refusal = z.enum([
  "unclear",
  "badLoadout",
  "alreadyFighting",
  "noSuchCode",
  "tooMany",
  "takenOver",
  "unavailable",
]);

/** How often to be told of who looks for a fight, at most. */
const frequency = z.enum(["eachTime", "hourly", "daily"]);

const message = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("welcome"),
    pilot,
    /** Only for a new pilot */
    token: z.nullable(z.string()),
    /** Lets the server send this browser notices. An older one has none */
    pushKey: z.optional(z.string()),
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
  z.object({
    type: z.literal("matched"),
    fight: z.number(),
    mode,
    side,
    opponent: z.object({
      callsign: z.string(),
      rating: z.nullable(z.number()),
    }),
    isResumed: z.boolean(),
    /** Flown to get skill: no clock, and what is down is followed by the next */
    isPlayground: z.optional(z.boolean()),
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
  }),
  z.object({ type: z.literal("refused"), reason: refusal }),
  z.object({ type: z.literal("closing") }),
]);

/** What a training fight in the page tells of itself. */
export const trainingReport = z.object({
  view: z.object(view),
  events: z.array(event),
  end: z.nullable(z.object({ winner: z.nullable(side), ending })),
});

export type ServerMessage = z.infer<typeof message>;
export type View = Extract<ServerMessage, { type: "view" }>;
export type Matched = Extract<ServerMessage, { type: "matched" }>;
export type Ended = Extract<ServerMessage, { type: "ended" }>;
export type Motion = Pick<View["you"], keyof typeof motion>;
export type SeenMissile = z.infer<typeof seenMissile>;
export type FightEvent = z.infer<typeof event>;
export type Pilot = z.infer<typeof pilot>;
export type Refusal = z.infer<typeof refusal>;
export type Mode = z.infer<typeof mode>;
export type Frequency = z.infer<typeof frequency>;
export type Side = z.infer<typeof side>;
export type SeenJet = z.infer<typeof seenJet>;
export type MissileKind = z.infer<typeof missileKind>;
export type Skill = "rookie" | "veteran" | "ace";
/** What there is to do in the playground: nothing but flying, or a target. */
export type Drill = "free" | "drones" | "bandit";

/** What hangs on the jet, as the site keeps it. */
export type Loadout = {
  assignment: Readonly<Record<string, string>>;
  arePylonsFitted: boolean;
};

/** What a page asks for, and what its pilot does. */
export type PilotMessage =
  | { type: "hello"; token: string | null }
  | { type: "queue"; loadout: Loadout }
  | { type: "train"; skill: Skill; loadout: Loadout }
  | { type: "playground"; drill: Drill; loadout: Loadout }
  | { type: "host"; loadout: Loadout }
  | { type: "join"; code: string; loadout: Loadout }
  | { type: "subscribe"; endpoint: string; frequency?: Frequency }
  | { type: "unsubscribe"; endpoint: string }
  | {
      type: "controls";
      number: number;
      pitch: number;
      roll: number;
      yaw: number;
      throttle: number;
      airbrake: number;
      isFiring: boolean;
    }
  | {
      type:
        | "cancel"
        | "ready"
        | "switchWeapon"
        | "launch"
        | "releaseDecoy"
        | "leave"
        | "rename"
        | "here";
    };

/** Reads a message, or null if it is none a page of this age knows. */
export const readMessage = (text: string): ServerMessage | null => {
  try {
    const read = z.safeParse(message, JSON.parse(text));

    return read.success ? read.data : null;
  } catch {
    return null;
  }
};
