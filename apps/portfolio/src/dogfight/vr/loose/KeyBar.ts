import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Quaternion,
  type Raycaster,
  SRGBColorSpace,
  type Vector3,
} from "three";
import {
  GLASS_INK,
  type GlassBox,
  paintGlass,
  paintRim,
} from "@/headset/glass";
import { glowAsScreens, OVER_ALL } from "@/headset/overlay";
import { type Item, meetObject, type Met } from "@/headset/panel";
import type { ArrangeKey } from "../../hud/arrange/arrangeKeys";

/** In millimetres where it was made to be read from. */
const SIZE = { width: 640, height: 200 } as const;
const PIXEL_RATIO = 2;
const READ_METERS = 0.97;
/** Over what it belongs to, and under the name beside a hand. */
const ORDER = 1004;

const PADDING = 14;
const GAP = 8;
const TITLE_HEIGHT = 30;
const KEY = { height: 44, padding: 18 } as const;
const RADIUS = PADDING + KEY.height / 2;
const FONTS = {
  title: '400 16px "B612", sans-serif',
  key: '400 18px "B612", sans-serif',
} as const;

type BarKey = Item & { index: number };
type Row = { width: number; keys: { index: number; width: number }[] };

/** A bar of glass with some keys that a hand presses, and a line over them. */
export class KeyBar extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  protected readonly _context: CanvasRenderingContext2D;
  protected readonly _texture: CanvasTexture;
  /** One for each place, so that a hand knows that it still is on the same */
  protected readonly _items: BarKey[] = [];
  /** Between the keys: what is behind the bar is not taken by mistake */
  protected readonly _between: Item = { name: null, press: () => {} };
  protected _keys: readonly ArrangeKey[] = [];
  protected _boxes: readonly GlassBox[] = [];
  protected _bar: GlassBox = { x: 0, y: 0, width: 0, height: 0 };
  /** What it says now, to paint it only when that is something else */
  protected _said = "";

  constructor() {
    const canvas = document.createElement("canvas");

    canvas.width = SIZE.width * PIXEL_RATIO;
    canvas.height = SIZE.height * PIXEL_RATIO;

    const texture = new CanvasTexture(canvas);

    texture.colorSpace = SRGBColorSpace;
    super(
      // It hangs from the middle of its upper edge
      new PlaneGeometry(SIZE.width / 1000, SIZE.height / 1000).translate(
        0,
        -SIZE.height / 2000,
        0,
      ),
      new MeshBasicMaterial({ ...OVER_ALL, map: texture }),
    );
    this._context = canvas.getContext("2d")!;
    this._texture = texture;
    this.renderOrder = ORDER;
    this.frustumCulled = false;
    this.visible = false;
    glowAsScreens(this);
  }

  /** Shows some keys, and lights what the hands are on. Without any it is gone. */
  show(
    keys: readonly ArrangeKey[],
    title: string,
    items: readonly (Item | null)[],
  ): void {
    this._keys = keys;
    this.visible = keys.length > 0;
    if (!this.visible) return;

    const lit = this._items.map((item) => items.includes(item));
    const said = [title, ...keys.map(({ name }) => name), ...lit].join("|");

    if (said === this._said) return;

    this._said = said;
    this._paint(title, lit);
  }

  /** Hangs it under something, as large to the eyes as it is elsewhere. */
  hangUnder(place: Vector3, turn: Quaternion, meters: number): void {
    this.scale.setScalar(place.length() / READ_METERS);
    this.quaternion.copy(turn);
    this.position.set(0, -meters, 0).applyQuaternion(turn).add(place);
  }

  meet(raycaster: Raycaster): Met | null {
    const hit = this.visible ? meetObject(raycaster, this) : null;

    if (!hit?.uv) return null;

    const x = hit.uv.x * SIZE.width;
    const y = (1 - hit.uv.y) * SIZE.height;
    const isIn = (box: GlassBox): boolean =>
      x >= box.x &&
      x <= box.x + box.width &&
      y >= box.y &&
      y <= box.y + box.height;

    if (!isIn(this._bar)) return null;

    const index = this._boxes.findIndex(isIn);

    return {
      item: index < 0 ? this._between : this._itemAt(index),
      distance: hit.distance,
    };
  }

  override dispose(): void {
    this._texture.dispose();
    this.material.dispose();
    this.geometry.dispose();
  }

  protected _itemAt(index: number): Item {
    for (let next = this._items.length; next <= index; next += 1) {
      this._items.push({
        index: next,
        name: null,
        press: () => this._keys[next]?.press(),
      });
    }

    return this._items[index]!;
  }

  /** As many keys in a row as there is room for. */
  protected _breakRows(): readonly Row[] {
    const most = SIZE.width - PADDING * 2;
    const rows: Row[] = [];

    this._context.font = FONTS.key;
    for (const [index, { name }] of this._keys.entries()) {
      const width = this._context.measureText(name).width + KEY.padding * 2;
      const row = rows.at(-1);

      if (row && row.width + GAP + width <= most) {
        row.width += GAP + width;
        row.keys.push({ index, width });
      } else rows.push({ width, keys: [{ index, width }] });
    }

    return rows;
  }

  /** Finds each key its place, and the bar its size. */
  protected _layOut(title: string): void {
    const { _context: context } = this;
    const rows = this._breakRows();
    const middle = SIZE.width / 2;
    const boxes: GlassBox[] = [];
    let y = PADDING + TITLE_HEIGHT;

    for (const row of rows) {
      let x = middle - row.width / 2;

      for (const { index, width } of row.keys) {
        boxes[index] = { x, y, width, height: KEY.height };
        x += width + GAP;
      }
      y += KEY.height + GAP;
    }

    context.font = FONTS.title;

    const width = Math.min(
      Math.max(
        context.measureText(title).width + RADIUS,
        ...rows.map((row) => row.width),
      ) +
        PADDING * 2,
      SIZE.width,
    );

    this._boxes = boxes;
    this._bar = {
      x: middle - width / 2,
      y: 0,
      width,
      height: y - GAP + PADDING,
    };
  }

  protected _paint(title: string, lit: readonly boolean[]): void {
    const { _context: context } = this;

    this._layOut(title);
    context.setTransform(PIXEL_RATIO, 0, 0, PIXEL_RATIO, 0, 0);
    context.clearRect(0, 0, SIZE.width, SIZE.height);
    paintGlass(context, this._bar, RADIUS);
    paintRim(context, this._bar, RADIUS, 1.5);
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = GLASS_INK.bright;
    context.font = FONTS.title;
    context.fillText(
      title,
      SIZE.width / 2,
      PADDING + TITLE_HEIGHT / 2 - 3,
      this._bar.width - PADDING * 2,
    );
    context.font = FONTS.key;
    for (const [index, box] of this._boxes.entries()) {
      const { id, name } = this._keys[index]!;
      const isLit = lit[index] === true;
      const isMain = id === "done";

      paintGlass(
        context,
        box,
        KEY.height,
        isMain ? (isLit ? "mainLit" : "main") : isLit ? "lit" : "key",
      );
      context.fillStyle = isMain ? GLASS_INK.dark : GLASS_INK.bright;
      context.fillText(name, box.x + box.width / 2, box.y + box.height / 2 + 1);
    }
    this._texture.needsUpdate = true;
  }
}
