import { AdditiveBlending, NormalBlending, Sprite } from "three";
import {
  cameraWorldMatrix,
  hash,
  instanceIndex,
  positionView,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { type Node, SpriteNodeMaterial } from "three/webgpu";
import { flameColors } from "@/hangar/flameColors";
import { FLOOR_METERS } from "@/hangar/layout";
import { clearOfTunnel } from "./clearOfTunnel";

/** One puff: its life so far, 0 to 1, and four numbers of its own. */
type Puff = {
  life: Node<"float">;
  seeds: readonly [Node<"float">, Node<"float">, Node<"float">, Node<"float">];
};

type Look = {
  name: string;
  count: number;
  lifeSeconds: number;
  color: Node<"vec3">;
  /** Of a puff at its thickest */
  cover: number;
  /** Whether it takes its light from the flames, and gives none of its own */
  isLit: boolean;
  placeOf: (puff: Puff) => Node<"vec3">;
  metersOf: (puff: Puff) => Node<"float">;
  /** How far a place is from the steel round it, for a puff not to be cut by it */
  clearanceAt?: (place: Node<"vec3">) => Node<"float">;
};

/** From a wall on, a puff comes back over this much. */
const FADE_METERS = 0.4;

/** A puff is flat: its own points are where the eye's frame has them. */
const fadeBy = (
  clearanceAt: NonNullable<Look["clearanceAt"]>,
): Node<"float"> => {
  const place = cameraWorldMatrix.mul(vec4(positionView, 1)).xyz.toVar();
  // The floor cuts one that reaches it in a straight line, as a wall does
  const overFloor = place.y.sub(FLOOR_METERS);

  return smoothstep(0, FADE_METERS, clearanceAt(place).min(overFloor));
};

/**
 * Soft round puffs that go their way in the vertex shader: dust, or smoke. All
 * of them are one draw, and a frame costs two numbers.
 */
export class Puffs {
  readonly sprite: Sprite;
  protected readonly _seconds = uniform(0);
  protected readonly _strength = uniform(0);

  constructor(look: Look) {
    const material = new SpriteNodeMaterial();
    const seed = (offset: number): Node<"float"> =>
      hash(instanceIndex.add(offset * look.count)) as unknown as Node<"float">;
    const seeds = [seed(1), seed(2), seed(3), seed(4)] as const;
    const life = this._seconds.div(look.lifeSeconds).add(seed(0)).fract();
    const puff: Puff = { life, seeds };
    const fromMiddle = uv().sub(0.5).length().mul(2);
    const soft = fromMiddle.oneMinus().saturate().pow(1.6);
    // It comes from nothing and thins out
    const age = life.toVarying();
    const thickness = age.mul(6).min(1).mul(age.oneMinus());

    material.name = look.name;
    material.positionNode = look.placeOf(puff);
    material.scaleNode = vec2(look.metersOf(puff));
    material.colorNode = look.color;
    material.opacityNode = soft
      .mul(thickness)
      .mul(this._strength)
      .mul(look.cover)
      .mul(look.clearanceAt ? fadeBy(look.clearanceAt) : 1);
    material.depthWrite = false;
    material.blending = look.isLit ? AdditiveBlending : NormalBlending;

    this.sprite = new Sprite(material);
    this.sprite.name = look.name;
    this.sprite.count = look.count;
    this.sprite.frustumCulled = false;
    this.sprite.visible = false;
  }

  /**
   * @param strength 0 for none, which is then not drawn
   * @hot
   */
  blow(strength: number, seconds: number): void {
    this.sprite.visible = strength > 0;
    this._strength.value = strength;
    this._seconds.value = seconds;
  }

  dispose(): void {
    this.sprite.material.dispose();
  }
}

const NOZZLES_METERS = 7.8;
const TO_TUNNEL_METERS = 4.6;
/** The cockpit's floor, where the seat's rocket burns. */
const SEAT = { y: 0.3, z: -3.4 };

/** What the jet blast drives over the floor, up to the tunnel that takes it. */
export const createFloorDust = (): Puffs =>
  new Puffs({
    name: "Dust_Floor",
    count: 40,
    lifeSeconds: 1.1,
    color: flameColors.dust,
    cover: 0.075,
    isLit: true,
    clearanceAt: clearOfTunnel,
    placeOf: ({ life, seeds: [across, high] }) => {
      // The tunnel draws it in again
      const spread = life.mul(life.oneMinus()).mul(7).add(1.3);

      return vec3(
        across.sub(0.5).mul(2).mul(spread),
        high
          .mul(0.5)
          .add(life.pow(3).mul(2.2))
          .mul(life)
          .add(FLOOR_METERS + 0.15),
        life.mul(TO_TUNNEL_METERS).add(NOZZLES_METERS),
      ) as Node<"vec3">;
    },
    metersOf: ({ life, seeds: [, , size] }) =>
      life.mul(1.7).add(0.35).mul(size.add(0.6)) as Node<"float">,
  });

/** What the seat's rocket leaves in the cockpit and over it. */
export const createRocketSmoke = (): Puffs =>
  new Puffs({
    name: "Smoke_Seat",
    count: 36,
    lifeSeconds: 0.9,
    color: vec3(0.34, 0.31, 0.29),
    cover: 0.55,
    isLit: false,
    placeOf: ({ life, seeds: [across, along, high] }) =>
      vec3(
        across.sub(0.5).mul(life.mul(3).add(0.3)),
        high.mul(life).mul(2.6).add(SEAT.y),
        along.sub(0.5).mul(life.mul(3).add(0.3)).add(SEAT.z),
      ) as Node<"vec3">,
    metersOf: ({ life, seeds: [, , , size] }) =>
      life.mul(1.5).add(0.3).mul(size.add(0.5)) as Node<"float">,
  });
