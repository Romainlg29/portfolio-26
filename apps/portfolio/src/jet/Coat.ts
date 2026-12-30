import { Matrix4, type Object3D, type Texture, Vector3 } from "three";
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
  /** By the one that a mesh shared, and by how the mesh stands in the jet */
  protected readonly _materials = new Map<string, JetMaterial>();
  protected _scars: Texture | null = null;
  protected _paint: Paint = "grey";

  /** Gives a model a paint of its own, which it no longer shares with its copies. */
  constructor(root: Object3D) {
    root.updateWorldMatrix(true, true);

    const toRoot = root.matrixWorld.clone().invert();

    for (const mesh of meshesOf(root)) {
      const { material, matrixWorld } = mesh;

      if (!(material instanceof JetMaterial) || !material.isPainted) continue;

      mesh.material = this._ownOf(
        material,
        new Matrix4().multiplyMatrices(toRoot, matrixWorld),
      );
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

  /**
   * Shows what struck it.
   * @param scars Seen from above. Null: nothing did
   * @hot
   */
  scar(scars: Texture | null): void {
    if (scars === this._scars) return;

    this._scars = scars;
    for (const material of this._materials.values()) material.scar(scars);
  }

  protected _ownOf(shared: JetMaterial, stands: Matrix4): JetMaterial {
    const key = [
      shared.uuid,
      ...stands.elements.map((value) => value.toFixed(3)),
    ].join(" ");
    const known = this._materials.get(key);

    if (known) return known;

    const own = shared.coated(this._dark, this._light, stands);

    this._materials.set(key, own);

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
