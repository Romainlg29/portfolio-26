import {
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import {
  type Arrangement,
  type Item,
  ITEMS,
  PLAIN_ITEM,
} from "@/deck/arrangement";
import { ORDER, OVER_ALL } from "@/headset/overlay";
import { screenGlow } from "@/scene/leaveLight";
import { roomOf, SHEET, Sheet, slotOf } from "../../hud/Sheet";
import { type Head, hang } from "./hang";

/** As the display itself has it. */
const BRIGHTNESS = 1.6;

/** The part of the sheet that an item is on, about the point it grows from. */
const createPart = (item: Item): PlaneGeometry => {
  const { left, right, top, bottom } = slotOf(item);
  const plane = new PlaneGeometry(right - left, bottom - top);
  const { uv } = plane.attributes;

  for (let corner = 0; corner < uv!.count; corner += 1) {
    uv!.setXY(
      corner,
      (left + uv!.getX(corner) * (right - left)) / SHEET.width,
      1 - (bottom - uv!.getY(corner) * (bottom - top)) / SHEET.height,
    );
  }

  return plane;
};

/** What the pilot has taken off the helmet's display, each where it hangs. */
export class HungItems extends Group {
  readonly sheet: Sheet;
  protected readonly _texture: CanvasTexture;
  protected readonly _material: MeshBasicMaterial;
  protected readonly _parts: ReadonlyMap<Item, Mesh<PlaneGeometry>>;
  protected _hadAny = false;

  constructor() {
    super();

    const canvas = document.createElement("canvas");

    this.sheet = new Sheet(canvas.getContext("2d")!);
    this._texture = new CanvasTexture(canvas);
    this._texture.colorSpace = SRGBColorSpace;
    this._texture.generateMipmaps = false;
    this._material = new MeshBasicMaterial({ ...OVER_ALL, map: this._texture });
    this._parts = new Map(
      ITEMS.map((item) => {
        const part = new Mesh(createPart(item), this._material);

        part.renderOrder = ORDER.visor;
        part.frustumCulled = false;
        part.visible = false;
        this.add(part);

        return [item, part];
      }),
    );
  }

  /** What a ray can meet of an item, or null while it is not hung. */
  partOf(item: Item): Mesh | null {
    const part = this._parts.get(item)!;

    return part.visible ? part : null;
  }

  /**
   * Hangs each in its place.
   * @param isDue Whether the display is painted in this frame. The sheet is every
   * other time: it has numbers, and no marks that have to stay on the world
   * @hot
   */
  follow(
    { items, text }: Arrangement,
    head: Head | null,
    isDue: boolean,
  ): void {
    let hasAny = false;

    for (const item of ITEMS) {
      const part = this._parts.get(item)!;
      const { hung, size } = items[item] ?? PLAIN_ITEM;

      part.visible = hung !== null;
      if (!hung) continue;

      hasAny = true;
      hang(part, hung, size * text, head);
    }
    if (isDue) this.sheet.isDue = !this.sheet.isDue;
    // Wiped once more after the last is gone. Without any it costs nothing
    if (isDue && this.sheet.isDue && (hasAny || this._hadAny)) {
      this._texture.needsUpdate = true;
    }
    this._hadAny = hasAny;
    this._material.color.setScalar(BRIGHTNESS * screenGlow.value);
  }

  override dispose(): void {
    this._texture.dispose();
    this._material.dispose();
    for (const part of this._parts.values()) part.geometry.dispose();
  }
}

/** How far the middle of an item is from the point that it is drawn from. */
export const middleOf = (item: Item): { x: number; y: number } => {
  const { left, right, top, bottom } = roomOf(item);

  return { x: (left + right) / 2, y: (top + bottom) / 2 };
};
