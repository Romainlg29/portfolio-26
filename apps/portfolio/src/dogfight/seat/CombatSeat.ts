import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import { readAssignment } from "@/jet/hardpoints";
import type {
  Arms,
  FlightCaution,
  Flown,
  FlyingSeat,
  RadarMode,
  SeatAction,
} from "@/jet/cockpit/seat";
import { type Contact, type Track, trackOf } from "@/jet/sensors";
import type { Combat } from "../combat/Combat";
import { cautionsAboard } from "../hud/cautions";

type Mover = { readonly position: Vector3; readonly velocity: Vector3 };

const UP = new Vector3(0, 1, 0);
const FOE_ID = "01";
/** Missiles count on from the jet's own number. */
const FIRST_MISSILE = 2;
const NO_ARMS: Arms = {
  stores: {},
  weapon: "aam_short_range",
  rounds: 0,
  flares: 0,
  chaff: 0,
  lockShare: 0,
  isBayOpen: false,
};

/** What the fight calls what the cockpit asks for. */
const COMBAT_ACTIONS = {
  launch: "launch",
  nextWeapon: "switchWeapon",
  releaseFlares: "releaseDecoy",
  releaseChaff: "releaseChaff",
  switchRadar: "switchRadar",
} as const;

/** A turn as a compass has it, 0 to 360. */
const onCompass = (degrees: number): number => ((degrees % 360) + 360) % 360;

/** Where a way goes on the compass: north is the world's -z. */
const headingOf = ({ x, z }: Vector3): number =>
  onCompass(MathUtils.radToDeg(Math.atan2(x, -z)));

/** The cockpit's word of a fight: how its jet flies, and who is round it. */
export class CombatSeat implements FlyingSeat {
  protected readonly _combat: Combat;
  protected readonly _flown: Flown = {
    pitchDegrees: 0,
    bankDegrees: 0,
    headingDegrees: 0,
    metersPerSecond: 0,
    altitudeMeters: 0,
  };
  protected readonly _angles = new Euler(0, 0, 0, "YXZ");
  protected readonly _turn = new Quaternion();
  protected readonly _away = new Vector3();
  protected readonly _nearing = new Vector3();

  constructor(combat: Combat) {
    this._combat = combat;
  }

  readonly readFlown = (): Readonly<Flown> => {
    const { attitude, velocity, position } = this._combat.own;
    const { x, y, z } = this._angles.setFromQuaternion(attitude);

    this._flown.pitchDegrees = MathUtils.radToDeg(x);
    this._flown.bankDegrees = -MathUtils.radToDeg(z);
    this._flown.headingDegrees = onCompass(-MathUtils.radToDeg(y));
    this._flown.metersPerSecond = velocity.length();
    this._flown.altitudeMeters = position.y;

    return this._flown;
  };

  readonly readTracks = (): readonly Track[] => {
    const { view, foe, missiles } = this._combat;
    const tracks: Track[] = [];

    if (view?.foe) {
      const { radar, infrared } = view.foe.seenBy;

      tracks.push(
        this._track(
          foe,
          { id: FOE_ID, kind: "fighter", allegiance: "hostile" },
          {
            radar,
            infrared,
            warning: view.you.isTracked,
            link: false,
          },
        ),
      );
    }
    for (const [id, { follower, isYours }] of missiles) {
      tracks.push(
        this._track(
          follower,
          {
            id: `${id + FIRST_MISSILE}`.padStart(2, "0"),
            kind: "missile",
            allegiance: isYours ? "friendly" : "hostile",
          },
          { radar: false, infrared: true, warning: !isYours, link: isYours },
        ),
      );
    }

    return tracks.toSorted((one, other) => one.rangeMeters - other.rangeMeters);
  };

  readonly readArms = (): Readonly<Arms> => {
    const you = this._combat.view?.you;

    return you
      ? {
          stores: readAssignment(you.stores),
          weapon: you.weapon,
          rounds: you.rounds,
          flares: you.decoys,
          chaff: you.chaff,
          lockShare: you.lock,
          isBayOpen: you.isBayOpen,
        }
      : NO_ARMS;
  };

  readonly readRadar = (): RadarMode =>
    this._combat.view?.sensors.radar.mode ?? "off";

  readonly act = (action: SeatAction): void => {
    const combat = this._combat;

    if (action === "fire") combat.input.fireBurst();
    else if (action === "giveUp") combat.giveUp();
    else combat.act(COMBAT_ACTIONS[action]);
  };

  readonly moveLever = (throttle: number): void =>
    this._combat.input.moveLever(throttle);

  readonly arm = (isArmed: boolean): void => {
    this._combat.input.isSafe = !isArmed;
  };

  readonly toggleBrake = (): boolean => {
    const { input } = this._combat;

    input.isBrakeOut = !input.isBrakeOut;

    return input.isBrakeOut;
  };

  readonly readCautions = (): readonly FlightCaution[] => {
    const { view } = this._combat;

    return view ? cautionsAboard(view) : [];
  };

  /** Something out there as the sensors tell of it: from the jet, its nose up. */
  protected _track(
    { position, velocity }: Mover,
    who: Pick<Contact, "id" | "kind" | "allegiance">,
    seenBy: Track["seenBy"],
  ): Track {
    const { own } = this._combat;
    const { headingDegrees } = this.readFlown();
    const away = this._away.subVectors(position, own.position);
    const nearing = this._nearing.subVectors(own.velocity, velocity);
    const closure = nearing.dot(away) / Math.max(away.length(), 1);
    const turn = MathUtils.degToRad(headingDegrees);

    away.applyQuaternion(this._turn.setFromAxisAngle(UP, turn));

    return {
      ...trackOf(
        {
          ...who,
          eastMeters: away.x,
          northMeters: -away.z,
          altitudeMeters: away.y,
          headingDegrees: onCompass(headingOf(velocity) - headingDegrees),
          metersPerSecond: velocity.length(),
        },
        seenBy,
      ),
      closureMetersPerSecond: closure,
    };
  }
}
