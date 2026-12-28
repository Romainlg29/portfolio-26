import { Euler, MathUtils } from "three";
import type {
  Arms,
  FlightCaution,
  Flown,
  FlyingSeat,
  HelmetSetting,
  RadarMode,
  SeatAction,
} from "@/jet/cockpit/seat";
import type { Emitter, Sighting, Track } from "@/jet/sensors";
import type { Combat } from "../combat/Combat";
import { secondsToTurnBack } from "../combat/edge";
import { cautionsAboard } from "../hud/cautions";
import { toggleHelmet, useHelmet } from "../hud/useHelmet";
import { isInVr } from "../vr/useVr";
import { onCompass, SensorReader } from "./SensorReader";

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
  toggleLimiter: "toggleLimiter",
} as const;

const isHelmetSetting = (action: SeatAction): action is HelmetSetting =>
  action === "helmetMarks" || action === "seeThrough" || action === "nightView";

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
  protected readonly _sensors: SensorReader;

  constructor(combat: Combat) {
    this._combat = combat;
    this._sensors = new SensorReader(
      combat,
      () => this.readFlown().headingDegrees,
    );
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

  readonly readTracks = (): readonly Track[] => this._sensors.tracks();

  readonly readSightings = (): readonly Sighting[] => this._sensors.sightings();

  readonly readEmitters = (): readonly Emitter[] => this._sensors.emitters();

  readonly readLockedId = (): string | null => this._sensors.lockedId();

  readonly readRadarReach = (): number =>
    MathUtils.radToDeg(this._combat.view?.sensors.radar.reachRadians ?? 0);

  readonly readArms = (): Readonly<Arms> => {
    const you = this._combat.view?.you;

    return you
      ? {
          stores: you.stores,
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

    if (isHelmetSetting(action)) {
      // A headset has no night view to show
      if (action !== "nightView" || !isInVr()) toggleHelmet(action);
    } else if (action === "fire") combat.input.fireBurst();
    else if (action === "giveUp") combat.giveUp();
    else combat.act(COMBAT_ACTIONS[action]);
  };

  readonly readHelmet = (): Readonly<Record<HelmetSetting, boolean>> => {
    const { isMarking, isSeeThrough, isNightView } = useHelmet.getState();

    return {
      helmetMarks: isMarking,
      seeThrough: isSeeThrough,
      nightView: isNightView && !isInVr(),
    };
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

  readonly readFuelKilograms = (): number => this._combat.own.fuelKilograms;

  readonly readFullFuelKilograms = (): number => this._combat.fullFuelKilograms;

  readonly readIsLimiterOff = (): boolean =>
    this._combat.input.controls.isLimiterOff;

  readonly readSecondsToTurnBack = (): number | null => {
    const { view } = this._combat;

    return view ? secondsToTurnBack(view) : null;
  };

  readonly readCautions = (): readonly FlightCaution[] => {
    const { view } = this._combat;

    return view ? cautionsAboard(view) : [];
  };
}
