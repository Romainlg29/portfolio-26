import { type AirPicture, type Contact, traitsOf } from "./contacts";

/** What sees a track: the jet's own three, and what its wingmen tell. */
export type SensorName = "radar" | "infrared" | "warning" | "link";

export const SENSORS: readonly {
  name: SensorName;
  letter: string;
  spoken: string;
}[] = [
  { name: "radar", letter: "R", spoken: "radar" },
  { name: "infrared", letter: "I", spoken: "infrared" },
  { name: "warning", letter: "W", spoken: "warning receiver" },
  { name: "link", letter: "L", spoken: "data link" },
];

/** A contact as the jet's sensors have it, from the jet. */
export type Track = Contact & {
  /** Off the nose, to the right, -180 to 180 */
  bearingDegrees: number;
  elevationDegrees: number;
  rangeMeters: number;
  /** How fast it comes nearer */
  closureMetersPerSecond: number;
  seenBy: Readonly<Record<SensorName, boolean>>;
};

/** How far off the nose the radar's face is swept, each way. */
export const RADAR_REACH_DEGREES = 60;
export const INFRARED_REACH_DEGREES = 75;
/** A wingman tells of what is this near to them. */
const LINK_METERS = 45_000;

const DEGREES = 180 / Math.PI;

const locate = (contact: Contact) => {
  const { eastMeters, northMeters, altitudeMeters } = contact;
  const groundMeters = Math.hypot(eastMeters, northMeters);
  const rangeMeters = Math.hypot(groundMeters, altitudeMeters);
  const heading = contact.headingDegrees / DEGREES;
  const outward =
    rangeMeters === 0
      ? 0
      : (eastMeters * Math.sin(heading) + northMeters * Math.cos(heading)) /
        rangeMeters;

  return {
    bearingDegrees: Math.atan2(eastMeters, northMeters) * DEGREES,
    elevationDegrees: Math.atan2(altitudeMeters, groundMeters) * DEGREES,
    rangeMeters,
    closureMetersPerSecond: -contact.metersPerSecond * outward,
  };
};

const UNSEEN = {
  radar: false,
  infrared: false,
  warning: false,
  link: false,
} as const;

/** A contact as a track, with who has it. */
export const trackOf = (contact: Contact, seenBy: Track["seenBy"]): Track => ({
  ...contact,
  ...locate(contact),
  seenBy,
});

const isToldBy = (friend: Contact, contact: Contact): boolean =>
  friend.allegiance === "friendly" &&
  Math.hypot(
    friend.eastMeters - contact.eastMeters,
    friend.northMeters - contact.northMeters,
  ) < LINK_METERS;

/**
 * What the sensors make of the contacts: each with who sees it, the nearest
 * first, and none that nobody does.
 */
export const observe = (
  contacts: readonly Contact[],
  isRadarOn: boolean,
): readonly Track[] =>
  contacts
    .map((contact): Track => {
      const track = trackOf(contact, UNSEEN);
      const traits = traitsOf(contact.kind);
      const offNose = Math.abs(track.bearingDegrees);

      return {
        ...track,
        seenBy: {
          radar:
            isRadarOn &&
            offNose <= RADAR_REACH_DEGREES &&
            track.rangeMeters <= traits.radarMeters,
          infrared:
            offNose <= INFRARED_REACH_DEGREES &&
            track.rangeMeters <= traits.infraredMeters,
          warning: contact.allegiance === "hostile" && traits.emitter !== null,
          link: contacts.some((friend) => isToldBy(friend, contact)),
        },
      };
    })
    .filter(({ seenBy }) => SENSORS.some(({ name }) => seenBy[name]))
    .toSorted((left, right) => left.rangeMeters - right.rangeMeters);

/** Reads a picture through the sensors at a time. */
export const tracksAt = (
  picture: AirPicture,
  seconds: number,
  isRadarOn: boolean,
): readonly Track[] => observe(picture.contactsAt(seconds), isRadarOn);

export type MissileWarning = {
  track: Track;
  secondsLeft: number;
  /** Which way to turn, to put it on the beam */
  turn: "left" | "right";
};

/** The missile that will be here first, or null while none comes. */
export const missileWarning = (
  tracks: readonly Track[],
): MissileWarning | null => {
  const [first] = tracks
    .filter(
      ({ kind, allegiance, closureMetersPerSecond: closure }) =>
        kind === "missile" && allegiance === "hostile" && closure > 0,
    )
    .map((track) => ({
      track,
      secondsLeft: track.rangeMeters / track.closureMetersPerSecond,
      turn: track.bearingDegrees > 0 ? ("left" as const) : ("right" as const),
    }))
    .toSorted((left, right) => left.secondsLeft - right.secondsLeft);

  return first ?? null;
};
