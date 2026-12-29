import { type Object3D, Vector3 } from "three";
import type { Paint } from "@/deck/useLook";
import { meshesOf } from "@/scene/meshesOf";
import { JetMaterial } from "./JetMaterial";

/** Of its two shades, each as so many times the grey that the jet is delivered in. */
type Shades = readonly [
  dark: readonly [number, number, number],
  light: readonly [number, number, number],
];

const SHADES: Readonly<Record<Paint, Shades>> = {
  grey: [
    [1, 1, 1],
    [1, 1, 1],
  ],
  ocean: [
    [0.5, 1.1, 2.2],
    [1.7, 2.7, 3.7],
  ],
  desert: [
    [2, 1.2, 0.6],
    [5, 3.6, 2],
  ],
  aggressor: [
    [0.3, 0.3, 0.32],
    [3.6, 0.3, 0.25],
  ],
  gold: [
    [0.35, 0.33, 0.3],
    [6.5, 4.1, 0.9],
  ],
};

/** The paint of one jet. All of them read the same textures by the same shader. */
class Coat {
  protected readonly _dark = new Vector3(1, 1, 1);
  protected readonly _light = new Vector3(1, 1, 1);
  protected readonly _materials = new Map<JetMaterial, JetMaterial>();
  protected _paint: Paint = "grey";

  /** Gives a model a paint of its own, which it no longer shares with its copies. */
  constructor(root: Object3D) {
    for (const mesh of meshesOf(root)) {
      if (!(mesh.material instanceof JetMaterial)) continue;
      if (mesh.material.isPainted) mesh.material = this._ownOf(mesh.material);
    }
  }

  /** @hot */
  paint(paint: Paint): void {
    if (paint === this._paint) return;

    const shades = SHADES[paint];

    this._paint = paint;
    this._dark.fromArray(shades[0]);
    this._light.fromArray(shades[1]);
  }

  protected _ownOf(shared: JetMaterial): JetMaterial {
    const known = this._materials.get(shared);

    if (known) return known;

    const own = shared.coated(this._dark, this._light);

    this._materials.set(shared, own);

    return own;
  }
}

const coats = new WeakMap<Object3D, Coat>();

/** The paint of a model: it has one for good, however often it is asked for. */
export const coatOf = (root: Object3D): Coat => {
  const known = coats.get(root);

  if (known) return known;

  const coat = new Coat(root);

  coats.set(root, coat);

  return coat;
};
