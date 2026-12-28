import { Vector3 } from "three";
import { inSlices } from "@/scene/steps";
import { createFilter, createGain, playLoop } from "@/sound/graph/nodes";
import { type LoopName, makeLoop } from "@/sound/synthesis/noise";
import type { Combat } from "../combat/Combat";
import { bearingOf } from "./bearingOf";
import type { FightEvent } from "../net/messages";

const LOOP_SECONDS = 4.1;
const VOLUME = 0.5;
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

/** Of the sound of a flare, as no charge burns. */
const CHAFF_SHARE = 0.6;

/** Each round that strikes would be a buzz. */
const SECONDS_BETWEEN_STRIKES = 0.07;
/** Where the other jet's engine is half as loud, and at the seat. */
const OTHER_METERS = 160;
const OTHER_LEVEL = 1.6;
const SOUND_METERS_PER_SECOND = 335;

type Burst = { hertz: number; seconds: number; level: number };

const BURSTS = {
  launch: { hertz: 900, seconds: 1.5, level: 0.7 },
  flare: { hertz: 380, seconds: 0.16, level: 0.6 },
  hit: { hertz: 220, seconds: 0.7, level: 1.4 },
  /** The visitor's own: a round that struck, and a missile */
  strike: { hertz: 2600, seconds: 0.045, level: 0.9 },
  kill: { hertz: 300, seconds: 0.9, level: 1.5 },
  blast: { hertz: 130, seconds: 1.8, level: 1 },
} as const satisfies Record<string, Burst>;

/** A noise that never ends, through a filter and at a level that glide. */
class Voice {
  readonly level: GainNode;
  readonly filter: BiquadFilterNode;

  constructor(
    context: AudioContext,
    buffer: AudioBuffer,
    output: AudioNode,
    filter: { type: BiquadFilterType; hertz: number },
  ) {
    this.level = createGain(context, 0);
    this.filter = createFilter(context, filter.type, filter.hertz, 0.7);
    playLoop(context, buffer)
      .connect(this.filter)
      .connect(this.level)
      .connect(output);
  }
}

type Tone = { source: OscillatorNode; level: GainNode };

const createTone = (
  context: AudioContext,
  type: OscillatorType,
  output: AudioNode,
): Tone => {
  const source = context.createOscillator();
  const level = createGain(context, 0);

  source.type = type;
  source.connect(level).connect(output);
  source.start();

  return { source, level };
};

const towards = new Vector3();
const toMissile = new Vector3();

/** How much of a sound is left from so far off. */
const nearness = (meters: number): number =>
  1 / (1 + (meters / OTHER_METERS) ** 2);

/**
 * What is heard in the seat: the engines behind it, the air, the gun, and the
 * tones that say what the eyes have no time for. All of it is made here.
 */
export class CockpitSound {
  protected readonly _context: AudioContext;
  protected readonly _output: GainNode;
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
  protected _struckAt = 0;

  protected constructor(
    context: AudioContext,
    loops: Readonly<Record<"pink" | "deep" | "crackle", AudioBuffer>>,
  ) {
    const output = createGain(context, 0);
    const limiter = context.createDynamicsCompressor();

    output.connect(limiter).connect(context.destination);
    this._context = context;
    this._output = output;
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
    const make = async (name: LoopName): Promise<AudioBuffer> => {
      const samples = await inSlices(
        makeLoop(name, LOOP_SECONDS, context.sampleRate),
      );
      const buffer = context.createBuffer(
        1,
        samples.length,
        context.sampleRate,
      );

      buffer.getChannelData(0).set(samples);

      return buffer;
    };

    return new CockpitSound(context, {
      pink: await make("pink"),
      deep: await make("deep"),
      crackle: await make("crackle"),
    });
  }

  /** Follows the fight, once a frame. */
  follow(combat: Combat, isHeard: boolean): void {
    const { own, view, isGunFiring } = combat;
    const { throttle } = own;
    const speedShare = Math.min(own.velocity.length() / LOUDEST_SPEED, 1.4);
    const load = Math.max(own.loadFactor - 1, 0);
    const isLive = view?.phase === "live";

    this._glide(this._output.gain, isHeard ? VOLUME : 0);
    this._glide(this._engine.level.gain, 0.5 + 0.7 * Math.min(throttle, 1));
    this._glide(this._engine.filter.frequency, 140 + 260 * throttle);
    this._glide(this._reheat.level.gain, throttle > 1 ? 0.55 : 0);
    this._glide(this._air.level.gain, 0.35 * speedShare ** 2 + 0.045 * load);
    this._glide(this._air.filter.frequency, 450 + 900 * speedShare + 90 * load);
    this._glide(this._gun.level.gain, isGunFiring ? 1.1 : 0, 0.01);
    this._passBy(combat);
    this._sing(combat, isLive);
  }

  /** Makes what happened heard. */
  strike(event: FightEvent, combat: Combat): void {
    const { side, toFoe, view } = combat;
    const toSide = bearingOf(toFoe, combat);

    switch (event.type) {
      case "launched":
        if (event.by === side) this._burst(BURSTS.launch);
        else if (view?.foe) {
          this._burst(BURSTS.launch, toSide, nearness(toFoe.length()));
        }
        break;
      case "decoyReleased":
        if (event.by === side) this._burst(BURSTS.flare);
        break;
      case "chaffReleased":
        if (event.by === side) this._burst(BURSTS.flare, 0, CHAFF_SHARE);
        break;
      case "hit":
        if (event.on === side) this._burst(BURSTS.hit);
        else this._tellStrike(event.weapon);
        break;
      case "missileEnded":
        // It is only heard near by
        if (toFoe.length() < 800) this._burst(BURSTS.blast, toSide);
        break;
      case "targetDowned":
        this._burst(BURSTS.blast, toSide, nearness(toFoe.length()));
        break;
    }
  }

  dispose(): void {
    void this._context.close();
  }

  protected _glide(
    parameter: AudioParam,
    value: number,
    seconds = GLIDE_SECONDS,
  ): void {
    parameter.setTargetAtTime(value, this._context.currentTime, seconds);
  }

  /** The gun's rate is a tone of its own, over its noise. */
  protected _chopGun(): void {
    const chop = this._context.createOscillator();
    const depth = createGain(this._context, 1.6);

    chop.type = "sawtooth";
    chop.frequency.value = GUN_HERTZ;
    // Louder and softer with each round, but only while there is any
    const rounds = createGain(this._context, 0.6);

    this._gun.level.disconnect();
    this._gun.level.connect(rounds).connect(this._output);
    chop.connect(depth).connect(rounds.gain);
    chop.start();
  }

  /** The visitor hears that they have hit, however far off it is. */
  protected _tellStrike(weapon: "gun" | "longRange" | "shortRange"): void {
    const now = this._context.currentTime;

    if (weapon !== "gun") {
      this._burst(BURSTS.strike);
      this._burst(BURSTS.kill);
    } else if (now - this._struckAt > SECONDS_BETWEEN_STRIKES) {
      this._struckAt = now;
      this._burst(BURSTS.strike);
    }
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
    const { view, missiles, own, toFoe } = combat;
    const now = this._context.currentTime;
    const lock = isLive ? view!.you.lock : 0;
    const isLocked = lock >= 1;
    let isMissileComing = false;

    towards.copy(toFoe);
    for (const { isYours, follower } of missiles.values()) {
      if (isYours) continue;

      toMissile.subVectors(follower.position, own.position);
      // Of several, the one that is here first
      if (!isMissileComing || toMissile.lengthSq() < towards.lengthSq()) {
        towards.copy(toMissile);
      }
      isMissileComing = true;
    }
    this._glide(this._warningSide.pan, bearingOf(towards, combat), 0.02);

    this._glide(
      this._seeker.source.frequency,
      isLocked ? LOCKED_HERTZ : SEEKER_HERTZ + 160 * lock,
      0.02,
    );
    this._glide(
      this._seeker.level.gain,
      lock === 0 ? 0 : 0.05 + 0.05 * Number(isLocked),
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
      (isLive && isMissileComing && isOn) || isChirping ? 0.06 : 0,
      0.005,
    );
  }

  /** @param side From -1, on the left, to 1 */
  protected _burst(
    { hertz, seconds, level }: Burst,
    side = 0,
    share = 1,
  ): void {
    const { _context: context } = this;
    const now = context.currentTime;
    const source = context.createBufferSource();
    const filter = createFilter(context, "lowpass", hertz * 3, 0.7);
    const gain = createGain(context, level * share);
    const panner = context.createStereoPanner();

    panner.pan.value = side;
    source.buffer = this._noise;
    filter.frequency.setTargetAtTime(hertz, now, seconds / 4);
    gain.gain.setTargetAtTime(0, now, seconds / 3);
    source.connect(filter).connect(gain).connect(panner).connect(this._output);
    source.start(now, Math.random() * LOOP_SECONDS, seconds * 2);
  }
}
