import { Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import { secondsToTurnBack } from "../combat/edge";
import { trackOfTarget } from "../combat/TargetChoice";
import type { Follower } from "../flight/Follower";
import type { SensorTrack, View } from "../net/messages";

const FEET = 3.280_84;
const LOW_FEET = 300;
const LOW_SECONDS = 6;

/** What each sensor aboard is called on the display. */
const SENSOR_WORDS = {
  radar: "RDR",
  infrared: "IRST",
  das: "DAS",
  eyes: "TALLY",
} as const;

/** The jet that the display marks, as far as the sensors know it. */
export type Target = {
  /** Its place in `SIDES`, or null from a server that has no tracks */
  readonly id: number | null;
  /** The way to it, from the visitor's jet: metres long only if ranged */
  readonly towards: Vector3;
  /** Of its movement, what the visitor's jet does not share. Null unranged */
  readonly drift: Vector3 | null;
  /** How its velocity changes. Null unranged */
  readonly acceleration: Readonly<Vector3> | null;
  /** Null while nothing tells how far it is */
  meters: number | null;
  /** How fast that shrinks, metres a second */
  closing: number | null;
  /** Which sensors have it: each missile needs its own for a lock */
  sensors: { radar: boolean; infrared: boolean; das: boolean };
  /** Those sensors, in words */
  words: string;
  /** Since any sensor had it: where it is now is then a guess */
  ageSeconds: number;
};

export type Warning = { words: string; isUrgent: boolean };

/** All that the display tells of others. */
export type Situation = {
  target: Target | null;
  /** The jets that the pilot could go for instead */
  readonly others: readonly Target[];
  /** The ways to the missiles that come for the visitor */
  readonly threats: Vector3[];
  /** And to the visitor's own, while they are guided */
  readonly guided: Vector3[];
  /** What would kill the pilot first, and nothing else */
  warning: Warning | null;
};

/** A jet that is seen now, where the picture draws it. */
const seen = (
  { own }: Combat,
  {
    position,
    velocity,
    acceleration,
  }: Pick<Follower, "position" | "velocity" | "acceleration">,
) => {
  const towards = new Vector3().subVectors(position, own.position);
  const meters = towards.length();
  const drift = new Vector3().subVectors(velocity, own.velocity);

  return {
    towards,
    drift,
    acceleration,
    meters,
    closing: -drift.dot(towards) / (meters || 1),
  };
};

/** One that is only remembered, where the sensors last had it flying. */
const remembered = ({ direction, rangeMeters, closingSpeed }: SensorTrack) => ({
  towards: new Vector3().fromArray(direction).multiplyScalar(rangeMeters ?? 1),
  drift: null,
  acceleration: null,
  meters: rangeMeters,
  closing: closingSpeed,
});

/** A server from before there were sensors says only what is seen. */
const targetUntold = (combat: Combat, view: View): Target | null => {
  if (!view.foe || view.sensors.radar.rangeMeters > 0) return null;

  const { radar, infrared, das } = view.foe.seenBy;

  return {
    ...seen(combat, combat.foe),
    id: null,
    sensors: { radar, infrared, das },
    words: "",
    ageSeconds: 0,
  };
};

const targetFrom = (combat: Combat, track: SensorTrack): Target => {
  const { id, sources, rangeMeters, ageSeconds } = track;
  const jet = rangeMeters === null ? undefined : combat.others.seen.get(id);

  return {
    ...(jet ? seen(combat, jet) : remembered(track)),
    id,
    sensors: {
      radar: sources.includes("radar"),
      infrared: sources.includes("infrared"),
      das: sources.includes("das"),
    },
    words: sources.map((source) => SENSOR_WORDS[source]).join(" "),
    ageSeconds,
  };
};

/** Whom a missile was launched at, also once the pilot goes for another jet. */
export const targetOfMissile = (
  combat: Combat,
  { sensors }: View,
  id: number,
): Target | null => {
  const track = sensors.tracks.find((each) => each.id === id);

  return track ? targetFrom(combat, track) : null;
};

/** The missiles that come: where they are, or else where the cameras point. */
const threatsOf = ({ own, missiles }: Combat, view: View): Vector3[] =>
  view.sensors.missileWarnings.map(({ id, direction }) => {
    const inSight = missiles.get(id);

    return inSight
      ? new Vector3().subVectors(inSight.follower.position, own.position)
      : new Vector3().fromArray(direction);
  });

/** What goes too fast. The wings come first: nobody flies on without them. */
const OVERSPEEDS = [
  ["airframe", "OVERSPEED"],
  ["gear", "GEAR OVERSPEED"],
  ["bay", "BAY OVERSPEED"],
] as const;

const overspeedOf = ({ you }: View): Warning | null => {
  const found = OVERSPEEDS.find(([part]) => you.overspeeds.includes(part));

  return found ? { words: found[1], isUrgent: true } : null;
};

/** What would kill the pilot first. Only that one is said. */
const warningOf = (
  { own, approach }: Combat,
  view: View,
  isMissileComing: boolean,
): Warning | null => {
  if (view.phase !== "live") return null;

  const { position, velocity } = own;
  const secondsToSea = velocity.y < 0 ? position.y / -velocity.y : Infinity;
  const secondsLeft = secondsToTurnBack(view);

  if (isMissileComing) return { words: "MISSILE", isUrgent: true };
  if (approach.isGearForgotten) return { words: "GEAR", isUrgent: true };
  if (approach.isLanding) {
    if (approach.isSinkingTooFast) {
      return { words: "SINK RATE", isUrgent: true };
    }
  } else if (
    !approach.isLeaving &&
    (secondsToSea < LOW_SECONDS || position.y * FEET < LOW_FEET)
  ) {
    return { words: "PULL UP", isUrgent: true };
  }

  const overspeed = overspeedOf(view);

  if (overspeed) return overspeed;
  if (secondsLeft !== null) {
    return { words: `TURN BACK ${secondsLeft}`, isUrgent: true };
  }

  return view.you.isTracked ? { words: "TRACKED", isUrgent: false } : null;
};

/** What the display warns of just now. */
export const readWarning = (combat: Combat): Warning | null => {
  const { view } = combat;

  return view
    ? warningOf(combat, view, threatsOf(combat, view).length > 0)
    : null;
};

/** Whether the display says something that will not wait. */
export const isUrgentlyWarned = (combat: Combat): boolean =>
  readWarning(combat)?.isUrgent === true;

/**
 * Reads what the display shows of others. It is the only place that knows where
 * that comes from, and it makes up no range that the sensors do not have.
 */
export const readSituation = (combat: Combat, view: View): Situation => {
  const { own, missiles } = combat;
  const threats = threatsOf(combat, view);
  const guided: Vector3[] = [];
  const track = trackOfTarget(view.sensors);

  for (const { follower, isYours, isGuided } of missiles.values()) {
    if (isYours && isGuided === true) {
      guided.push(new Vector3().subVectors(follower.position, own.position));
    }
  }

  return {
    target: track ? targetFrom(combat, track) : targetUntold(combat, view),
    others: view.sensors.tracks
      .filter((other) => other !== track)
      .map((other) => targetFrom(combat, other)),
    threats,
    guided,
    warning: warningOf(combat, view, threats.length > 0),
  };
};
