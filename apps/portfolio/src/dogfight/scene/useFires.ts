import { useInstance } from "@aeronautic/core/react";
import { useEffect } from "react";
import type { Object3D } from "three";
import type { QualityTier } from "@/quality";
import type { Dogfight } from "../combat/Dogfight";
import type { Theatre } from "../replay/Theatre";
import { amounts } from "./amounts";
import { Blasts } from "./Blasts";
import { Effects } from "./Effects";
import { Particles } from "./Particles";
import { WreckFire } from "./WreckFire";

/** All that burns and smokes, by what happens in what is shown. */
class Fires {
  readonly particles: Particles;

  protected readonly _theatre: Theatre;
  protected readonly _blasts: Blasts;
  protected readonly _effects: Effects;
  protected readonly _wreckFire: WreckFire;

  constructor(theatre: Theatre, tier: QualityTier) {
    const particles = new Particles(amounts[tier].particles);

    this.particles = particles;
    this._theatre = theatre;
    this._blasts = new Blasts(particles, tier);
    this._effects = new Effects(particles, this._blasts, amounts[tier]);
    this._wreckFire = new WreckFire(
      particles,
      this._blasts,
      amounts[tier].smokeEveryMeters,
    );
  }

  get object(): Object3D {
    return this._blasts.object;
  }

  /** Returns how to stop. */
  connect({ combat }: Dogfight): () => void {
    const { _effects: effects, _theatre: theatre } = this;

    return theatre.listen({
      onCut: () => effects.clear(),
      onEvent: (event) => effects.show(event, combat.side, theatre.shown),
      onFall: (wreck) => effects.explode(wreck),
      onLand: (falling) => this._wreckFire.land(falling),
    });
  }

  /**
   * @param areJetsOn Whether the jets fly, and not only what is left of them
   * @hot
   */
  advance(seconds: number, areJetsOn: boolean): void {
    const { shown, wreckage, pace, isReplaying } = this._theatre;

    this.particles.follow(shown.own.position, seconds);
    if (areJetsOn) this._effects.advance(shown, seconds, !isReplaying);
    this._wreckFire.burn(wreckage, seconds);
    this._blasts.follow(shown.own.position, pace);
  }

  free(): void {
    this._blasts.free();
  }
}

/** Fire and smoke for what happens in the fight, and in its replay. */
export const useFires = (
  tier: QualityTier,
  dogfight: Dogfight,
  theatre: Theatre,
): Fires => {
  const fires = useInstance(
    () => new Fires(theatre, tier),
    [theatre, tier],
    (made) => made.free(),
  );

  useEffect(() => theatre.connect(), [theatre]);
  useEffect(() => fires.connect(dogfight), [fires, dogfight]);

  return fires;
};
