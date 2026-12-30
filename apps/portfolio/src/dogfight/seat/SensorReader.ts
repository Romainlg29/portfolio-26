import { MathUtils, Quaternion, Vector3 } from "three";
import {
  type Contact,
  type Emitter,
  type Sighting,
  type Track,
  trackOf,
} from "@/jet/sensors";
import type { SeenAirfield } from "@/jet/cockpit/seat";
import type { Combat } from "../combat/Combat";
import { type SensorTrack, SIDES } from "../net/messages";

type Who = Pick<Contact, "id" | "kind" | "allegiance">;
type Heard = Pick<Sighting, "seenBy" | "ageSeconds" | "isBurning">;

type Flying = { readonly position: Vector3; readonly velocity: Vector3 };

const UP = new Vector3(0, 1, 0);
/** Missiles count on from the jets' own numbers. */
const FIRST_MISSILE = SIDES.length;

/** A turn as a compass has it, 0 to 360. */
export const onCompass = (degrees: number): number =>
  ((degrees % 360) + 360) % 360;

/** From the nose, to the right, -180 to 180. */
const offNose = (degrees: number): number => onCompass(degrees + 180) - 180;

/** Where a way goes on the compass: north is the world's -z. */
const headingOf = ({ x, z }: Vector3): number =>
  onCompass(MathUtils.radToDeg(Math.atan2(x, -z)));

const numbered = (count: number): string => `${count}`.padStart(2, "0");

const fighter = ({ id }: SensorTrack): Who => ({
  id: numbered(id),
  kind: "fighter",
  allegiance: "hostile",
});

const wingman = (id: number): Who => ({
  id: numbered(id),
  kind: "fighter",
  allegiance: "friendly",
});

const missile = (id: number, isYours: boolean): Who => ({
  id: numbered(id + FIRST_MISSILE),
  kind: "missile",
  allegiance: isYours ? "friendly" : "hostile",
});

const seenByOf = ({ sources }: SensorTrack): Track["seenBy"] =>
  Object.fromEntries(sources.map((source) => [source, true]));

/**
 * A fight's sensors as the cockpit shows them: from the jet, its nose ahead.
 * What has no range is told apart, for none to be made up.
 */
export class SensorReader {
  protected readonly _combat: Combat;
  protected readonly _headingDegrees: () => number;
  protected readonly _turn = new Quaternion();
  protected readonly _away = new Vector3();
  protected readonly _velocity = new Vector3();

  constructor(combat: Combat, headingDegrees: () => number) {
    this._combat = combat;
    this._headingDegrees = headingDegrees;
  }

  /** The nearest first. */
  tracks(): readonly Track[] {
    const { view, missiles } = this._combat;
    const tracks = this._enemies();
    const comes = new Set(
      view?.sensors.missileWarnings.map((warning) => warning.id),
    );

    for (const { id, isFriend } of view?.others ?? []) {
      const friend = isFriend ? this._combat.others.seen.get(id) : undefined;

      // They tell each other where they are
      if (friend) tracks.push(this._told(wingman(id), friend, { link: true }));
    }
    for (const [id, { follower, isYours }] of missiles) {
      // One that has passed is no longer anything to warn of
      if (!isYours && !comes.has(id)) continue;

      tracks.push(
        this._told(missile(id, isYours), follower, {
          das: !isYours,
          link: isYours,
        }),
      );
    }

    return tracks.toSorted((one, other) => one.rangeMeters - other.rangeMeters);
  }

  /** No sensor has them: they are on the map. */
  airfields(): readonly SeenAirfield[] {
    const { own, approach } = this._combat;
    const heading = this._headingDegrees();

    return approach.airfields.map(({ name, ends: [one, other] }) => {
      this._away.set(
        (one.east + other.east) / 2 - own.position.x,
        0,
        (one.south + other.south) / 2 - own.position.z,
      );

      const bearingDegrees = offNose(headingOf(this._away) - heading);
      const rangeMeters = this._away.length();

      this._away.set(other.east - one.east, 0, other.south - one.south);

      return {
        name,
        bearingDegrees,
        rangeMeters,
        runwayDegrees: offNose(headingOf(this._away) - heading),
      };
    });
  }

  sightings(): readonly Sighting[] {
    const { view, missiles } = this._combat;

    if (!view) return [];

    const { tracks, missileWarnings } = view.sensors;

    return [
      ...missileWarnings
        // One that is near enough to have a place is a track
        .filter(({ id }) => !missiles.has(id))
        .map(({ id, direction, isBurning }) =>
          this._sighting(missile(id, false), direction, {
            seenBy: { das: true },
            ageSeconds: 0,
            isBurning,
          }),
        ),
      ...tracks
        .filter(({ rangeMeters }) => rangeMeters === null)
        .map((track) =>
          this._sighting(fighter(track), track.direction, {
            seenBy: seenByOf(track),
            ageSeconds: track.ageSeconds,
            isBurning: false,
          }),
        ),
    ];
  }

  emitters(): readonly Emitter[] {
    const heading = this._headingDegrees();

    return (this._combat.view?.sensors.radarWarnings ?? []).map(
      ({ kind, bearingRadians, strength }) => ({
        use: kind,
        bearingDegrees: offNose(MathUtils.radToDeg(bearingRadians) - heading),
        strength,
      }),
    );
  }

  lockedId(): string | null {
    const sensors = this._combat.view?.sensors;
    const id = sensors?.selectedTrackId ?? null;

    return sensors?.radar.mode === "track" && id !== null ? numbered(id) : null;
  }

  /** The track of whom the pilot goes for. */
  targetId(): string | null {
    const id = this._combat.view?.sensors.targetId ?? null;

    return id === null ? null : numbered(id);
  }

  /** The place in `SIDES` of the jet that a track is of, or null for others. */
  jetOf(trackId: string): number | null {
    const tracks = this._combat.view?.sensors.tracks ?? [];

    return tracks.find(({ id }) => numbered(id) === trackId)?.id ?? null;
  }

  protected _sighting(
    who: Who,
    direction: readonly [number, number, number],
    heard: Heard,
  ): Sighting {
    const { x, y, z } = this._away.fromArray(direction);

    return {
      ...who,
      ...heard,
      bearingDegrees: offNose(headingOf(this._away) - this._headingDegrees()),
      elevationDegrees: MathUtils.radToDeg(Math.atan2(y, Math.hypot(x, z))),
    };
  }

  /** What the sensors have the range of. */
  protected _enemies(): Track[] {
    const { view } = this._combat;
    const tracks: Track[] = [];

    for (const track of view?.sensors.tracks ?? []) {
      const { rangeMeters, velocity, direction, ageSeconds } = track;

      if (rangeMeters === null) continue;

      this._away.fromArray(direction).multiplyScalar(rangeMeters);
      this._velocity.fromArray(velocity ?? [0, 0, 0]);
      tracks.push({
        ...this._track(fighter(track), seenByOf(track)),
        closureMetersPerSecond: track.closingSpeed ?? 0,
        ageSeconds,
      });
    }

    return tracks;
  }

  /** One whose place is known, and not only what a sensor has of it. */
  protected _told(
    who: Who,
    { position, velocity }: Flying,
    seenBy: Track["seenBy"],
  ): Track {
    const { own } = this._combat;

    this._away.subVectors(position, own.position);
    this._velocity.copy(velocity);

    const away = Math.max(this._away.length(), 1);
    const closure =
      (own.velocity.dot(this._away) - velocity.dot(this._away)) / away;

    return { ...this._track(who, seenBy), closureMetersPerSecond: closure };
  }

  /** What is away from the jet, and flies, as was last put aside. */
  protected _track(who: Who, seenBy: Track["seenBy"]): Track {
    const heading = this._headingDegrees();
    const { x, y, z } = this._away.applyQuaternion(
      this._turn.setFromAxisAngle(UP, MathUtils.degToRad(heading)),
    );

    return trackOf(
      {
        ...who,
        eastMeters: x,
        northMeters: -z,
        altitudeMeters: y,
        headingDegrees: onCompass(headingOf(this._velocity) - heading),
        metersPerSecond: this._velocity.length(),
      },
      seenBy,
    );
  }
}
