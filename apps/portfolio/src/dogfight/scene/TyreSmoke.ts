import { type Tire, Tires } from "@aeronautic/tires";
import { Camera, Matrix4, type Object3D, Plane, Vector3 } from "three";
import type { QualityTier } from "@/quality";
import { hasBurst } from "../airfields/broken";
import {
  GEAR_LOCKED,
  isTouching,
  metersOver,
  WHEELS,
} from "../airfields/wheels";
import { backdropForEyes } from "../clouds/solidScene";
import type { ShownJet } from "../combat/ShownFight";
import type { GroundHeight } from "../combat/wreckOf";
import type { Sky } from "../net/messages";
import type { Theatre } from "../replay/Theatre";
import { isStormy } from "../sky/airOf";
import { drawsSmoke } from "../vr/wornDetail";
import { keepLit } from "./AirLight";
import { amountsOf } from "./amounts";
import { testDepth } from "./testDepth";
import { hasExtra } from "./useExtras";

/** What stands on a runway in heavy rain. */
const RAIN_METERS = 0.003;
/** Higher than this over the ground there is nothing to come of the wheels. */
const NEAR_METERS = 60;
/** How long the last of the smoke hangs there. */
const HANGS_SECONDS = 20;
/** Near the ground the wind is weaker. */
const WIND_SHARE = 0.5;
/** Less of a change of the wind is not told. */
const WIND_CHANGE = 1;

const ONE = new Vector3(1, 1, 1);
const shift = new Matrix4();

type Shown = Pick<Theatre, "shown" | "pace" | "sky">;

/**
 * The smoke of tyres that touch down, and the water that they throw in a storm, by
 * aeronautic. It leaves its puffs where they are in the world, while here the world
 * goes by: so it is told where the jet is there, and is looked at from there.
 */
export class TyreSmoke {
  protected readonly _tires: Tires;
  protected readonly _wheels: readonly Tire[];
  protected readonly _stopLight: () => void;
  protected readonly _groundHeight: GroundHeight;
  /** Of what is under the jet */
  protected readonly _runway = new Plane(new Vector3(0, 1, 0), 0);
  protected readonly _eye = new Vector3();
  /** The camera, as it stands in the world */
  protected readonly _camera = new Camera();
  protected _hangs = 0;
  /** What it was last told of the air */
  protected readonly _wind = new Vector3();
  protected _isWet = false;

  constructor(tier: QualityTier, groundHeight: GroundHeight) {
    this._groundHeight = groundHeight;
    this._wheels = WHEELS.map(({ foot, radiusMeters, widthMeters }) => ({
      at: [foot.x, foot.y + radiusMeters, foot.z],
      radiusMeters,
      widthMeters,
      isOnGround: false,
    }));
    this._tires = new Tires({
      tires: this._wheels,
      quality: amountsOf(tier).tyres,
      ground: this._runway,
      backdrop: backdropForEyes(),
    });
    // The mesh goes in the scene, the other only says where the jet is
    this._tires.group.remove(this._tires.mesh);
    this._tires.group.matrixAutoUpdate = false;
    this._stopLight = keepLit(this._tires);
    this._lookFromThere();
    this.object.visible = false;
  }

  /** To be in the scene. */
  get object(): Object3D {
    return this._tires.mesh;
  }

  /** How many times a tyre has come down. */
  get touchdowns(): number {
    return this._tires.state.touchdowns;
  }

  /**
   * @param theatre The visitor's own jet is at the middle of its picture
   * @hot
   */
  follow(jet: ShownJet, theatre: Shown, seconds: number): void {
    const { shown, pace, sky } = theatre;
    const { _tires: tires, object } = this;
    const { position, attitude } = jet;
    const height = this._groundHeight(position.x, position.z);
    const isNear =
      jet.isSeen &&
      jet.gear >= GEAR_LOCKED &&
      height > 0 &&
      position.y - height < NEAR_METERS;

    this._hangs = isNear ? HANGS_SECONDS : this._hangs - seconds;

    const isShown = this._hangs > 0 && drawsSmoke() && hasExtra("spray");

    if (isShown && !object.visible) tires.clear();
    object.visible = isShown;
    if (!isShown) return;

    this._eye.copy(shown.own.position);
    testDepth(object);
    tires.timeScale = pace;
    tires.group.matrixWorld.compose(position, attitude, ONE);
    this._runway.constant = -height;
    for (let index = 0; index < WHEELS.length; index += 1) {
      const of = WHEELS[index]!;

      this._wheels[index]!.isOnGround =
        isNear &&
        !hasBurst(jet.broken, index) &&
        isTouching(of, metersOver(of, jet, this._groundHeight));
    }
    this._tellAir(jet, sky);
  }

  /** What is shown next is another moment. */
  clear(): void {
    this._tires.clear();
    this._hangs = 0;
  }

  free(): void {
    this._stopLight();
    this._tires.dispose();
  }

  /** @hot */
  protected _tellAir({ wind }: ShownJet, sky: Sky): void {
    const isWet = isStormy(sky);

    if (
      isWet === this._isWet &&
      this._wind.distanceToSquared(wind) < WIND_CHANGE * WIND_CHANGE
    ) {
      return;
    }
    this._isWet = isWet;
    this._wind.copy(wind);
    this._setAir();
  }

  /** Not in every frame: it makes new settings. */
  protected _setAir(): void {
    const { x, z } = this._wind;

    this._tires.setSettings({
      ...this._tires.settings,
      waterDepthMeters: this._isWet ? RAIN_METERS : 0,
      windMetersPerSecond: [x * WIND_SHARE, 0, z * WIND_SHARE],
    });
  }

  /** Has it be drawn as from where the eye is in the world. */
  protected _lookFromThere(): void {
    const { mesh } = this._tires;
    const { _camera: there, _eye: eye } = this;
    const { onBeforeRender } = mesh;

    // oxlint-disable-next-line max-params -- Three gives as many
    mesh.onBeforeRender = (renderer, scene, camera, shape, material, group) => {
      shift.makeTranslation(eye);
      there.matrixWorld.multiplyMatrices(shift, camera.matrixWorld);
      shift.makeTranslation(-eye.x, -eye.y, -eye.z);
      there.matrixWorldInverse.multiplyMatrices(
        camera.matrixWorldInverse,
        shift,
      );
      onBeforeRender.call(mesh, renderer, scene, there, shape, material, group);
    };
  }
}
