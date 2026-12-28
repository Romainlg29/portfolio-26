import type { CountermeasuresLook } from "@aeronautic/countermeasures";
import {
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  Mesh,
  Scene,
  SphereGeometry,
} from "three";
import { mix, normalize, positionWorld, smoothstep, vec3 } from "three/tsl";
import {
  type CubeRenderTarget,
  MeshBasicNodeMaterial,
  PMREMGenerator,
  type WebGPURenderer,
} from "three/webgpu";
import { create } from "zustand";
import { type Air, CLEAR_DAY } from "../sky/airOf";
import { skyColor, skyLight, SUN_DIRECTION } from "./air";

export const SUN_STRENGTH = 5.2;
const SKY_STRENGTH = 0.9;
/** What comes up from the sea, and from the clouds over it. */
const SEA_LIGHT = vec3(0.05, 0.11, 0.17);
/** How much a flash of lightning adds to what the sky gives. */
const FLASH_STRENGTH = 2;
/** Fog begins at this share of the distance that it ends at. */
const FOG_BEGINS = 0.025;

type Look = Required<
  Pick<
    CountermeasuresLook,
    "sunDirection" | "sunColor" | "sunIntensity" | "skyIntensity"
  >
>;

/** The same light, for the smoke and vapour that aeronautic draws. */
const lookOf = ({ sun, white }: Pick<Air, "sun" | "white">): Look => {
  const brightest = Math.max(sun.x, sun.y, sun.z);

  return {
    sunDirection: SUN_DIRECTION.toArray(),
    sunColor: [sun.x / brightest, sun.y / brightest, sun.z / brightest],
    sunIntensity: SUN_STRENGTH * brightest,
    skyIntensity: SKY_STRENGTH * Math.max(white.x, white.y, white.z),
  };
};

/** What aeronautic draws by just now. It changes with the sky, and not each frame. */
export const useAirLight = create<Look>()(() => ({
  sunDirection: SUN_DIRECTION.toArray(),
  sunColor: [...CLEAR_DAY.sun],
  sunIntensity: SUN_STRENGTH,
  skyIntensity: SKY_STRENGTH,
}));

/** One of aeronautic's effects, whose settings are only ever set all at once. */
type Lit<Settings> = {
  readonly settings: Readonly<Settings>;
  setSettings: (settings: Settings) => void;
};

/**
 * Has an effect be lit as the rest is, from now on.
 * @returns How to stop
 */
export const keepLit = <Settings extends object>(
  effect: Lit<Settings>,
): (() => void) => {
  const light = (look: Look) =>
    effect.setSettings({ ...effect.settings, ...look });

  light(useAirLight.getState());

  return useAirLight.subscribe(light);
};

/** The light of the sky on what is in it: the sun, and all that is round it. */
export class AirLight {
  protected readonly _scene: Scene;
  protected readonly _sun = new DirectionalLight();
  protected readonly _fog = new Fog(new Color());
  protected readonly _generator: PMREMGenerator;
  protected readonly _surroundings = new Scene();
  protected readonly _ball: Mesh<SphereGeometry, MeshBasicNodeMaterial>;
  protected _target: CubeRenderTarget | null = null;
  /** What the surroundings were last drawn for */
  protected _drawnFor = -1;

  constructor(scene: Scene, renderer: WebGPURenderer) {
    const material = new MeshBasicNodeMaterial({ side: BackSide, fog: false });
    const direction = normalize(positionWorld);

    material.colorNode = mix(
      SEA_LIGHT.mul(skyLight),
      skyColor(direction),
      smoothstep(-0.08, 0.04, direction.y),
    );
    this._scene = scene;
    this._generator = new PMREMGenerator(renderer);
    this._ball = new Mesh(new SphereGeometry(10, 32, 24), material);
    this._surroundings.add(this._ball);
    this._sun.position.copy(SUN_DIRECTION);
    scene.add(this._sun);
    scene.fog = this._fog;
  }

  /**
   * To be told after `breathe`, whose air it draws.
   * @param isAs What names this air. The surroundings are only drawn for another
   * @param flash How bright a stroke of lightning is there, 0 to 1
   * @hot
   */
  follow(air: Readonly<Air>, isAs: number, flash: number): void {
    const { _sun: sun, _fog: fog, _scene: scene } = this;

    sun.color.setRGB(air.sun.x, air.sun.y, air.sun.z);
    sun.intensity = SUN_STRENGTH;
    fog.color.setRGB(air.horizon.x, air.horizon.y, air.horizon.z);
    fog.near = air.hazeMeters * FOG_BEGINS;
    fog.far = air.hazeMeters;
    scene.environmentIntensity = SKY_STRENGTH * (1 + flash * FLASH_STRENGTH);
    // A flash is over before its picture would be of use
    if (isAs !== this._drawnFor && flash === 0) this._draw(air, isAs);
  }

  free(): void {
    const { _scene: scene, _ball: ball } = this;

    scene.remove(this._sun);
    scene.environment = null;
    scene.fog = null;
    this._target?.dispose();
    this._generator.dispose();
    ball.geometry.dispose();
    ball.material.dispose();
  }

  protected _draw(air: Readonly<Air>, isAs: number): void {
    this._drawnFor = isAs;
    this._target = this._generator.fromScene(this._surroundings, 0, 0.1, 50, {
      renderTarget: this._target,
    });
    this._scene.environment = this._target.texture;
    useAirLight.setState(lookOf(air));
  }
}
