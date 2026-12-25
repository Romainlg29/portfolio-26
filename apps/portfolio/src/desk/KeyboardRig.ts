import { type BufferGeometry, Mesh, type Texture } from "three";
import { attribute, int, positionLocal, uniformArray, vec3 } from "three/tsl";
import type { BakedMaterial } from "@/hangar";
import type { KeyPart } from "./deskParts";
import { joinKeys, keyOfFace } from "./keyboardGeometry";
import { KeySprings } from "./KeySprings";

/** The desk's keyboard: one mesh whose keys go down one by one. */
export class KeyboardRig {
  readonly mesh: Mesh;
  protected readonly _material: BakedMaterial;
  protected readonly _springs: KeySprings;
  protected readonly _depths: number[];
  protected readonly _codes: readonly string[];
  protected readonly _indexes: ReadonlyMap<string, number>;

  constructor(keys: readonly KeyPart[]) {
    this._codes = keys.map(({ code }) => code);
    this._indexes = new Map(this._codes.map((code, index) => [code, index]));
    this._springs = new KeySprings(keys.length);
    this._depths = Array.from(keys, () => 0);

    this._material = keys[0]!.mesh.material as BakedMaterial;

    const key = attribute<"vec2">("key", "vec2");
    const depth = uniformArray<"float">(this._depths, "float").element(
      int(key.x),
    );

    this._material.positionNode = positionLocal.sub(
      vec3(0, depth.mul(key.y), 0),
    );
    this.mesh = new Mesh<BufferGeometry>(joinKeys(keys), this._material);
  }

  /** Prints other legends on the caps, laid out as the ones they came with. */
  print(legends: Texture): void {
    const { glowMap } = this._material;

    if (glowMap === null) return;

    // One of another size does not go in the place that the first has on the card
    glowMap.dispose();
    glowMap.image = legends.image;
    glowMap.needsUpdate = true;
  }

  /** Sinks a key, if the keyboard has it. Returns whether it does. */
  press(code: string): boolean {
    const index = this._indexes.get(code);

    if (index === undefined) return false;

    this._springs.press(index);

    return true;
  }

  release(code: string): void {
    const index = this._indexes.get(code);

    if (index !== undefined) this._springs.release(index);
  }

  releaseAll(): void {
    this._springs.releaseAll();
  }

  /** The code of the key at a face, for a ray that hit the mesh. */
  codeAt(faceIndex: number): string {
    return this._codes[keyOfFace(this.mesh.geometry, faceIndex)]!;
  }

  /**
   * Moves the keys by a frame.
   * @returns Whether any is still moving
   * @hot
   */
  update(deltaSeconds: number): boolean {
    const isMoving = this._springs.step(deltaSeconds);
    const { depths } = this._springs;

    for (let i = 0; i < depths.length; i += 1) this._depths[i] = depths[i]!;

    return isMoving;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
  }
}
