import {
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  type Ray,
  RingGeometry,
} from "three";
import { turnRound } from "@/access/useJetTurns";
import { ORDER, OVER_ALL } from "@/dogfight/vr/overlay";
import { FLOOR_METERS } from "@/hangar/layout";
import { currentRoute } from "@/router";
import { thumbOf } from "./gamepad";
import type { Wearer } from "./Wearer";

const RING = { inner: 0.22, outer: 0.27, segments: 40 } as const;
/** So far over the floor, the ring is not in it. */
const RING_RAISED_METERS = 0.01;
/** Where one can stand: the hangar's floor, a step from its walls. */
const FLOOR = { left: -17.4, right: 22.6, front: -30, back: 21 } as const;
const LONGEST_METERS = 15;
/** Of the thumbstick's travel, where it is meant, and where it is let go. */
const PUSHED = 0.5;
const LET_GO = 0.2;
const TURN_RADIANS = MathUtils.degToRad(30);

type HandSide = "left" | "right";

/** The stations where one stands on the floor, and may stand elsewhere on it. */
const isOnFoot = (): boolean => {
  const { station } = currentRoute();

  return station === "desk" || station === "jet" || station === "doors";
};

/**
 * Has the wearer stand somewhere else in the hangar, by the thumbsticks: pushed
 * ahead one puts a ring on the floor where its hand points, and they stand there
 * as it is let go of. Sideways the right one turns them, and the left one goes
 * round the jet.
 */
export class Strides extends Group {
  protected readonly _wearer: Wearer;
  protected readonly _ring = new Mesh(
    new RingGeometry(RING.inner, RING.outer, RING.segments).rotateX(
      -Math.PI / 2,
    ),
    new MeshBasicMaterial({ ...OVER_ALL, side: DoubleSide, opacity: 0.85 }),
  );
  protected readonly _aside: Record<HandSide, boolean> = {
    left: false,
    right: false,
  };
  /** The hand that shows where to */
  protected _aiming: HandSide | null = null;

  constructor(wearer: Wearer) {
    super();
    this._wearer = wearer;
    this._ring.renderOrder = ORDER.ray;
    this._ring.visible = false;
    this.add(this._ring);
  }

  /**
   * Takes in what a hand's thumb does.
   * @returns How far off the ring is that the hand puts down, or null
   */
  follow(
    side: HandSide,
    source: XRInputSource | null,
    ray: Ray,
  ): number | null {
    if (!isOnFoot()) {
      this.stop();

      return null;
    }

    const ahead = -thumbOf(source, "down");

    this._turn(side, thumbOf(source, "across"));
    if (this._aiming === null && ahead > PUSHED) this._aiming = side;
    if (this._aiming !== side) return null;
    if (ahead < LET_GO) {
      this._go();

      return null;
    }

    return this._putRing(ray);
  }

  /** Goes nowhere after all. */
  stop(): void {
    this._aiming = null;
    this._ring.visible = false;
  }

  override dispose(): void {
    this._ring.geometry.dispose();
    this._ring.material.dispose();
  }

  protected _go(): void {
    const { x, z } = this._ring.position;

    if (this._ring.visible) this._wearer.stepTo(x, z);
    this.stop();
  }

  /** Where the ray meets the floor, or as far that way as one may go. */
  protected _putRing({ origin, direction }: Ray): number | null {
    const down = -direction.y;
    const across = Math.hypot(direction.x, direction.z);

    this._ring.visible = down > 0 && across > 0;
    if (!this._ring.visible) return null;

    const meters = (origin.y - FLOOR_METERS) / down;
    const reach = Math.min(meters, LONGEST_METERS / across);

    this._ring.position.set(
      MathUtils.clamp(origin.x + direction.x * reach, FLOOR.left, FLOOR.right),
      FLOOR_METERS + RING_RAISED_METERS,
      MathUtils.clamp(origin.z + direction.z * reach, FLOOR.front, FLOOR.back),
    );

    return this._ring.position.distanceTo(origin);
  }

  /** Once for each flick of a thumb. */
  protected _turn(side: HandSide, share: number): void {
    const wasAside = this._aside[side];
    const isAside = Math.abs(share) > (wasAside ? LET_GO : PUSHED);

    this._aside[side] = isAside;
    if (!isAside || wasAside || this._aiming !== null) return;
    if (side === "left" && currentRoute().station === "jet") {
      turnRound(share > 0 ? 1 : -1);
    } else this._wearer.turnBy(share > 0 ? -TURN_RADIANS : TURN_RADIANS);
  }
}
