import { Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import { secondsToTurnBack } from "../combat/edge";
import type { SensorTrack, View } from "../net/messages";

const FEET = 3.280_84;
const LOW_FEET = 300;
const LOW_SECONDS = 6;

/** What each sensor aboard is called on the display. */
const SENSOR_WORDS = {
  radar: "RDR",
  infrared: "IR",
  das: "DAS",
  eyes: "EYE",
} as const;

/** The jet that the display marks, as far as the sensors know it. */
export type Target = {
  /** The way to it, from the visitor's jet: metres long only if ranged */
  readonly towards: Vector3;
  /** Of its movement, what the visitor's jet does not share. Null unranged */
  readonly drift: Vector3 | null;
  /** Null while nothing tells how far it is */
  meters: number | null;
  /** How fast that shrinks, metres a second */
  closing: number | null;
  /** Which sensors have it: each missile needs its own for a lock */
  sensors: { radar: boolean; infrared: boolean };
  /** Those sensors, in words */
  words: string;
  /** Since any sensor had it: where it is now is then a guess */
  ageSeconds: number;
};

export type Warning = { words: string; isUrgent: boolean };

/** All that the display tells of others. */
export type Situation = {
  target: Target | null;
  /** The ways to the missiles that come for the visitor */
  readonly threats: Vector3[];
  /** And to the visitor's own, while they are guided */
  readonly guided: Vector3[];
  /** What would kill the pilot first, and nothing else */
  warning: Warning | null;
};

/** A jet that is seen now, where the picture draws it. */
const seen = ({ own, foe, toFoe }: Combat, isRanged: boolean) => {
  if (!isRanged) {
    return { towards: toFoe, drift: null, meters: null, closing: null };
  }

  const meters = toFoe.length();
  const drift = new Vector3().subVectors(foe.velocity, own.velocity);

  return {
    towards: toFoe,
    drift,
    meters,
    closing: -drift.dot(toFoe) / (meters || 1),
  };
};

/** One that is only remembered, where the sensors last had it flying. */
const remembered = ({ direction, rangeMeters, closingSpeed }: SensorTrack) => ({
  towards: new Vector3().fromArray(direction).multiplyScalar(rangeMeters ?? 1),
  drift: null,
  meters: rangeMeters,
  closing: closingSpeed,
});

/** A server from before there were sensors says only what is seen. */
const targetUntold = (combat: Combat, view: View): Target | null => {
  if (!view.foe || view.sensors.radar.rangeMeters > 0) return null;

  const { radar, infrared } = view.foe.seenBy;

  return {
    ...seen(combat, true),
    sensors: { radar, infrared },
    words: "",
    ageSeconds: 0,
  };
};

const targetOf = (combat: Combat, view: View): Target | null => {
  // A fight is one jet against another: there is one track at most
  const [track] = view.sensors.tracks;

  if (!track) return targetUntold(combat, view);

  const { sources, rangeMeters, ageSeconds } = track;

  return {
    ...(view.foe ? seen(combat, rangeMeters !== null) : remembered(track)),
    sensors: {
      radar: sources.includes("radar"),
      infrared: sources.includes("infrared"),
    },
    words: sources.map((source) => SENSOR_WORDS[source]).join(" "),
    ageSeconds,
  };
};

/** The missiles that come: those in sight, and those the cameras point to. */
const threatsOf = ({ own, missiles }: Combat, view: View): Vector3[] => {
  const threats: Vector3[] = [];

  for (const { follower, isYours } of missiles.values()) {
    if (isYours) continue;

    threats.push(new Vector3().subVectors(follower.position, own.position));
  }
  for (const { id, direction } of view.sensors.missileWarnings) {
    if (!missiles.has(id)) threats.push(new Vector3().fromArray(direction));
  }

  return threats;
};

/** What would kill the pilot first. Only that one is said. */
const warningOf = (
  { own }: Combat,
  view: View,
  isMissileComing: boolean,
): Warning | null => {
  if (view.phase !== "live") return null;

  const { position, velocity } = own;
  const secondsToSea = velocity.y < 0 ? position.y / -velocity.y : Infinity;
  const secondsLeft = secondsToTurnBack(view);

  if (isMissileComing) return { words: "MISSILE", isUrgent: true };
  if (secondsToSea < LOW_SECONDS || position.y * FEET < LOW_FEET) {
    return { words: "PULL UP", isUrgent: true };
  }
  if (secondsLeft !== null) {
    return { words: `TURN BACK ${secondsLeft}`, isUrgent: true };
  }

  return view.you.isTracked ? { words: "TRACKED", isUrgent: false } : null;
};

/** Whether the display says something that will not wait. */
export const isUrgentlyWarned = (combat: Combat): boolean => {
  const { view } = combat;

  if (!view) return false;

  const isMissileComing = threatsOf(combat, view).length > 0;

  return warningOf(combat, view, isMissileComing)?.isUrgent === true;
};

/**
 * Reads what the display shows of others. It is the only place that knows where
 * that comes from, and it makes up no range that the sensors do not have.
 */
export const readSituation = (combat: Combat, view: View): Situation => {
  const { own, missiles } = combat;
  const threats = threatsOf(combat, view);
  const guided: Vector3[] = [];

  for (const { follower, isYours, isGuided } of missiles.values()) {
    if (isYours && isGuided === true) {
      guided.push(new Vector3().subVectors(follower.position, own.position));
    }
  }

  return {
    target: targetOf(combat, view),
    threats,
    guided,
    warning: warningOf(combat, view, threats.length > 0),
  };
};
