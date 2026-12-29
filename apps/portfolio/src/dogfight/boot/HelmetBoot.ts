import { isCalm } from "@/scene/isCalm";
import { Dimmer } from "@/scene/Dimmer";
import type { Combat } from "../combat/Combat";
import type { Battle } from "../net/messages";
import { TEST_SECONDS, WAITS_AT_SECONDS } from "./selfTest";

/** How soon the visor is dark before the visitor is taken elsewhere. */
const CLOSES_SECONDS = 0.45;
/** How long the sky takes to come: one wakes high and calm, or in the thick of it. */
const OPENS_SECONDS: Readonly<Record<Battle, number>> = {
  dogfight: 0.9,
  bvr: 2.8,
  guns: 0.9,
};
/** For the display to be laid out in a fight that has not begun, and back. */
const ARRANGES_SECONDS = 0.6;
/** Before a menu, and for a fight that goes on. */
const RETURNS_SECONDS = 1.2;
/** To who wears a headset nothing may begin to move at once. */
const LEAST_WORN_SECONDS = 1.8;
/** The land is not waited for longer: the other pilot waits as well. */
const MOST_LOADING_SECONDS = 8;
/** What is seen from a new place is asked for in its first frames. */
const LEAST_LOADING_SECONDS = 0.3;
/** The eyes are dazzled for a moment as a dogfight breaks in on them. */
const DAZZLES = 0.6;
/** How far ahead of the last word of the rules the test runs. */
const AHEAD_SECONDS = 0.1;

/** What a frame tells of the page. */
export type Moment = {
  /** Whether the visitor sees the picture: not while it loads, or in the hangar */
  isSeen: boolean;
  /** Whether land is still on its way */
  isLoading: boolean;
  /** Whether the pilot lays the display out: that is done before the world */
  isArranging?: boolean;
};

/**
 * The visor over the pilot's eyes. It is dark while the world behind it is changed
 * for another, and only the cockpit's screens are seen. Before a fight the helmet
 * tests itself on it for as long as the rules count down, when the jets hang still
 * in the air, and the sky comes once they fly.
 */
export class HelmetBoot {
  /** Whether the helmet is trying itself */
  isTesting = false;
  /** How far into its test it is */
  seconds = 0;
  /** What is let through of the light */
  readonly light = new Dimmer(0);

  protected readonly _combat: Combat;
  protected readonly _isCalm = isCalm();
  protected _timer: ReturnType<typeof setTimeout> | null = null;
  protected _isGone = false;
  /** Whether the sky breaks in on eyes that were in the dark */
  protected _isStruck = false;
  protected _isReadyAwaited = false;
  protected _loadedFor = 0;

  constructor(combat: Combat) {
    this._combat = combat;
  }

  /** Whether the visor goes dark for the visitor to be taken elsewhere. */
  get isLeaving(): boolean {
    return this._timer !== null || this._isGone;
  }

  /** How much brighter all is than it should be, for a moment. */
  get dazzle(): number {
    return this._isStruck
      ? 1 + DAZZLES * Math.sin(Math.PI * this.light.share)
      : 1;
  }

  /**
   * Another fight is there.
   * @param isResumed Whether it is one that goes on, with nothing to be tested
   */
  start(isResumed: boolean): void {
    this.stay();
    this._isReadyAwaited = true;
    this._isStruck = false;
    this._loadedFor = 0;
    this.isTesting = !isResumed;
    this.seconds = 0;
    if (!isResumed) this.light.cutTo(0);
  }

  /** Has the eyes open slowly, as on somebody who has just put a headset on. */
  wake(): void {
    this.light.cutTo(0);
  }

  /**
   * Goes dark, and then does something that changes all there is to see. One
   * thing at a time: a second press is for nothing.
   * @param isForGood Whether it leads off this page
   */
  leave(change: () => void, isForGood = false): void {
    if (this.isLeaving) return;

    this._isStruck = false;

    this.light.turnTo(0, CLOSES_SECONDS);
    // By a clock: a picture that is late does not keep anybody
    this._timer = setTimeout(() => {
      this._timer = null;
      this._isGone = isForGood;
      // The browser may keep the page, and show it again as it was left
      if (isForGood) {
        addEventListener("pageshow", () => this.stay(), { once: true });
      }
      change();
    }, CLOSES_SECONDS * 1000);
  }

  /** Forgets what was to be done in the dark. */
  stay(): void {
    if (this._timer !== null) clearTimeout(this._timer);
    this._timer = null;
    this._isGone = false;
  }

  /**
   * Goes on by a frame.
   * @param seconds What went by in the fight, none while it is paused
   * @param eyeSeconds What went by for the visitor
   * @hot
   */
  advance(seconds: number, eyeSeconds: number, moment: Moment): void {
    if (this._isReadyAwaited && moment.isSeen) this._beReady(seconds, moment);
    if (this.isTesting) this._test(seconds, moment);
    else if (!moment.isSeen) this.light.cutTo(0);
    else if (!this.isLeaving && this.light.goal === 0) {
      this._open(RETURNS_SECONDS);
    }
    this.light.step(eyeSeconds);
  }

  /** @hot */
  protected _test(seconds: number, moment: Moment): void {
    const { isSeen, isArranging = false } = moment;
    const { view, battle } = this._combat;

    if (view?.phase === "live" || view?.phase === "over") {
      this.isTesting = false;
      this._isStruck =
        battle !== "bvr" && !this._isCalm && this._combat.head.worn === null;
      this._open(OPENS_SECONDS[battle]);

      return;
    }
    if (!isSeen) return;

    this._lightFor(isArranging);

    const counted =
      view?.phase === "countdown" ? TEST_SECONDS - view.seconds : null;
    const most = counted === null ? WAITS_AT_SECONDS : counted + AHEAD_SECONDS;

    this.seconds = Math.max(
      this.seconds,
      counted ?? 0,
      Math.min(this.seconds + seconds, most),
    );
  }

  /** Has the world be seen while the display is laid out, before the jets fly too. */
  protected _lightFor(isArranging: boolean): void {
    const goal = isArranging ? 1 : 0;

    if (this.isLeaving || this.light.goal === goal) return;

    this.light.turnTo(goal, ARRANGES_SECONDS);
  }

  protected _open(seconds: number): void {
    const isWorn = this._combat.head.worn !== null;

    this.light.turnTo(
      1,
      isWorn ? Math.max(seconds, LEAST_WORN_SECONDS) : seconds,
    );
  }

  /** Has the fight begin once it can be seen: what still loads is in the dark. */
  protected _beReady(seconds: number, { isLoading }: Moment): void {
    this._loadedFor += seconds;

    const isLoaded =
      !this.isTesting ||
      this._loadedFor > MOST_LOADING_SECONDS ||
      (this._loadedFor > LEAST_LOADING_SECONDS && !isLoading);

    if (!isLoaded) return;

    this._isReadyAwaited = false;
    this._combat.beReady();
  }
}
