import { Damage, type DamagePointHandle } from "@aeronautic/damage";
import type { CapturedShape } from "@aeronautic/core";
import { type Object3D, Vector3 } from "three";
import type { QualityTier } from "@/quality";
import { backdropForEyes } from "../clouds/solidScene";
import type { ShownJet } from "../combat/ShownFight";
import { drawsSmoke } from "../vr/wornDetail";
import { createFlight, writeAir, writeFlight } from "./airspeed";
import { keepLit } from "./AirLight";
import { amountsOf } from "./amounts";
import { type Wound, WOUNDS } from "./outlets";
import { testDepth } from "./testDepth";
import { layTrailCards } from "./trailCards";

const LOOK = { smokeSeconds: 7, flameLengthMeters: 8 } as const;

/** As far from where it burns, a hit is what opened the skin over it. */
const OPENS_WITHIN_METERS = 3;

/** Even a small fire smokes, and a big one hides what is behind. */
const LEAST_FIRE_SMOKE = 0.45;
const MOST_HAZE_SMOKE = 0.4;
/** How wide the hole is, for a small fire and for a big one. */
const LEAST_HOLE_METERS = 0.25;
const MOST_HOLE_METERS = 0.55;

const place = new Vector3();
const level = { smoke: 0, fire: 0, radiusMeters: 0 };

/** @hot */
const writeLevel = ({ substance }: Wound, strength: number): typeof level => {
  const isFire = substance === "fire";

  level.fire = isFire ? strength : 0;
  level.smoke = isFire
    ? LEAST_FIRE_SMOKE + (1 - LEAST_FIRE_SMOKE) * strength
    : MOST_HAZE_SMOKE * strength;
  level.radiusMeters =
    LEAST_HOLE_METERS + (MOST_HOLE_METERS - LEAST_HOLE_METERS) * level.fire;

  return level;
};

/**
 * The fire and smoke of one jet that was hit, by aeronautic: they run along its skin,
 * from the hole to where the air leaves it. Fuel that leaks is of `Particles`.
 */
export class JetDamage {
  protected readonly _damage: Damage;
  protected readonly _flight = createFlight();
  protected readonly _stopLight: () => void;
  protected readonly _open: (DamagePointHandle | null)[] = WOUNDS.map(
    () => null,
  );
  /** Where the jet was last struck, in its own frame */
  protected readonly _struckAt = new Vector3();
  protected _isStruck = false;
  /** Where the jet was last there */
  protected readonly _lastAt = new Vector3();
  protected _isGone = false;

  /** @param capture How its skin runs */
  constructor(tier: QualityTier, capture: CapturedShape) {
    this._damage = new Damage({
      ...LOOK,
      capture,
      // One more lamp is one more to reckon with for all that is lit
      quality: { ...amountsOf(tier).damage, lights: 0 },
      flight: this._flight,
      backdrop: backdropForEyes(),
    });
    layTrailCards(this._damage.mesh);
    this._stopLight = keepLit(this._damage);
  }

  /** To be in the scene. */
  get object(): Object3D {
    return this._damage.group;
  }

  /** @param at Where the jet was hit, in its own frame */
  strike(at: readonly [number, number, number]): void {
    this._struckAt.fromArray(at);
    this._isStruck = true;
  }

  /**
   * @param jet Whose it is
   * @param eye What is at the middle of the picture
   * @param pace How fast time goes by in what is shown
   * @param isOn Whether the jet flies, and not only what is left of it
   * @hot
   */
  follow(jet: ShownJet, eye: Vector3, pace: number, isOn: boolean): void {
    const { _damage: damage, object } = this;
    const isThere = isOn && jet.isSeen;

    damage.timeScale = pace;
    // A headset may have no time for it: there `Effects` has puffs
    object.visible = drawsSmoke();
    testDepth(object);
    if (isThere) this._fly(jet);
    else this._stay();
    object.position.subVectors(this._lastAt, eye);
  }

  /** Nothing of it is in the air any more: what is shown next is another moment. */
  clear(): void {
    this._putOut();
    this._damage.clear();
    this._isStruck = false;
  }

  /** Frees the graphics card of it. */
  free(): void {
    this._stopLight();
    this._damage.dispose();
  }

  /** @hot */
  protected _fly(jet: ShownJet): void {
    // Its smoke is where it was lost, and not where it is again
    if (this._isGone) this.clear();
    this._isGone = false;
    this._lastAt.copy(jet.position);
    this.object.quaternion.copy(jet.attitude);
    writeFlight(this._flight, jet);
    for (let index = 0; index < WOUNDS.length; index += 1) {
      this._burn(index, WOUNDS[index]!.strengthOf(jet));
    }
  }

  /**
   * The jet is lost, and its smoke stays in the air where that was.
   * @hot
   */
  protected _stay(): void {
    if (this._isGone) return;

    this._isGone = true;
    this._isStruck = false;
    this._putOut();
    writeAir(this._flight, this._lastAt.y, 0);
  }

  /** @hot */
  protected _burn(index: number, strength: number): void {
    const wound = WOUNDS[index]!;
    const open = this._open[index];

    if (strength <= 0) {
      if (!open) return;

      open.remove();
      this._open[index] = null;
    } else if (open) open.update(writeLevel(wound, strength));
    else this._open[index] = this._tear(wound, strength);
  }

  /** Opens the skin, where it was hit if that is near. */
  protected _tear(wound: Wound, strength: number): DamagePointHandle {
    place.copy(wound.hole);
    if (
      this._isStruck &&
      this._struckAt.distanceTo(wound.hole) < OPENS_WITHIN_METERS
    ) {
      place.copy(this._struckAt);
    }

    return this._damage.addPoint({
      at: place.toArray(),
      ...writeLevel(wound, strength),
    });
  }

  protected _putOut(): void {
    for (let index = 0; index < WOUNDS.length; index += 1) {
      this._burn(index, 0);
    }
  }
}
