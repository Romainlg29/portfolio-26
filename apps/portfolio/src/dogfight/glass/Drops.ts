import { type BufferGeometry, type DepthTexture, Mesh } from "three";
import {
  cameraPosition,
  dot,
  float,
  floor,
  fract,
  length,
  mix,
  modelWorldMatrix,
  normalize,
  positionWorld,
  select,
  sin,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { skyColor, skyLight, sunLight, whiteLight } from "../scene/air";
import type { CanopyWater } from "./CanopyWater";
import { clearOfFrame, type OnGlass, onGlass } from "./canopyGlass";
import { shareOf } from "./shareOf";

/** Over the glare, which is in the glass and not on it. */
const RENDER_ORDER = 21;
/** In metres: the cells that hold one bead each, fine and coarse. */
const BEAD_CELLS = [0.008, 0.017] as const;
/** The cells that hold one running drop each. */
const RUN_WIDTH = 0.02;
const RUN_LENGTH = 0.17;
/** Where in its cell the drop is that runs, its trail before it. */
const RUN_HEAD = 0.8;
/** How far a drop bends what is seen through it, in radians at its rim. */
const BENDS = 1.1;
/** The land and the sea, as dim as they are in a drop. */
const LAND = vec3(0.1, 0.14, 0.17);
const CLOUD = whiteLight.mul(vec3(0.42, 0.48, 0.6));
/** What drops too fine to be seen take of the view. */
const FILM = 0.06;
/** And what the breath on cold glass does: thickest low, where no air blows. */
const MIST = 0.8;

/** Water at a point of the glass: how far off its middle, and how much. */
type Water = { bend: Node<"vec2">; cover: Node<"float"> };

const over = (first: Water, second: Water): Water => ({
  bend: select(
    second.cover.greaterThan(first.cover),
    second.bend,
    first.bend,
  ) as Node<"vec2">,
  cover: first.cover.max(second.cover),
});

/** Beads that stay where they are, more of them and bigger the wetter it is. */
const beads = (
  { place }: OnGlass,
  wetness: Node<"float">,
  size: number,
): Water => {
  const cells = place.div(size);
  const index = floor(cells);
  const comes = shareOf(index, 1);
  const grown = smoothstep(comes, comes.add(0.3), wetness.mul(1.1));
  const middle = vec2(shareOf(index, 2), shareOf(index, 3)).sub(0.5).mul(0.45);
  const radius = shareOf(index, 4).mul(0.2).add(0.07).mul(grown).add(1e-4);
  const bend = fract(cells).sub(0.5).sub(middle).div(radius);

  return {
    bend,
    cover: smoothstep(0.75, 1, length(bend)).oneMinus().mul(grown),
  };
};

/** Drops that the wind drives aft, each with a trail that thins out. */
const runs = (
  { place }: OnGlass,
  wetness: Node<"float">,
  flow: Node<"float">,
): Water => {
  const column = floor(place.x.div(RUN_WIDTH));
  const pace = shareOf(vec2(column, 5), 1);
  const along = place.y
    .sub(flow.mul(pace.mul(0.9).add(0.5)))
    .div(RUN_LENGTH)
    .add(pace.mul(9));
  const index = vec2(column, floor(along));
  const comes = shareOf(index, 6);
  const grown = smoothstep(comes, comes.add(0.2), wetness.mul(0.75));
  const sway = sin(place.y.mul(38).add(pace.mul(20))).mul(0.12);
  const aside = fract(place.x.div(RUN_WIDTH))
    .sub(0.5)
    .sub(shareOf(index, 7).sub(0.5).mul(0.4))
    .sub(sway);
  const behind = fract(along).sub(RUN_HEAD);
  const head = vec2(
    aside.div(0.13),
    behind.mul(RUN_LENGTH / RUN_WIDTH).div(0.2),
  );
  const isTrail = behind.lessThan(0);
  const thins = behind.div(RUN_HEAD).add(1).clamp(0, 1);
  const trail = vec2(aside.div(thins.mul(0.075).add(0.01)), 0);
  const trailCover = select(
    isTrail,
    smoothstep(0.4, 1, trail.x.abs()).oneMinus().mul(thins).mul(0.6),
    0,
  );

  return over(
    { bend: trail, cover: trailCover.mul(grown) },
    {
      bend: head,
      cover: smoothstep(0.75, 1, length(head)).oneMinus().mul(grown),
    },
  );
};

/**
 * A cloud's water on the canopy: beads that gather and drops that run aft. They
 * are on the glass, and stay with it as the head turns. Each shows the world
 * upside down, as a drop does, by the sky's own colours: no picture is copied.
 */
export class Drops extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  protected readonly _wetness = uniform(0);
  protected readonly _flow = uniform(0);
  /** How much of the inside is misted over, 0 to 1 */
  protected readonly _mist = uniform(0);
  /** How much of what is round the jet is cloud, 0 to 1 */
  protected readonly _whiteness = uniform(0);

  /**
   * @param depth How far off what is solid is, in the frame that is drawn
   * @param isCalm Whether no drop runs, for who asked for less motion
   */
  constructor(glass: BufferGeometry, depth: DepthTexture, isCalm: boolean) {
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
    });

    super(glass, material);
    this.name = "CanopyDrops";
    this.frustumCulled = false;
    this.renderOrder = RENDER_ORDER;
    this.visible = false;

    const on = onGlass();
    let water = beads(on, this._wetness, BEAD_CELLS[0]);

    water = over(water, beads(on, this._wetness, BEAD_CELLS[1]));
    if (!isCalm) water = over(water, runs(on, this._wetness, this._flow));

    const breath = this._mist.mul(MIST).mul(this._mist.mul(0.5).add(0.5));
    const film = this._wetness
      .mul(FILM)
      .add(breath)
      .mul(clearOfFrame(depth))
      .toVar();
    const cover = water.cover.mul(0.8);

    material.outputNode = vec4(
      mix(
        mix(skyColor(vec3(0, 0.1, 1)), CLOUD, this._whiteness),
        this._seenIn(on, water.bend),
        cover.div(cover.add(film).max(1e-4)),
      ),
      cover.add(film.mul(cover.oneMinus())),
    );
  }

  /**
   * @param water What is on the glass
   * @param strength How much of it is shown, 0 to 1
   * @param air What a cloud takes of the light just ahead, and how much of the
   * glass is misted over inside, both 0 to 1
   * @hot
   */
  follow(
    water: Readonly<CanopyWater>,
    strength: number,
    { taken, mist }: { taken: number; mist: number },
  ): void {
    const { wetness, flowMeters } = water;

    this._wetness.value = wetness * strength;
    this._flow.value = flowMeters;
    this._whiteness.value = taken;
    this._mist.value = mist * strength;
    this.visible = this._wetness.value > 0.01 || this._mist.value > 0.01;
  }

  override dispose(): void {
    this.material.dispose();
  }

  /** What a drop shows where it is hit so far off its middle. */
  protected _seenIn({ round }: OnGlass, bend: Node<"vec2">): Node<"vec3"> {
    const toWorld = (way: Node<"vec3">) =>
      modelWorldMatrix.mul(vec4(way, 0)).xyz;
    const look = normalize(positionWorld.sub(cameraPosition));
    const seen = normalize(
      look
        .sub(toWorld(round).mul(bend.x.mul(BENDS)))
        .sub(toWorld(vec3(0, 0, 1)).mul(bend.y.mul(BENDS))),
    );
    const outside = mix(
      LAND.mul(skyLight),
      skyColor(seen),
      smoothstep(-0.12, 0.1, seen.y),
    );
    const rim = smoothstep(0.5, 1.05, length(bend)).mul(0.45).oneMinus();
    // Where the sun shows small in it
    const spark = smoothstep(0.35, 0.05, length(bend.sub(vec2(-0.3, 0.35))));

    return mix(outside, CLOUD, this._whiteness.mul(0.85))
      .mul(rim)
      .add(sunLight.mul(spark).mul(float(0.35)))
      .mul(dot(look, look).clamp(0, 1));
  }
}
