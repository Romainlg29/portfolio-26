import {
  type BufferGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Raycaster,
  Shape,
  ShapeGeometry,
} from "three";
import { meetObject } from "@/headset/panel";
import { glowAsScreens, OVER_ALL } from "@/headset/overlay";
import { UNIT_METERS } from "./hang";

/** Over what it is round, and under the plates. */
const ORDER = 1004;
/** Of the corners of a window, in its own units. */
export const WINDOW_RADIUS = 18;
/** From here on in the units of the display, however large the thing is. */
const AWAY = 7;
/** An arc of a radius of 1 is so thick, and so long. */
const ARC = { thickness: 0.17, radians: MathUtils.degToRad(74) } as const;
/** Under it, to take it by. */
const BAR = { width: 64, height: 5, under: 13 } as const;
export const BAR_ROOM = BAR.under + BAR.height;
/** A ray takes them from so much farther round. */
const TOUCH = { size: 34, bar: { width: 96, height: 20 } } as const;

const CORNERS = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
] as const;

/** Part of a circle round its middle, up and to the right, with round ends. */
const createArc = (): ShapeGeometry => {
  const { thickness, radians } = ARC;
  const half = thickness / 2;
  const from = (Math.PI / 2 - radians) / 2;
  const to = from + radians;
  const shape = new Shape();

  shape.absarc(0, 0, 1 + half, from, to, false);
  shape.absarc(Math.cos(to), Math.sin(to), half, to, to + Math.PI, false);
  shape.absarc(0, 0, 1 - half, to, from, true);
  shape.absarc(
    Math.cos(from),
    Math.sin(from),
    half,
    from + Math.PI,
    from + Math.PI * 2,
    false,
  );

  return new ShapeGeometry(shape, 16);
};

const createBar = (): ShapeGeometry => {
  const { width, height } = BAR;
  const half = height / 2;
  const straight = width / 2 - half;
  const shape = new Shape();

  shape.absarc(straight, 0, half, -Math.PI / 2, Math.PI / 2, false);
  shape.absarc(-straight, 0, half, Math.PI / 2, (Math.PI * 3) / 2, false);

  return new ShapeGeometry(shape, 8);
};

/**
 * Round what is chosen, as a headset has it round its windows: an arc at each corner
 * to make it larger by, and a bar under it to move it by.
 */
export class ThingFrame extends Group {
  protected readonly _plane = new PlaneGeometry(1, 1);
  protected readonly _arc = createArc();
  protected readonly _pill = createBar();
  protected readonly _material = new MeshBasicMaterial({
    ...OVER_ALL,
    opacity: 0.9,
  });
  protected readonly _corners: readonly Mesh[];
  protected readonly _bar: Mesh;
  /** Larger than what is seen, and never seen */
  protected readonly _touched: readonly Mesh[];
  protected readonly _touchedBar: Mesh;

  constructor() {
    super();
    this._corners = CORNERS.map(() => this._create(this._arc));
    this._bar = this._create(this._pill);
    this._touched = CORNERS.map(() => this._create(this._plane, false));
    this._touchedBar = this._create(this._plane, false);
    this.visible = false;
  }

  /** Goes round something that hangs there. */
  surround({ position, quaternion, scale, geometry }: Mesh): void {
    const { width, height } = (geometry as PlaneGeometry).parameters;
    const unit = (position.length() * UNIT_METERS) / scale.x;
    const radius = WINDOW_RADIUS + AWAY * unit;
    const touch = TOUCH.size * unit;
    const under = -height / 2 - BAR.under * unit;

    this.position.copy(position);
    this.quaternion.copy(quaternion);
    this.scale.copy(scale);
    this.visible = true;
    for (const [index, [across, up]] of CORNERS.entries()) {
      const x = across * (width / 2 - WINDOW_RADIUS);
      const y = up * (height / 2 - WINDOW_RADIUS);
      const arc = this._corners[index]!;

      arc.position.set(x, y, 0);
      arc.rotation.z = Math.atan2(up, across) - Math.PI / 4;
      arc.scale.setScalar(radius);
      // On the middle of the arc
      this._touched[index]!.position.set(
        x + across * radius * Math.SQRT1_2,
        y + up * radius * Math.SQRT1_2,
        0,
      );
      this._touched[index]!.scale.set(touch, touch, 1);
    }
    this._bar.position.set(0, under, 0);
    this._bar.scale.setScalar(unit);
    this._touchedBar.position.set(0, under, 0);
    this._touchedBar.scale.set(
      TOUCH.bar.width * unit,
      TOUCH.bar.height * unit,
      1,
    );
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

  /** The same for the bar under it. */
  meetBar(raycaster: Raycaster): number | null {
    if (!this.visible) return null;

    return meetObject(raycaster, this._touchedBar)?.distance ?? null;
  }

  override dispose(): void {
    this._plane.dispose();
    this._arc.dispose();
    this._pill.dispose();
    this._material.dispose();
  }

  /** @param isSeen Or only there for a ray to meet */
  protected _create(geometry: BufferGeometry, isSeen = true): Mesh {
    const mesh = new Mesh(geometry, this._material);

    mesh.renderOrder = ORDER;
    mesh.frustumCulled = false;
    mesh.visible = isSeen;
    glowAsScreens(mesh);
    this.add(mesh);

    return mesh;
  }
}
