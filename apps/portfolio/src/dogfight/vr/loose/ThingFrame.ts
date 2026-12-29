import {
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Raycaster,
} from "three";
import { meetObject } from "@/headset/panel";
import { glowAsScreens, OVER_ALL } from "@/headset/overlay";
import { UNIT_METERS } from "./hang";

/** Over what it is round, and under the plates. */
const ORDER = 1004;
/** In the units of the display, however large the thing is. */
const LINE = 1.6;
const CORNER = 10;
/** A ray takes a corner from so much farther round it, and more so from outside. */
const TOUCH = { size: 34, outwards: 8 } as const;

const CORNERS = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
] as const;

/** Round what is chosen, with a corner at each end to make it larger by. */
export class ThingFrame extends Group {
  protected readonly _plane = new PlaneGeometry(1, 1);
  protected readonly _material = new MeshBasicMaterial({ ...OVER_ALL });
  protected readonly _lines: readonly Mesh[];
  protected readonly _corners: readonly Mesh[];
  /** Larger than the corners, and never seen */
  protected readonly _touched: readonly Mesh[];

  constructor() {
    super();

    const create = (): Mesh => {
      const mesh = new Mesh(this._plane, this._material);

      mesh.renderOrder = ORDER;
      mesh.frustumCulled = false;
      glowAsScreens(mesh);
      this.add(mesh);

      return mesh;
    };

    this._lines = CORNERS.map(() => create());
    this._corners = CORNERS.map(() => create());
    this._touched = CORNERS.map(() => {
      const mesh = new Mesh(this._plane, this._material);

      // Left out of the picture, and not of what a ray meets
      mesh.visible = false;
      this.add(mesh);

      return mesh;
    });
    this.visible = false;
  }

  /** Goes round something that hangs there. */
  surround({ position, quaternion, scale, geometry }: Mesh): void {
    const { width, height } = (geometry as PlaneGeometry).parameters;
    const unit = (position.length() * UNIT_METERS) / scale.x;
    const corner = CORNER * unit;
    const touch = TOUCH.size * unit;
    const out = TOUCH.outwards * unit;
    const line = LINE * unit;

    this.position.copy(position);
    this.quaternion.copy(quaternion);
    this.scale.copy(scale);
    this.visible = true;
    for (const [index, [across, up]] of CORNERS.entries()) {
      const isLevel = index % 2 === 0;
      const at = [(across * width) / 2, (up * height) / 2, 0] as const;

      this._corners[index]!.position.set(...at);
      this._corners[index]!.scale.set(corner, corner, 1);
      this._touched[index]!.position.set(
        at[0] + across * out,
        at[1] + up * out,
        0,
      );
      this._touched[index]!.scale.set(touch, touch, 1);
      // Each side begins at one of the corners
      this._lines[index]!.position.set(
        isLevel ? 0 : at[0],
        isLevel ? at[1] : 0,
        0,
      );
      this._lines[index]!.scale.set(
        isLevel ? width : line,
        isLevel ? line : height,
        1,
      );
    }
  }

  /** How far off the corner is that a ray meets, or null for none. */
  meet(raycaster: Raycaster): number | null {
    if (!this.visible) return null;

    for (const corner of this._touched) {
      const hit = meetObject(raycaster, corner);

      if (hit) return hit.distance;
    }

    return null;
  }

  override dispose(): void {
    this._plane.dispose();
    this._material.dispose();
  }
}
