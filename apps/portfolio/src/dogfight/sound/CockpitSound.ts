import { Vector3 } from "three";
import { createGain } from "@/sound/graph/nodes";
import type { Thump } from "../airfields/Landing";
import type { Combat } from "../combat/Combat";
import { STEP_SECONDS } from "../flight/OwnJet";
import { cautionsAboard } from "../hud/cautions";
import type { FightEvent } from "../net/messages";
import { roughnessOf } from "../scene/buffet";
import { rainAt } from "../sky/airOf";
import { Thunder } from "../sky/Thunder";
import { Annunciator } from "./Annunciator";
import { bearingOf } from "./bearingOf";
import { type Boom, boomShareOf } from "./boom";
import { Breathing } from "./Breathing";
import { type Strike, STRIKES } from "./bursts";
import { createNoise } from "./createNoise";
import { aboard, type Heard, heardOf, heardOfThump, nearness } from "./heardOf";
import { rumbleOf } from "./rumbleOf";
import { playBurst } from "./playBurst";
import { runningOf } from "./runningOf";
import {
  ALERT_LEVEL,
  ALERTS,
  CHIME_LEVEL,
  CHIMES,
  loudnessOf,
  PASSED,
} from "./tones";
import { createTone, ringTone, type Tone } from "./tone";
import { Voice } from "./Voice";
import { volumeOf } from "./volumeOf";

/** How soon what is heard follows what is flown. */
const GLIDE_SECONDS = 0.08;

const GUN_HERTZ = 28;
const LOUDEST_SPEED = 420;
/** The seeker growls while it looks, and sings once it has the other jet. */
const SEEKER_HERTZ = 420;
const LOCKED_HERTZ = 960;
const WARNING_HERTZ = 1180;
const WARNINGS_A_SECOND = 5;
const TRACKED_HERTZ = 640;

/** Each round that strikes would be a buzz. */
const SECONDS_BETWEEN_ROUNDS_HEARD = 0.07;
const SECONDS_BETWEEN_THUMPS = 0.08;
/** How far to a side a hit is heard, for each metre from the jet's middle. */
const SIDE_A_METER = 0.15;
const MOST_SIDE = 0.6;
/** The other jet's engine, at the seat. */
const OTHER_LEVEL = 1.6;
const SOUND_METERS_PER_SECOND = 335;

/** Engines that stopped still turn in the wind. */
const WINDMILL_LEVEL = 0.12;
/** How far an engine that runs rough falls away, at the worst. */
const STUMBLE = 0.55;
const STUMBLE_GLIDE_SECONDS = 0.025;
/** Metal on a runway, at its loudest. */
const GRIND_LEVEL = 0.5;
/** Rain on the canopy, over the air that goes by. */
const RAIN_LEVEL = 0.16;
/** Of a sonic boom, what comes through the canopy and the helmet. */
const BOOM_ABOARD = 0.7;

/** @param aside Metres to the right of the jet's middle */
const sideOf = (aside: number): number =>
  Math.min(Math.max(aside * SIDE_A_METER, -MOST_SIDE), MOST_SIDE);

const towards = new Vector3();
const toMissile = new Vector3();
const toEvent = new Vector3();

/** Points `towards` to the nearest missile that comes, and tells if one does. */
const pointToMissile = ({ view, missiles, own }: Combat): boolean => {
  let nearest = Infinity;

  for (const { id } of view?.sensors.missileWarnings ?? []) {
    const missile = missiles.get(id);

    // Only heard of once it is near enough to be seen
    if (!missile) continue;

    toMissile.subVectors(missile.follower.position, own.position);
    if (toMissile.lengthSq() >= nearest) continue;

    nearest = toMissile.lengthSq();
    towards.copy(toMissile);
  }

  return nearest < Infinity;
};

/**
 * What is heard in the seat: the engines behind it, the air, the gun, and the
 * tones that say what the eyes have no time for. All of it is made here.
 */
export class CockpitSound {
  /** What anything else that is heard in the seat is played by */
  readonly context: AudioContext;
  protected readonly _output: GainNode;
  /** What strikes a tone, and where to */
  protected readonly _bell: Parameters<typeof ringTone>[0];
  protected readonly _noise: AudioBuffer;
  protected readonly _engine: Voice;
  protected readonly _reheat: Voice;
  protected readonly _air: Voice;
  protected readonly _gun: Voice;
  protected readonly _seeker: Tone;
  protected readonly _warning: Tone;
  protected readonly _warningSide: StereoPannerNode;
  protected readonly _other: Voice;
  protected readonly _otherSide: StereoPannerNode;
  /** The air that tears at what is broken */
  protected readonly _rumble: Voice;
  /** Metal that the runway grinds */
  protected readonly _grind: Voice;
  /** The pilot's own, in the mask */
  protected readonly _breath: Voice;
  protected readonly _breathing = new Breathing();
  protected readonly _annunciator = new Annunciator();
  protected readonly _thunder = new Thunder();
  /** Whether somebody speaks, whom all else is to be quieter for */
  isTalkedOver = false;
  protected _followedAt = 0;
  protected _struckAt = 0;
  protected _thumpedAt = 0;

  protected constructor(
    context: AudioContext,
    loops: Readonly<Record<"pink" | "deep" | "crackle", AudioBuffer>>,
  ) {
    const output = createGain(context, 0);
    const limiter = context.createDynamicsCompressor();

    output.connect(limiter).connect(context.destination);
    this.context = context;
    this._output = output;
    this._bell = { context, output };
    this._noise = loops.pink;
    this._engine = new Voice(context, loops.deep, output, {
      type: "lowpass",
      hertz: 300,
    });
    this._reheat = new Voice(context, loops.crackle, output, {
      type: "lowpass",
      hertz: 900,
    });
    this._air = new Voice(context, loops.pink, output, {
      type: "bandpass",
      hertz: 700,
    });
    this._rumble = new Voice(context, loops.deep, output, {
      type: "lowpass",
      hertz: 110,
    });
    this._grind = new Voice(context, loops.crackle, output, {
      type: "bandpass",
      hertz: 2100,
    });
    this._breath = new Voice(context, loops.pink, output, {
      type: "bandpass",
      hertz: 900,
    });
    this._gun = new Voice(context, loops.pink, output, {
      type: "lowpass",
      hertz: 1100,
    });
    this._chopGun();
    this._seeker = createTone(context, "triangle", output);
    this._warningSide = context.createStereoPanner();
    this._warningSide.connect(output);
    this._warning = createTone(context, "square", this._warningSide);
    this._otherSide = context.createStereoPanner();
    this._otherSide.connect(output);
    this._other = new Voice(context, loops.crackle, this._otherSide, {
      type: "lowpass",
      hertz: 500,
    });
  }

  /** Makes it, a few milliseconds at a time, after the visitor's first press. */
  static async create(): Promise<CockpitSound> {
    const context = new AudioContext({ latencyHint: "interactive" });
    return new CockpitSound(context, {
      pink: await createNoise(context, "pink"),
      deep: await createNoise(context, "deep"),
      crackle: await createNoise(context, "crackle"),
    });
  }

  /**
   * Follows the fight, once a frame.
   * @param light How much the visor lets through: behind a dark one it is quiet
   */
  follow(combat: Combat, isHeard: boolean, light = 1): void {
    const { own, view, isGunFiring } = combat;
    const speedShare = Math.min(own.velocity.length() / LOUDEST_SPEED, 1.4);
    const load = Math.max(own.loadFactor - 1, 0);
    const isLive = view?.phase === "live";
    const now = this.context.currentTime;
    const seconds = now - this._followedAt;

    this._followedAt = now;

    this._glide(
      this._output.gain,
      isHeard ? loudnessOf(light, this.isTalkedOver) : 0,
    );
    this._run(combat);
    this._glide(this._rumble.level.gain, rumbleOf(combat, speedShare));
    this._glide(
      this._grind.level.gain,
      isLive ? GRIND_LEVEL * combat.landing.grinds : 0,
    );
    this._glide(
      this._air.level.gain,
      0.35 * speedShare ** 2 +
        0.045 * load +
        RAIN_LEVEL * rainAt(combat.sky, own.position.y),
    );
    this._glide(this._air.filter.frequency, 450 + 900 * speedShare + 90 * load);
    this._glide(this._gun.level.gain, isGunFiring ? 1.1 : 0, 0.01);
    this._passBy(combat);
    this._sing(combat, isLive);
    this._alert(combat, isHeard, seconds);
    this._breathe(combat, isLive, seconds);
    if (isLive) this._roll(combat);
  }

  /** Says that a part of the helmet works. */
  passTest(): void {
    ringTone(this._bell, PASSED.hertz, PASSED);
  }

  /** Says how a lesson goes: the better, the higher it climbs. */
  chime(chime: keyof typeof CHIMES): void {
    const { hertz, seconds } = CHIMES[chime];

    for (const [index, tone] of hertz.entries()) {
      ringTone(
        this._bell,
        tone,
        { seconds, level: CHIME_LEVEL * volumeOf("second-volume") },
        index * seconds * 0.8,
      );
    }
  }

  /** Makes what happened heard. */
  strike(event: FightEvent, combat: Combat): void {
    const isFarLaunch = event.type === "launched" && event.by !== combat.side;

    toEvent.copy(combat.toFoe);
    if (event.type === "missileEnded") {
      const missile = combat.missiles.get(event.missile);

      if (missile) {
        toEvent.subVectors(missile.follower.position, combat.own.position);
      }
    }

    const heard = heardOf(event, combat.side, toEvent.length());

    if (!heard || (isFarLaunch && !combat.view?.foe)) return;

    if (event.type !== "hit") {
      this._make(heard, heard.isAboard ? 0 : bearingOf(toEvent, combat));

      return;
    }

    const now = this.context.currentTime;

    if (event.weapon === "gun") {
      if (now - this._struckAt < SECONDS_BETWEEN_ROUNDS_HEARD) return;

      this._struckAt = now;
    }

    this._make(heard, sideOf(event.place?.[0] ?? 0));
  }

  /** Makes the ground heard that the jet comes down on. */
  thump(thump: Thump): void {
    const now = this.context.currentTime;

    // Two wheels at once are one thud
    if (
      thump.kind === "wheel" &&
      now - this._thumpedAt < SECONDS_BETWEEN_THUMPS
    ) {
      return;
    }
    this._thumpedAt = now;
    this._make(heardOfThump(thump), sideOf(thump.aside));
  }

  /**
   * Makes heard that something breaks off the jet: as metal does on the ground.
   * @param aside On which side, from -1 on the left to 1
   */
  tear(aside: number): void {
    this._make(aboard("legBreaks"), sideOf(aside));
  }

  /** Makes the shock wave of another jet heard, from where that jet was. */
  boom(boom: Boom, combat: Combat): void {
    const share = BOOM_ABOARD * boomShareOf(boom);

    this._make(
      { name: "sonicBoom", share, isAboard: false },
      bearingOf(boom.from, combat),
    );
  }

  dispose(): void {
    void this.context.close();
  }

  protected _glide(
    parameter: AudioParam,
    value: number,
    seconds = GLIDE_SECONDS,
  ): void {
    parameter.setTargetAtTime(value, this.context.currentTime, seconds);
  }

  /** The gun's rate is a tone of its own, over its noise. */
  protected _chopGun(): void {
    const chop = this.context.createOscillator();
    const depth = createGain(this.context, 1.6);

    chop.type = "sawtooth";
    chop.frequency.value = GUN_HERTZ;
    // Louder and softer with each round, but only while there is any
    const rounds = createGain(this.context, 0.6);

    this._gun.level.disconnect();
    this._gun.level.connect(rounds).connect(this._output);
    chop.connect(depth).connect(rounds.gain);
    chop.start();
  }

  /** The visitor's own engines, which die away or stumble once they are hit. */
  protected _run({ own, view, shown }: Combat): void {
    const { throttle } = own;
    const { airframe, damage } = shown.own;
    const running = runningOf(
      airframe,
      view?.you.fuelKilograms,
      own.systems.engines,
    );
    const roughness = running > 0 ? roughnessOf(airframe, damage) : 0;
    // Another each time that this is asked, some thirty times a second
    const steady = 1 - roughness * STUMBLE * Math.random();
    const level = Math.max(running * steady, WINDMILL_LEVEL);
    const glide = roughness > 0 ? STUMBLE_GLIDE_SECONDS : GLIDE_SECONDS;

    this._glide(
      this._engine.level.gain,
      (0.5 + 0.7 * Math.min(throttle, 1)) * level,
      glide,
    );
    this._glide(
      this._engine.filter.frequency,
      140 + 260 * throttle * running * steady,
      glide,
    );
    this._glide(
      this._reheat.level.gain,
      throttle > 1 ? 0.55 * running * steady : 0,
      glide,
    );
  }

  /** The pilot's breath, which only a hard turn makes heard. */
  protected _breathe({ own }: Combat, isLive: boolean, seconds: number): void {
    const { level, hertz } = this._breathing.advance(own, seconds);

    this._glide(this._breath.level.gain, isLive ? level : 0, 0.05);
    this._glide(this._breath.filter.frequency, hertz, 0.05);
  }

  /** The tones of the caution panel. */
  protected _alert({ view }: Combat, isHeard: boolean, seconds: number): void {
    if (view?.phase !== "live") {
      this._annunciator.reset();

      return;
    }
    if (!isHeard) return;

    const alert = this._annunciator.advance(cautionsAboard(view), seconds);

    if (!alert) return;

    const { hertz, seconds: each } = ALERTS[alert];

    for (const [index, tone] of hertz.entries()) {
      ringTone(
        this._bell,
        tone,
        { seconds: each, level: ALERT_LEVEL * volumeOf("first-volume") },
        index * each,
      );
    }
  }

  /** The thunder that arrives just now, from where it struck. */
  protected _roll(combat: Combat): void {
    const { sky, view, own } = combat;
    const clap = this._thunder.hear(
      sky,
      view!.step * STEP_SECONDS,
      own.position,
    );

    if (!clap) return;

    const { stroke, share } = clap;

    toEvent.set(stroke.x, 0, stroke.z).sub(own.position);
    this._make(
      { name: "thunder", share, isAboard: false },
      bearingOf(toEvent, combat),
    );
  }

  /** The other jet's engines, from its side, and lower once it is past. */
  protected _passBy(combat: Combat): void {
    const { own, foe, toFoe, view } = combat;
    const meters = Math.max(toFoe.length(), 1);
    const throttle = view?.foe?.throttle ?? 0;
    const level = view?.foe ? OTHER_LEVEL * nearness(meters) : 0;
    const closing =
      -(
        (foe.velocity.x - own.velocity.x) * toFoe.x +
        (foe.velocity.y - own.velocity.y) * toFoe.y +
        (foe.velocity.z - own.velocity.z) * toFoe.z
      ) / meters;
    const shift = Math.min(
      Math.max(1 + closing / SOUND_METERS_PER_SECOND, 0.4),
      2.2,
    );

    this._glide(this._other.level.gain, level * (0.5 + 0.5 * throttle));
    this._glide(this._other.filter.frequency, (400 + 700 * throttle) * shift);
    this._glide(this._otherSide.pan, bearingOf(toFoe, combat));
  }

  /** The seeker's tone, and the warnings over it. */
  protected _sing(combat: Combat, isLive: boolean): void {
    const { view, toFoe } = combat;
    const now = this.context.currentTime;
    const lock = isLive ? view!.you.lock : 0;
    const isLocked = lock >= 1;
    const isMissileComing = pointToMissile(combat);

    if (!isMissileComing) towards.copy(toFoe);
    this._glide(this._warningSide.pan, bearingOf(towards, combat), 0.02);

    this._glide(
      this._seeker.source.frequency,
      isLocked ? LOCKED_HERTZ : SEEKER_HERTZ + 160 * lock,
      0.02,
    );
    this._glide(
      this._seeker.level.gain,
      lock === 0
        ? 0
        : (0.05 + 0.05 * Number(isLocked)) * volumeOf("second-volume"),
      0.02,
    );

    const isOn = Math.floor(now * WARNINGS_A_SECOND * 2) % 2 === 0;
    const isTracked = isLive && view!.you.isTracked;
    // Being looked at is said now and then: a missile all the time
    const isChirping = isTracked && now % 1.6 < 0.09;

    this._warning.source.frequency.setValueAtTime(
      isMissileComing ? WARNING_HERTZ : TRACKED_HERTZ,
      now,
    );
    this._glide(
      this._warning.level.gain,
      (isLive && isMissileComing && isOn) || isChirping
        ? 0.06 * volumeOf("first-volume")
        : 0,
      0.005,
    );
  }

  /** @param side From -1, on the left, to 1 */
  protected _make({ name, share }: Heard, side: number): void {
    const { bursts, ring }: Strike = STRIKES[name];

    for (const burst of bursts) {
      playBurst(this.context, burst, {
        noise: this._noise,
        output: this._output,
        side,
        share,
        start: this.context.currentTime,
      });
    }
    if (!ring) return;

    for (const hertz of ring.hertz) ringTone(this._bell, hertz, ring);
  }
}
