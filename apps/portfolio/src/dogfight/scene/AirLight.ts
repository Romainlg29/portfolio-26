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
  MeshBasicNodeMaterial,
  PMREMGenerator,
  type WebGPURenderer,
} from "three/webgpu";
import { skyColor, SUN_COLOR, SUN_DIRECTION } from "./air";

export const SUN_STRENGTH = 5.2;
const SKY_STRENGTH = 0.9;
/** What comes up from the sea, and from the clouds over it. */
const SEA_LIGHT = vec3(0.05, 0.11, 0.17);

/** The same light, for the smoke and vapour that aeronautic draws. */
export const airLight = {
  sunDirection: SUN_DIRECTION.toArray(),
  sunColor: [SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b],
  sunIntensity: SUN_STRENGTH,
  skyIntensity: SKY_STRENGTH,
} satisfies Partial<CountermeasuresLook>;

/** The light of the sky on what is in it: the sun, and all that is round it. */
export const lightScene = (
  scene: Scene,
  renderer: WebGPURenderer,
): (() => void) => {
  const sun = new DirectionalLight(SUN_COLOR, SUN_STRENGTH);
  const generator = new PMREMGenerator(renderer);
  const surroundings = new Scene();
  const material = new MeshBasicNodeMaterial({ side: BackSide, fog: false });
  const direction = normalize(positionWorld);
  const ball = new Mesh(new SphereGeometry(10, 32, 24), material);

  material.colorNode = mix(
    SEA_LIGHT,
    skyColor(direction),
    smoothstep(-0.08, 0.04, direction.y),
  );
  surroundings.add(ball);

  const target = generator.fromScene(surroundings, 0, 0.1, 50);

  sun.position.copy(SUN_DIRECTION);
  scene.add(sun);
  scene.environment = target.texture;
  scene.environmentIntensity = SKY_STRENGTH;
  scene.fog = new Fog(new Color(0.7, 0.92, 1.14), 1500, 60_000);

  return () => {
    scene.remove(sun);
    scene.environment = null;
    scene.fog = null;
    target.dispose();
    generator.dispose();
    ball.geometry.dispose();
    material.dispose();
  };
};
