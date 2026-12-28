import { Group, type Scene } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { isCalm } from "@/scene/isCalm";
import { SKIES } from "../net/messages";
import type { Theatre } from "../replay/Theatre";
import { useHelmet } from "../hud/useHelmet";
import { breathe, glareShare } from "../scene/air";
import { AirLight } from "../scene/AirLight";
import { suitSight } from "../scene/sight";
import {
  createAir,
  isDark,
  isStormy,
  rainAt,
  stormOver,
  type Whereabouts,
  writeAir,
} from "./airOf";
import { Bolt } from "./Bolt";
import { brightnessOf, Lightning, reachOf } from "./lightning";
import { Rain } from "./Rain";
import { StormDeck } from "./StormDeck";

/** The light is worked out anew for so many steps on the way through a deck. */
const LIGHT_STEPS = 4;

/**
 * The sky that a fight is in: its air and its light for all that is drawn, and
 * what falls and flashes in it. All of it follows from the fight, so both pilots
 * have the same, and a flight that is watched again has its own.
 */
export class Skies extends Group {
  protected readonly _rain = new Rain();
  protected readonly _bolt = new Bolt();
  protected readonly _deck = new StormDeck();
  protected readonly _light: AirLight;
  protected readonly _air = createAir();
  protected readonly _where: Whereabouts = {
    sky: "day",
    altitude: 0,
    flash: 0,
  };
  protected readonly _lightning = new Lightning();
  protected readonly _isCalm = isCalm();

  constructor(scene: Scene, renderer: WebGPURenderer) {
    super();
    this.add(this._deck, this._rain, this._bolt);
    this._light = new AirLight(scene, renderer);
  }

  /**
   * @param theatre What is shown, and when in its fight
   * @hot
   */
  follow({ sky, skySeconds, shown }: Theatre, seconds: number): void {
    const { position } = shown.own;
    const { y: altitude } = position;
    const { _where: where } = this;
    const storm = stormOver(sky, altitude);
    const flash = this._flash(skySeconds, sky, position);

    where.sky = sky;
    where.altitude = altitude;
    where.flash = flash;

    const air = writeAir(this._air, where);
    const step = Math.round(storm * LIGHT_STEPS);

    // The moon and the stars give light, and no warmth
    if (isDark(sky) && useHelmet.getState().isThermalView) {
      air.stars = 0;
      glareShare.value = 0;
    } else glareShare.value = 1;
    breathe(air);
    suitSight(air, isStormy(sky));
    this._light.follow(
      air,
      SKIES.indexOf(sky) * (LIGHT_STEPS + 1) + step,
      flash,
    );
    this._rain.follow(
      shown.own,
      this._isCalm ? 0 : rainAt(sky, altitude),
      seconds,
    );
    this._deck.visible = isStormy(sky);
    if (this._deck.visible) this._deck.follow(position);
  }

  free(): void {
    this._light.free();
    this._rain.dispose();
    this._bolt.dispose();
    this._deck.dispose();
  }

  /**
   * Shows the stroke that there is.
   * @returns How bright it is where the eye is, 0 to 1
   * @hot
   */
  protected _flash(
    seconds: number,
    sky: Theatre["sky"],
    eye: Theatre["shown"]["own"]["position"],
  ): number {
    const stroke = this._lightning.at(sky, seconds);
    // For who asked for less motion no light flickers
    const brightness =
      stroke && !this._isCalm ? brightnessOf(seconds - stroke.startsAt) : 0;

    this._bolt.visible = brightness > 0;
    if (!stroke || brightness === 0) return 0;

    this._bolt.strike(stroke, eye, brightness);

    const aside = stroke.x - eye.x;
    const along = stroke.z - eye.z;

    return brightness * reachOf(Math.sqrt(aside * aside + along * along));
  }
}
