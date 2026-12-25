import { Box3, type Object3D } from "three";
import { readNumber } from "@/scene/extras";
import { Spring } from "@/scene/Spring";
import type { Lighting } from "./Lighting";

/** Tonnes of door: some four seconds to open */
const STIFFNESS = 1.1;

/** For the day to come in, or for a jet to go out, in shares of the first. */
const OPENINGS = { shut: 0, gap: 1, wide: 14 } as const;
/** The day behind the doors is as wide as the gap was made for. */
const WIDE_DAY = 3;

export type Opening = keyof typeof OPENINGS;

type Leaf = { node: Object3D; closedX: number; travelMeters: number };

/** The hangar's doors, and the day that comes in between them. */
export class DoorRig {
  protected readonly _lighting: Lighting;
  protected readonly _leaves: readonly Leaf[];
  protected readonly _daylight: Object3D | undefined;
  protected readonly _spring = new Spring(1, STIFFNESS);
  protected _isCut = false;

  constructor(hangar: Object3D, lighting: Lighting) {
    this._lighting = lighting;
    this._daylight = hangar.getObjectByName("LIGHT_Daylight");
    this._leaves = ["DOOR_Hangar_L", "DOOR_Hangar_R"]
      .map((name) => hangar.getObjectByName(name))
      .filter((node) => node !== undefined)
      .map((node) => ({
        node,
        closedX: node.position.x,
        travelMeters: readNumber(node, "travel_m"),
      }));
    this._place();
  }

  /** @param isCut At once, for who asked for less motion */
  setOpen(opening: Opening, isCut = false): void {
    this._spring.goals[0] = OPENINGS[opening];
    if (opening === "wide") this._widenDay();
    this._isCut = isCut;
  }

  /**
   * Moves the doors by a frame, and the light with them.
   * @returns Whether they moved
   * @hot
   */
  update(deltaSeconds: number): boolean {
    const share = this._spring.values[0];

    if (this._isCut) this._spring.settle();
    this._isCut = false;

    const isMoving = this._spring.step(deltaSeconds);

    if (!isMoving && share === this._spring.values[0]) return false;

    this._place();

    return true;
  }

  /** @hot */
  protected _place(): void {
    const share = this._spring.values[0]!;

    this._lighting.daylight.value = Math.min(share, 1);
    if (this._daylight) this._daylight.visible = share > 0;

    for (let i = 0; i < this._leaves.length; i += 1) {
      const { node, closedX, travelMeters } = this._leaves[i]!;

      node.position.x = closedX + travelMeters * share;
    }
  }

  /** Stretches it about its middle: it was baked where it stands. */
  protected _widenDay(): void {
    if (!this._daylight) return;

    const { min, max } = new Box3().setFromObject(this._daylight);

    if (this._daylight.scale.x === WIDE_DAY) return;

    this._daylight.scale.x = WIDE_DAY;
    this._daylight.position.x = ((min.x + max.x) / 2) * (1 - WIDE_DAY);
  }
}
