import type { CapturedShape } from "@aeronautic/core";
import { useInstance } from "@aeronautic/core/react";
import { use, useEffect } from "react";
import { Group } from "three";
import type { QualityTier } from "@/quality";
import type { GroundHeight } from "../combat/wreckOf";
import { jetOf } from "../combat/ShownFight";
import type { FightEvent } from "../net/messages";
import type { InFull, Theatre } from "../replay/Theatre";
import { amountsOf } from "./amounts";
import { Blasts } from "./Blasts";
import { Effects } from "./Effects";
import { GroundSparks } from "./GroundSparks";
import { JetDamage } from "./JetDamage";
import { JetGun } from "./JetGun";
import { loadJetShape } from "./jetShape";
import { Particles } from "./Particles";
import { Shards } from "./Shards";
import { Strikes } from "./Strikes";
import { TyreSmoke } from "./TyreSmoke";
import { canHaveTips } from "./WingVapour";
import { canHaveExtra, hasExtra } from "./useExtras";
import { WreckFire } from "./WreckFire";

const IN_FULL = ["own", "nearest"] as const satisfies readonly InFull[];

type FiresOptions = {
  theatre: Theatre;
  tier: QualityTier;
  groundHeight: GroundHeight;
  /** How a jet's skin runs */
  shape: CapturedShape;
};

/** Bits of skin that a hit tears off, and how far apart. */
const TORN_BY_SHELL = { count: 3, meters: 0.3 };
const TORN_BY_WARHEAD = { count: 26, meters: 1.6 };

/** All that burns and smokes, by what happens in what is shown. */
class Fires {
  readonly particles: Particles;
  /** All the others, to be in the scene */
  readonly object = new Group();

  protected readonly _theatre: Theatre;
  protected readonly _blasts: Blasts;
  protected readonly _effects: Effects;
  protected readonly _wreckFire: WreckFire;
  protected readonly _shards = new Shards();
  protected readonly _strikes: Strikes;
  protected readonly _guns: Readonly<Record<InFull, JetGun>>;
  protected readonly _damages: Readonly<Record<InFull, JetDamage>>;
  protected readonly _tyres: Readonly<Record<InFull, TyreSmoke>>;
  protected readonly _sparks: Readonly<Record<InFull, GroundSparks>>;

  constructor({ theatre, tier, groundHeight, shape }: FiresOptions) {
    const particles = new Particles(amountsOf(tier).particles);

    this.particles = particles;
    this._theatre = theatre;
    this._blasts = new Blasts(particles, tier, shape);
    this._strikes = new Strikes(tier, groundHeight);
    this._guns = {
      own: new JetGun(tier, this._strikes.stopRound),
      nearest: new JetGun(tier, this._strikes.stopRound),
    };
    this._damages = {
      own: new JetDamage(tier, shape),
      nearest: new JetDamage(tier, shape),
    };
    this._tyres = {
      own: new TyreSmoke(tier, groundHeight),
      nearest: new TyreSmoke(tier, groundHeight),
    };
    this._sparks = {
      own: new GroundSparks(particles, groundHeight),
      nearest: new GroundSparks(particles, groundHeight),
    };
    this._effects = new Effects(particles, this._blasts, this._strikes, {
      smokeEveryMeters: amountsOf(tier).smokeEveryMeters,
      hasWingVapour: () =>
        canHaveExtra("wingVapour", amountsOf(tier)) && hasExtra("wingVapour"),
      hasTipVapour: () =>
        canHaveTips(amountsOf(tier)) && hasExtra("wingVapour"),
    });
    this._wreckFire = new WreckFire(
      particles,
      this._blasts,
      amountsOf(tier).smokeEveryMeters,
    );
    this.object.add(
      this._blasts.object,
      this._shards.object,
      this._strikes.object,
      this._guns.own.object,
      this._guns.nearest.object,
      this._damages.own.object,
      this._damages.nearest.object,
      this._tyres.own.object,
      this._tyres.nearest.object,
    );
  }

  /** Returns how to stop. */
  connect(): () => void {
    const { _effects: effects, _theatre: theatre } = this;

    return theatre.listen({
      onCut: () => {
        effects.clear();
        this._shards.clear();
        for (const inFull of IN_FULL) {
          this._guns[inFull].clear();
          this._damages[inFull].clear();
          this._tyres[inFull].clear();
        }
      },
      // Its rounds and its smoke are those of the jet that it was before
      onNearest: () => {
        this._guns.nearest.clear();
        this._damages.nearest.clear();
        this._tyres.nearest.clear();
      },
      onEvent: (event) => {
        if (event.type === "hit") this._tear(event);
        effects.show(
          event,
          (side) => theatre.seatOfSide(side),
          theatre.shown,
          theatre.seatOf("nearest"),
        );
      },
      onFall: (wreck, who) => effects.explode(wreck, jetOf(theatre.shown, who)),
      onLand: (falling) => this._wreckFire.land(falling),
    });
  }

  /**
   * @param areJetsOn Whether the jets fly, and not only what is left of them
   * @hot
   */
  advance(seconds: number, areJetsOn: boolean): void {
    const { shown, wreckage, pace, isOutside } = this._theatre;

    this.particles.follow(shown.own.position, seconds);
    if (areJetsOn) {
      this._effects.advance(
        shown,
        seconds,
        !isOutside,
        this._theatre.seatOf("nearest"),
      );
    }
    this._wreckFire.burn(wreckage, seconds);
    this._blasts.follow(shown.own.position, pace);
    this._strikes.follow(shown.own.position, seconds, pace);
    this._shards.follow(shown.own.position, seconds);
    for (const inFull of IN_FULL) {
      this._guns[inFull].follow(
        this._theatre.jetOf(inFull),
        shown.own.position,
        pace,
        areJetsOn,
      );
      this._damages[inFull].follow(
        this._theatre.jetOf(inFull),
        shown.own.position,
        pace,
        areJetsOn,
      );
      this._tyres[inFull].follow(
        this._theatre.jetOf(inFull),
        this._theatre,
        seconds,
      );
      if (areJetsOn) {
        this._sparks[inFull].follow(this._theatre.jetOf(inFull), seconds);
      }
    }
  }

  free(): void {
    this._blasts.free();
    this._strikes.free();
    this._shards.free();
    for (const inFull of IN_FULL) {
      this._guns[inFull].free();
      this._damages[inFull].free();
      this._tyres[inFull].free();
    }
  }

  /** Has bits of a jet fly off where it was hit, and what burns next come out there. */
  protected _tear({
    on,
    place,
    weapon,
  }: Extract<FightEvent, { type: "hit" }>): void {
    const { _theatre: theatre } = this;
    const jet = jetOf(theatre.shown, theatre.seatOfSide(on));

    if (place && jet.isSeen) {
      const { count, meters } =
        weapon === "gun" ? TORN_BY_SHELL : TORN_BY_WARHEAD;

      this._shards.tear(jet, place, count, meters);
    }

    for (const inFull of IN_FULL) {
      if (place && theatre.seatOfSide(on) === theatre.seatOf(inFull)) {
        this._damages[inFull].strike(place);
      }
    }
  }
}

/** Fire and smoke for what happens in the fight, and in its replay. */
export const useFires = (
  tier: QualityTier,
  theatre: Theatre,
  rules: { groundHeight: GroundHeight },
): Fires => {
  const shape = use(loadJetShape());
  const fires = useInstance(
    () =>
      new Fires({
        theatre,
        tier,
        shape,
        groundHeight: (x, z) => rules.groundHeight(x, z),
      }),
    [theatre, tier, rules, shape],
    (made) => made.free(),
  );

  useEffect(() => theatre.connect(), [theatre]);
  useEffect(() => fires.connect(), [fires]);

  return fires;
};
