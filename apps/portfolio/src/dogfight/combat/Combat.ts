import { Vector3 } from "three";
import { readAirfields } from "../airfields/airfields";
import { Approach } from "../airfields/Approach";
import { type Ahead, Follower } from "../flight/Follower";
import { Autopilot } from "../flight/Autopilot";
import { OwnJet, STEP_SECONDS } from "../flight/OwnJet";
import type { Rules } from "../flight/Rules";
import type { JetAction, PilotInput } from "../input/PilotInput";
import { useControls } from "../input/useControls";
import type { HoldAction } from "../input/ways";
import type { Line } from "../net/Line";
import type {
  FightEvent,
  Loadout,
  Battle,
  Matched,
  PilotMessage,
  SeenMissile,
  Side,
  Sky,
  View,
} from "../net/messages";
import { FightTally } from "../stats/FightTally";
import { HeadLook } from "./HeadLook";
import { GunAid } from "./GunAid";
import { isFireHeld } from "./isFireHeld";
import { LaunchReach } from "./LaunchReach";
import { MissileWatch, type Watched } from "./MissileWatch";
import { INTERNAL_FUEL_KILOGRAMS } from "./startingFuel";
import { OtherJets } from "./OtherJets";
import { NO_DAMAGE, WHOLE } from "./parts";
import { seatOf, type Who } from "./seats";
import { ShownJets } from "./ShownJets";
import { Spectator } from "./Spectator";
import { TargetChoice } from "./TargetChoice";
import { nextAngle } from "./useSpectator";

/** A missile in the air, as it is shown. */
export type FlyingMissile = {
  readonly follower: Follower;
  readonly kind: SeenMissile["kind"];
  readonly isYours: boolean;
  isGuided: boolean | null;
  /** The jet it was launched at, where that is told */
  readonly target: number | null;
  /** Whether it leaves smoke */
  isBurning: boolean;
};

const look = new Vector3();

/** What takes a pilot who is lost on to the next jet to watch. */
const WATCHES_NEXT: ReadonlySet<JetAction | "switchRadar"> = new Set([
  "nextTarget",
  "nearestTarget",
  "launch",
  "switchWeapon",
]);
/** And what to the next way to see it. */
const FILMS_NEXT: ReadonlySet<JetAction | "switchRadar"> = new Set([
  "lookAtFoe",
  "centerLook",
  "watchMissile",
]);

type FightListener = (event: FightEvent, combat: Combat) => void;

type ControlsMessage = Extract<PilotMessage, { type: "controls" }>;

/**
 * One fight as the page has it: what the pilot does goes out, what the server
 * says comes in, and each frame says where everything is to be shown. It is
 * read by the scene, the head-up display and the sounds, which it does not know.
 */
export class Combat {
  readonly own: OwnJet;
  readonly others = new OtherJets();
  readonly missiles = new Map<number, FlyingMissile>();
  readonly head = new HeadLook();
  /** The missile that the picture follows, if it does */
  readonly missileWatch = new MissileWatch(this.missiles);
  /** From how far the chosen missile gets to the target */
  readonly launchReach: LaunchReach;
  /** The way to the nearest airfield */
  readonly approach: Approach;
  readonly input: PilotInput;
  /** From the visitor's jet to the one they go for */
  readonly toFoe = new Vector3();
  /** What is drawn of it from outside, each jet in its seat */
  readonly shown = Object.assign(new ShownJets(), { missiles: this.missiles });
  readonly spectator = new Spectator();
  side: Side = "one";
  arenaMeters = 0;
  isPlayground = false;
  /** Whether there are more than two in it */
  isAmongMany = false;
  /** Which kind of fight it is */
  battle: Battle = "dogfight";
  /** What it is fought in. The last one stays, until the next is told of */
  sky: Sky = "day";
  /** What its wind is worked out from, as `sky` */
  windSeed: number | null = null;
  /** The fuel the visitor's jet began with, its tanks too: a full gauge */
  fullFuelKilograms = INTERNAL_FUEL_KILOGRAMS.dogfight;
  /** Targets brought down in the playground */
  downed = 0;
  /** The last word of the server, or null before the first */
  view: View | null = null;

  protected readonly _rules: Rules;
  protected readonly _line: Line;
  protected readonly _listeners = new Set<FightListener>();
  protected readonly _message: ControlsMessage;
  protected _loadout: Loadout | null = null;
  /** What hangs there by the last word, or null before the first */
  protected _stores: string | null = null;
  protected _fight: number | null = null;
  /** What the fight has come to for the visitor so far */
  readonly tally = new FightTally();
  protected readonly _choice = new TargetChoice();
  /** Helps to aim the gun while its trigger is held */
  readonly gunAid = new GunAid();
  /** Holds heading and height while its switch is on */
  readonly autopilot = new Autopilot();
  protected _seconds = 0;
  /** Since the last word of the server */
  protected _untoldSeconds = 0;

  constructor(rules: Rules, line: Line, input: PilotInput) {
    this._rules = rules;
    this._line = line;
    this.own = new OwnJet(rules);
    this.input = input;
    this.launchReach = new LaunchReach(rules);
    this.approach = new Approach(readAirfields(rules), (x, z) =>
      rules.groundHeight(x, z),
    );
    this._message = { type: "controls", number: 0, ...input.controls };
  }

  /** The jet that the pilot goes for. It is another one once they choose so. */
  get foe(): Follower {
    return this.others.foe;
  }

  /** Whether no jet has any missile, and so nothing is told of them. */
  get isGunsOnly(): boolean {
    return this.battle === "guns";
  }

  /** Whether the visitor watches the others: lost, or never in it. */
  get isOut(): boolean {
    return (
      this._fight !== null &&
      (this.spectator.isApart || (this.view?.fallen ?? null) !== null)
    );
  }

  /** Where a jet is drawn: the one that is watched is in the visitor's seat. */
  seatOf(side: Side): Who {
    return this.spectator.seatNow(seatOf(side, this.side));
  }

  /** Whether rounds leave the visitor's jet, which the page knows ahead of any word. */
  get isGunFiring(): boolean {
    const { view, input, own } = this;

    return (
      view?.phase === "live" &&
      !own.isPilotOut &&
      !isFireHeld(view) &&
      input.controls.isFiring &&
      view.you.rounds > 0
    );
  }

  /** Calls back for each launch, hit and decoy. Returns how to stop. */
  onEvent(listener: FightListener): () => void {
    this._listeners.add(listener);

    return () => void this._listeners.delete(listener);
  }

  /** A fight begins, or goes on after the line was cut. */
  begin(matched: Matched, loadout: Loadout): void {
    const { fight, side, arenaMeters, isResumed } = matched;

    this._fight = fight;
    this._loadout = loadout;
    this._stores = null;
    this.side = side;
    this.arenaMeters = arenaMeters;
    this.isPlayground = matched.isPlayground === true;
    this.isAmongMany =
      matched.watching !== undefined || (matched.players?.length ?? 0) > 2;
    this.battle = matched.battle;
    this.fullFuelKilograms = INTERNAL_FUEL_KILOGRAMS[matched.battle];
    this.downed = 0;
    this.view = null;
    this.own.reset();
    this.others.reset();
    this._choice.reset();
    this.shown.reset();
    this.spectator.reset(matched.watching !== undefined);
    this.missiles.clear();
    this.missileWatch.stop();
    this.launchReach.reset();
    this._present();
    if (!isResumed) {
      this.tally.clear();
      this.head.reset();
      this.input.release();
      this.autopilot.letGo();
    }
  }

  /** Has the fight begin, once the page can show it. */
  beReady(): void {
    this._line.send({ type: "ready" });
  }

  /** @param isFoeDown Whether there is no other jet any more */
  end(isFoeDown: boolean): void {
    this._fight = null;
    this.missiles.clear();
    // Whoever flew none of them has no jet to go back to
    if (this.spectator.isApart) this.shown.reset();
    this.spectator.reset();
    // The pilot is back in the seat, to read how it went
    if (this.isAmongMany) this._present();
    this.shown.holdFire();
    // The one that brought it down is looked at to its end
    if (isFoeDown && !this.isAmongMany) this.shown.foe.isSeen = false;
    else this.missileWatch.stop();
  }

  /** There is no other jet to be seen from now on. */
  loseOthers(): void {
    this.shown.reset();
  }

  /** Takes in what the server says of the fight. */
  take(view: View): void {
    // One of the fight before can still be on its way
    if (view.fight !== this._fight) return;

    const share = this._seconds / STEP_SECONDS;
    const beforeSeconds = this._aheadSeconds(share);

    this.view = view;
    this.sky = view.sky;
    this.windSeed = view.windSeed;
    this.fullFuelKilograms = Math.max(
      this.fullFuelKilograms,
      view.you.fuelKilograms,
    );
    this._hang(view.you.stores);
    this.own.correct(view);
    this._untoldSeconds = 0;
    this._see(view, { beforeSeconds, seconds: this._aheadSeconds(share) });
    this.shown.see(view, this.side, this.isAmongMany);
  }

  tell(events: readonly FightEvent[]): void {
    for (const event of events) {
      if (event.type === "targetDowned") this.downed += 1;
      this.tally.take(event, this.side);
      this.missileWatch.hear(event);
      for (const listener of this._listeners) listener(event, this);
    }
  }

  /** `lock` takes what the head is turned to, or drops the helmet lock. */
  act(action: JetAction | "switchRadar"): void {
    if (this.isOut) {
      if (WATCHES_NEXT.has(action)) this.spectator.next();
      else if (FILMS_NEXT.has(action)) nextAngle();
    } else if (action === "lookAtFoe") {
      this.head.isOnFoe = !this.head.isOnFoe;
      this.head.center();
    } else if (action === "centerLook") {
      this.head.isOnFoe = false;
      this.head.center();
    } else if (action === "toggleLimiter") {
      const { controls } = this.input;

      controls.isLimiterOff = !controls.isLimiterOff;
    } else if (action === "lock") {
      this._line.send({ type: "lock", look: this._lookDirection() });
    } else if (action === "nextTarget" || action === "nearestTarget") {
      this._chooseTarget(action);
    } else if (action === "watchMissile") {
      this.missileWatch.toggle();
    } else if (action !== "launch" || !this.input.isSafe) {
      this._line.send({ type: action });
    }
  }

  /** Keeps on what a press would turn on, for as long as it is held. */
  hold(action: HoldAction & JetAction, isHeld: boolean): void {
    if (action === "watchMissile") this.missileWatch.hold(isHeld);
    else if (action === "toggleLimiter") {
      this.input.controls.isLimiterOff = isHeld;
    } else if (this.head.isOnFoe !== isHeld) this.act("lookAtFoe");
  }

  /**
   * The missile that the visitor's eyes go along with, or null in the seat. Who
   * moves a head that is worn makes its wearer sick: a headset has a picture of
   * the missile in the cockpit instead (`MissilePicture`).
   */
  get ridden(): Watched | null {
    return this.head.worn ? null : this.missileWatch.watched;
  }

  /** Goes for another jet, by its place in `SIDES`. */
  goFor(id: number): void {
    if (id !== this.view?.sensors.targetId) {
      this._line.send({ type: "select", id });
    }
  }

  /** Leaves the fight that is on. */
  giveUp(): void {
    this._line.send({ type: "leave" });
  }

  /**
   * Goes on by a frame.
   * @param seconds Not long: each step in them is flown and told
   * @hot
   */
  advance(seconds: number): void {
    const { input, own, head } = this;

    if (this._fight === null) return;

    this._untoldSeconds += seconds;
    if (this.isOut) {
      if (this.view) this._watchOthers(this.view, seconds);

      return;
    }

    input.read(seconds);
    if (input.copilot) this.autopilot.letGo();
    else this.autopilot.steer(own, input);
    // Not over an instructor who flies in the pilot's place
    if (useControls.getState().isGunAidOn && !input.copilot) {
      this.gunAid.steer(this, input.controls, seconds);
    }
    this._seconds += seconds;
    while (this._seconds >= STEP_SECONDS) {
      this._seconds -= STEP_SECONDS;
      this._step();
    }
    // The first steps are flown before there is a word of the fight
    if (!this.view) return;

    const share = this._seconds / STEP_SECONDS;

    own.show(share, seconds);
    this._showOthers(share, seconds);
    this.toFoe.subVectors(this.foe.position, own.position);
    this._watch(seconds);
    this._choice.advance(seconds);
    this.launchReach.advance(this.view, own, seconds);
    head.turn(
      input.demand,
      own.attitude,
      this.view.foe ? this.toFoe : null,
      seconds,
    );
    this._present(seconds);
  }

  /**
   * Flies on by itself, straight and level, while there is no fight.
   * @hot
   */
  coast(seconds: number): void {
    const { own, foe, head, input } = this;

    own.coast(seconds);
    foe.position.addScaledVector(foe.velocity, seconds);
    this.shown.coast(seconds);
    this.toFoe.subVectors(foe.position, own.position);
    this._watch(seconds);
    head.turn(input.demand, own.attitude, null, seconds);
    this._place();
  }

  protected _chooseTarget(action: "nextTarget" | "nearestTarget"): void {
    if (!this.view) return;

    const { tracks, targetId } = this.view.sensors;

    this._lookDirection();
    const id =
      action === "nearestTarget"
        ? this._choice.nearest(tracks)
        : this._choice.next(tracks, { targetId, look });

    if (id !== null) this.goFor(id);
  }

  /** Where the circle on the visor is in the world, a unit vector. */
  protected _lookDirection(): [number, number, number] {
    const { aimDownRadians: down } = this.head;

    look
      .set(0, -Math.sin(down), -Math.cos(down))
      .applyQuaternion(this.head.attitude)
      .applyQuaternion(this.own.attitude);

    return [look.x, look.y, look.z];
  }

  /**
   * Turns the head alone, while the rest waits.
   * @hot
   */
  lookOn(seconds: number): void {
    this.head.turn(this.input.demand, this.own.attitude, null, seconds);
  }

  /**
   * The head stays as it is while the eyes are elsewhere.
   * @hot
   */
  protected _watch(seconds: number): void {
    this.missileWatch.advance(seconds);
    this.head.isHeld = this.ridden !== null;
  }

  /**
   * The others fight on, and one of them is watched.
   * @hot
   */
  protected _watchOthers(view: View, seconds: number): void {
    // No picture that flies along with another is for one who wears it
    if (this.head.worn) this.giveUp();
    this._showOthers(0, seconds);
    this.missileWatch.stop();
    this.spectator.giveBack(this.shown);
    this.shown.own.isSeen = this.shown.isToldOf("own");
    this.shown.follow(this.others, view, this.side, seconds);
    this.spectator.advance(this.shown, view, this.side, seconds);
  }

  /** @hot */
  protected _present(seconds = 0): void {
    const { view, own, shown } = this;
    const jet = shown.own;

    this._place();
    jet.isSeen = true;
    jet.health = view?.you.health ?? 100;
    jet.airframe = view?.you.airframe ?? WHOLE;
    jet.damage = view?.you.damage ?? NO_DAMAGE;
    jet.isBayOpen = view?.you.isBayOpen ?? false;
    jet.gear = own.systems.gear;
    jet.isFiring = this.isGunFiring;
    jet.loadFactor = own.loadFactor;
    jet.spool(own.throttle, own.systems.engines);
    jet.surfaces.copy(own.surfaces);
    this.approach.follow(own);
    if (!view) return;

    jet.wingStores = view.you.stores;
    shown.follow(this.others, view, this.side, seconds);
  }

  /** @hot */
  protected _place(): void {
    const { own, shown } = this;

    shown.own.position.copy(own.position);
    shown.own.attitude.copy(own.attitude);
    shown.own.velocity.copy(own.velocity);
  }

  /** @hot */
  protected _step(): void {
    const { input, own, _message: message } = this;

    message.number = own.step(input.controls);
    Object.assign(message, input.controls);
    this._line.send(message);
  }

  /**
   * How far ahead of the last view the visitor's jet is shown.
   * @hot
   */
  protected _aheadSeconds(share: number): number {
    const { view, own } = this;

    if (view?.phase !== "live") return 0;
    // Whoever flies nothing sees the others where they are
    if (this.isOut) return this._untoldSeconds;

    const steps = own.number - view.you.acknowledged - 1 + share;

    // Its jet is shown on the way to its last step: just before a view at times
    return Math.max(steps, -1) * STEP_SECONDS;
  }

  /** @hot */
  protected _showOthers(share: number, seconds: number): void {
    const aheadSeconds = this._aheadSeconds(share);

    this.others.show(aheadSeconds, seconds);
    for (const { follower } of this.missiles.values()) {
      follower.show(aheadSeconds, seconds);
    }
  }

  protected _see(view: View, ahead: Ahead): void {
    const { missiles, step } = view;

    this.others.see(view, ahead);
    for (const missile of missiles) {
      const { id, kind, isYours, isGuided, isBurning, target } = missile;
      const known = this.missiles.get(id);
      const flying = known ?? {
        follower: new Follower(),
        kind,
        isYours,
        isGuided,
        isBurning,
        target,
      };

      if (!known) this.missiles.set(id, flying);
      flying.isGuided = isGuided;
      flying.isBurning = isBurning;
      flying.follower.see(missile, step, ahead);
    }
    for (const id of this.missiles.keys()) {
      if (!missiles.some((missile) => missile.id === id)) {
        this.missiles.delete(id);
      }
    }
  }

  /** Has the jet fly with what is left under its wings. */
  protected _hang(assignment: Loadout["assignment"]): void {
    // A rack that lets one go still hangs there, and says so in its name
    const stores = Object.entries(assignment).join(" ");

    if (stores === this._stores || !this._loadout) return;

    const arePylonsFitted =
      this._loadout.arePylonsFitted ||
      Object.keys(this._loadout.assignment).some((id) => !id.startsWith("bay"));

    this._stores = stores;
    this._rules.hang({ assignment, arePylonsFitted }, this.battle);
  }
}
