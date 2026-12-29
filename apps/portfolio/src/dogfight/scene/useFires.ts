import { useInstance } from "@aeronautic/core/react";
import { useEffect } from "react";
import { Group } from "three";
import type { QualityTier } from "@/quality";
import type { GroundHeight } from "../combat/wreckOf";
import type { InFull, Theatre } from "../replay/Theatre";
import { amountsOf } from "./amounts";
import { Blasts } from "./Blasts";
import { Effects } from "./Effects";
import { JetGun } from "./JetGun";
import { Particles } from "./Particles";
import { Strikes } from "./Strikes";
import { WreckFire } from "./WreckFire";

const IN_FULL = ["own", "nearest"] as const satisfies readonly InFull[];

/** All that burns and smokes, by what happens in what is shown. */
class Fires {
  readonly particles: Particles;
  /** All the others, to be in the scene */
  readonly object = new Group();

  protected readonly _theatre: Theatre;
  protected readonly _blasts: Blasts;
  protected readonly _effects: Effects;
  protected readonly _wreckFire: WreckFire;
  protected readonly _strikes: Strikes;
  protected readonly _guns: Readonly<Record<InFull, JetGun>>;

  constructor(theatre: Theatre, tier: QualityTier, groundHeight: GroundHeight) {
    const particles = new Particles(amountsOf(tier).particles);

    this.particles = particles;
    this._theatre = theatre;
    this._blasts = new Blasts(particles, tier);
    this._strikes = new Strikes(tier, groundHeight);
    this._guns = {
      own: new JetGun(tier, this._strikes.stopRound),
      nearest: new JetGun(tier, this._strikes.stopRound),
    };
    this._effects = new Effects(
      particles,
      this._blasts,
      this._strikes,
      amountsOf(tier),
    );
    this._wreckFire = new WreckFire(
      particles,
      this._blasts,
      amountsOf(tier).smokeEveryMeters,
    );
    this.object.add(
      this._blasts.object,
      this._strikes.object,
      this._guns.own.object,
      this._guns.nearest.object,
    );
  }

  /** Returns how to stop. */
  connect(): () => void {
    const { _effects: effects, _theatre: theatre } = this;

    return theatre.listen({
      onCut: () => {
        effects.clear();
        for (const inFull of IN_FULL) this._guns[inFull].clear();
      },
      // Its rounds are those of the jet that it was before
      onNearest: () => this._guns.nearest.clear(),
      onEvent: (event) =>
        effects.show(
          event,
          (side) => theatre.seatOfSide(side),
          theatre.shown,
          theatre.seatOf("nearest"),
        ),
      onFall: (wreck) => effects.explode(wreck),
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
    for (const inFull of IN_FULL) {
      this._guns[inFull].follow(
        this._theatre.jetOf(inFull),
        shown.own.position,
        pace,
        areJetsOn,
      );
    }
  }

  free(): void {
    this._blasts.free();
    this._strikes.free();
    for (const inFull of IN_FULL) this._guns[inFull].free();
  }
}

/** Fire and smoke for what happens in the fight, and in its replay. */
export const useFires = (
  tier: QualityTier,
  theatre: Theatre,
  rules: { groundHeight: GroundHeight },
): Fires => {
  const fires = useInstance(
    () => new Fires(theatre, tier, (x, z) => rules.groundHeight(x, z)),
    [theatre, tier, rules],
    (made) => made.free(),
  );

  useEffect(() => theatre.connect(), [theatre]);
  useEffect(() => fires.connect(), [fires]);

  return fires;
};
