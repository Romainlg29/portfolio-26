import { Vector3, Vector4 } from "three";
import { type Ahead, Follower } from "../flight/Follower";
import { OwnJet, STEP_SECONDS } from "../flight/OwnJet";
import type { Rules } from "../flight/Rules";
import type { JetAction, PilotInput } from "../input/PilotInput";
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
import { HeadLook } from "./HeadLook";
import { isFireHeld } from "./isFireHeld";
import { LaunchReach } from "./LaunchReach";
import { MissileWatch, type Watched } from "./MissileWatch";
import { INTERNAL_FUEL_KILOGRAMS } from "./startingFuel";
import { OtherJets } from "./OtherJets";
import { NO_DAMAGE, WHOLE } from "./parts";
import { ShownJet } from "./ShownFight";
import { TargetChoice } from "./TargetChoice";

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

/** The other one's surfaces are told of twenty times a second, and move on between. */
const SURFACES_SECONDS = 0.05;
const seenSurfaces = new Vector4();

const WHO = ["own", "foe"] as const;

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
  readonly input: PilotInput;
  /** From the visitor's jet to the one they go for */
  readonly toFoe = new Vector3();
  /** What is drawn of it from outside */
  readonly shown = {
    own: new ShownJet(),
    foe: new ShownJet(),
    missiles: this.missiles,
  };
  side: Side = "one";
  arenaMeters = 0;
  isPlayground = false;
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
  protected readonly _choice = new TargetChoice();
  protected _seconds = 0;

  constructor(rules: Rules, line: Line, input: PilotInput) {
    this._rules = rules;
    this._line = line;
    this.own = new OwnJet(rules);
    this.input = input;
    this.launchReach = new LaunchReach(rules);
    this._message = { type: "controls", number: 0, ...input.controls };
  }

  /** The jet that the pilot goes for. It is another one once they choose so. */
  get foe(): Follower {
    return this.others.foe;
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
    this.battle = matched.battle;
    this.fullFuelKilograms = INTERNAL_FUEL_KILOGRAMS[matched.battle];
    this.downed = 0;
    this.view = null;
    this.own.reset();
    this.others.reset();
    this._choice.reset();
    this.missiles.clear();
    this.missileWatch.stop();
    this.launchReach.reset();
    this._present();
    if (!isResumed) {
      this.head.reset();
      this.input.release();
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
    this.shown.own.isFiring = false;
    this.shown.foe.isFiring = false;
    // The one that brought it down is looked at to its end
    if (isFoeDown) this.loseFoe();
    else this.missileWatch.stop();
  }

  /** There is no other jet to be seen from now on. */
  loseFoe(): void {
    this.shown.foe.isSeen = false;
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
    this._see(view, { beforeSeconds, seconds: this._aheadSeconds(share) });
  }

  tell(events: readonly FightEvent[]): void {
    for (const event of events) {
      if (event.type === "targetDowned") this.downed += 1;
      this.missileWatch.hear(event);
      for (const listener of this._listeners) listener(event, this);
    }
  }

  /** `lock` takes what the head is turned to, or drops the helmet lock. */
  act(action: JetAction | "switchRadar"): void {
    if (action === "lookAtFoe") {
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

    input.read(seconds);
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
    this._present();
    this._moveSurfaces(seconds);
  }

  /**
   * Flies on by itself, straight and level, while there is no fight.
   * @hot
   */
  coast(seconds: number): void {
    const { own, foe, head, input } = this;

    own.coast(seconds);
    foe.position.addScaledVector(foe.velocity, seconds);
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

  /** Where the pilot's head points in the world, a unit vector. */
  protected _lookDirection(): [number, number, number] {
    look
      .set(0, 0, -1)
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

  /** @hot */
  protected _present(): void {
    const { view, own, foe } = this;
    const { own: shownOwn, foe: shownFoe } = this.shown;
    const isLive = view?.phase === "live";

    this._place();
    shownOwn.isSeen = true;
    shownOwn.health = view?.you.health ?? 100;
    shownOwn.airframe = view?.you.airframe ?? WHOLE;
    shownOwn.damage = view?.you.damage ?? NO_DAMAGE;
    shownOwn.isBayOpen = view?.you.isBayOpen ?? false;
    shownOwn.isFiring = this.isGunFiring;
    shownOwn.loadFactor = own.loadFactor;
    shownOwn.throttle = own.throttle;
    if (view) shownOwn.wingStores = view.you.stores;
    shownFoe.isSeen = Boolean(view?.foe);
    if (!view?.foe) return;

    shownFoe.health = view.foe.health;
    shownFoe.airframe = view.foe.airframe;
    shownFoe.damage = view.foe.damage;
    shownFoe.isFiring = isLive && view.foe.isFiring;
    shownFoe.loadFactor = foe.loadFactor;
    shownFoe.throttle = view.foe.throttle;
    shownFoe.isBayOpen = view.foe.isBayOpen;
    shownFoe.wingStores = view.foe.wingStores;
  }

  /** @hot */
  protected _moveSurfaces(seconds: number): void {
    const { view, own, shown } = this;

    shown.own.surfaces.copy(own.surfaces);
    if (!view?.foe) return;

    shown.foe.surfaces.lerp(
      seenSurfaces.fromArray(view.foe.surfaces),
      1 - Math.exp(-seconds / SURFACES_SECONDS),
    );
  }

  /** @hot */
  protected _place(): void {
    for (const who of WHO) {
      const jet = this[who];
      const shown = this.shown[who];

      shown.position.copy(jet.position);
      shown.attitude.copy(jet.attitude);
      shown.velocity.copy(jet.velocity);
    }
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
