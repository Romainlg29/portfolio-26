import { Fn, uniform } from "three/tsl";
import type { Node, NodeBuilder } from "three/webgpu";
import { Spring } from "@/scene/Spring";
import type { Lighting } from "./Lighting";
import { roomDirection } from "./roomDirection";

const STIFFNESS = 2.6;
const SHARE = 0;
const GLOW = 1;

/** How a material tells its environment where it looks: a gleam or a glow. */
type DirectionContext = {
  getUV: (node: Node, builder: NodeBuilder) => Node<"vec3">;
};

/** Of the strips' light, what the jet takes, and what comes from all round. */
type Amounts = readonly [share: number, glow: number];

/** Enough to trace it, no more. */
const SILHOUETTE: Amounts = [1.4, 0.014];
/** Enough to see what its settings move. */
const AT_WORK: Amounts = [2.4, 0.034];

/** Light dimmer than this fades faster, so the skin stays dark round a gleam. */
const CONTRAST = 0.05;

/**
 * The light on the jet: the hangar's, held back for it to be a silhouette,
 * and a dim glow from the walls and the floor for its belly not to be lost.
 */
export class JetLight {
  readonly node: Node<"vec3">;
  protected readonly _share = uniform(SILHOUETTE[SHARE]);
  protected readonly _glow = uniform(SILHOUETTE[GLOW]);
  protected readonly _spring = new Spring(2, STIFFNESS);
  protected _hasStarted = false;

  constructor(lighting: Lighting) {
    const shine = lighting
      .shineFrom()
      .mul(this._share.mul(lighting.shareOfShine("jet")));

    this.node = Fn((builder: NodeBuilder) => {
      const { getUV: readDirection } = builder.context as DirectionContext;
      const getUV = (node: Node): Node<"vec3"> =>
        roomDirection(readDirection(node, builder));
      const light = shine.context({ getUV }).toVar();

      return light.mul(light).div(light.add(CONTRAST)).add(this._glow);
    })();
  }

  /** Turns to the light of a station: at once for the first. */
  setAtWork(isAtWork: boolean): void {
    this._spring.goals.set(isAtWork ? AT_WORK : SILHOUETTE);
    if (!this._hasStarted) this._spring.settle();
    this._hasStarted = true;
  }

  /**
   * Turns it by a frame.
   * @returns Whether it changed
   * @hot
   */
  update(deltaSeconds: number): boolean {
    const { values } = this._spring;
    const isTurning = this._spring.step(deltaSeconds);
    const isNew = values[SHARE] !== this._share.value;

    this._share.value = values[SHARE]!;
    this._glow.value = values[GLOW]!;

    return isTurning || isNew;
  }
}
