/** How long the flash of a flame that catches is, and what follows it. */
const FLASH_RISES_SECONDS = 0.05;
const FLASH_FADES_SECONDS = 0.2;
export const BURST_SECONDS = 1.7;
const DIP_FALLS_SECONDS = 0.12;
const DIP_ENDS_SECONDS = 0.4;
/** Sooner than this after a flash there is no other, however it is asked for. */
const LEAST_BETWEEN_SECONDS = 1.5;
/** The tunnel's steel takes the fire's heat faster than it loses it. */
const HEATS_SECONDS = 2.6;
const COOLS_SECONDS = 5;
/** Colder than this it does not glow. */
const COLD = 0.04;

/** The flash as a flame catches: one, up and gone. @hot */
export const flashAt = (secondsLit: number): number =>
  secondsLit < FLASH_RISES_SECONDS
    ? Math.max(0, secondsLit) / FLASH_RISES_SECONDS
    : Math.exp((FLASH_RISES_SECONDS - secondsLit) / FLASH_FADES_SECONDS);

/** What is swept up as it catches, 0 to 1: more quickly come than gone. @hot */
export const burstAt = (secondsLit: number): number => {
  const share = secondsLit / BURST_SECONDS;

  return share <= 0 || share >= 1
    ? 0
    : Math.min(1, share * 9) * (1 - share) ** 1.4;
};

/** How far the lamps dip as the igniters and the pumps take the power. @hot */
export const dipAt = (secondsLit: number): number =>
  secondsLit < DIP_FALLS_SECONDS
    ? Math.max(0, secondsLit) / DIP_FALLS_SECONDS
    : Math.exp((DIP_FALLS_SECONDS - secondsLit) / DIP_ENDS_SECONDS);

/**
 * The lighting of the reheat, and the heat it leaves in the tunnel's lip: what
 * the flames do not tell by themselves, as it depends on when they were lit.
 */
export class LightUp {
  /** Since the last flash */
  secondsLit = Number.POSITIVE_INFINITY;
  /** Of the tunnel's lip, 0 to 1 */
  heatShare = 0;
  protected _wasBurning = false;

  get flash(): number {
    return flashAt(this.secondsLit);
  }

  get dip(): number {
    return dipAt(this.secondsLit);
  }

  get burst(): number {
    return burstAt(this.secondsLit);
  }

  /**
   * @param warmth What the lip gets of the flames, about 1 at most
   * @hot
   */
  step(deltaSeconds: number, reheatShare: number, warmth = reheatShare): void {
    const isBurning = reheatShare > 0;

    this.secondsLit += deltaSeconds;
    if (
      isBurning &&
      !this._wasBurning &&
      this.secondsLit > LEAST_BETWEEN_SECONDS
    ) {
      this.secondsLit = 0;
    }
    this._wasBurning = isBurning;

    const heat = Math.min(1, warmth);
    const seconds = heat > this.heatShare ? HEATS_SECONDS : COOLS_SECONDS;

    this.heatShare +=
      (heat - this.heatShare) * (1 - Math.exp(-deltaSeconds / seconds));
    if (!isBurning && this.heatShare < COLD) this.heatShare = 0;
  }

  /** As it is once all has settled, for who asked for less motion. */
  settle(reheatShare: number, warmth = reheatShare): void {
    this.secondsLit = Number.POSITIVE_INFINITY;
    this.heatShare = Math.min(1, warmth);
  }
}
