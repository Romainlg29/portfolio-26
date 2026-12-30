import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Raycaster,
  SRGBColorSpace,
} from "three";
import { type GlassBox, paintGlass, paintRim } from "./glass";
import { glowAsScreens, OVER_ALL } from "./overlay";
import { type Item, meetObject, type Met, type Panel } from "./panel";

const PIXEL_RATIO = 2;
const RIM = 1.5;
/** Over what it belongs to, and under the name beside a hand. */
const ORDER = 1004;

/** A piece of the glass, with what is on it. */
export type Pane = GlassBox & { radius: number };

/** What a hand presses on a board. */
export type Part = GlassBox & {
  /** Its own on the board, for a hand to know that it still is on the same */
  id: string;
  /** Said beside the hand, where the part itself only has an icon */
  says: string | null;
  press: () => void;
  take?: Item["take"];
  letGo?: Item["letGo"];
  paint: (context: CanvasRenderingContext2D, isLit: boolean) => void;
};

export type Layout = {
  panes: readonly Pane[];
  parts: readonly Part[];
  /** Draws what is only to be read, over the panes */
  paint?: (context: CanvasRenderingContext2D) => void;
};

type BoardOptions = {
  /** In millimetres, where it is a metre away */
  width: number;
  height: number;
  /** Which of its heights it hangs by: 0 is its upper edge, and 1 its lower one */
  hangsBy?: number;
};

export const NOTHING: Layout = { panes: [], parts: [] };

const isIn = (box: GlassBox, x: number, y: number): boolean =>
  x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;

/**
 * Panes of dimmed glass with parts that a hand presses. What it is made of is
 * laid out by whoever shows it, and painted only once it is something else.
 */
export class GlassBoard
  extends Mesh<PlaneGeometry, MeshBasicMaterial>
  implements Panel
{
  readonly size: Readonly<{ width: number; height: number }>;
  protected readonly _context: CanvasRenderingContext2D;
  protected readonly _texture: CanvasTexture;
  protected readonly _items = new Map<string, Item>();
  /** Beside the parts: what is behind the board is not taken by mistake */
  protected readonly _between: Item = { name: null, press: () => {} };
  protected _layout: Layout = NOTHING;
  protected _said: string | null = null;
  protected _lit: ReadonlySet<string> = new Set();

  constructor({ width, height, hangsBy = 0.5 }: BoardOptions) {
    const canvas = document.createElement("canvas");

    canvas.width = width * PIXEL_RATIO;
    canvas.height = height * PIXEL_RATIO;

    const texture = new CanvasTexture(canvas);

    texture.colorSpace = SRGBColorSpace;
    super(
      new PlaneGeometry(width / 1000, height / 1000).translate(
        0,
        ((hangsBy - 0.5) * height) / 1000,
        0,
      ),
      new MeshBasicMaterial({ ...OVER_ALL, map: texture }),
    );
    this.size = { width, height };
    this._context = canvas.getContext("2d")!;
    this._texture = texture;
    this.renderOrder = ORDER;
    this.frustumCulled = false;
    this.visible = false;
    glowAsScreens(this);
  }

  get parts(): readonly Part[] {
    return this._layout.parts;
  }

  /**
   * Has other things on it. Without any pane it is gone.
   * @param said All that it says: the same again is not laid out anew
   */
  show(said: string, lay: () => Layout): void {
    if (said === this._said) return;

    this._said = said;
    this._layout = lay();
    this.visible = this._layout.panes.length > 0;
    if (this.visible) this._paint();
  }

  meet(raycaster: Raycaster): Met | null {
    const hit = this.visible ? meetObject(raycaster, this) : null;

    if (!hit?.uv) return null;

    const x = hit.uv.x * this.size.width;
    const y = (1 - hit.uv.y) * this.size.height;
    const part = this.parts.findLast((one) => isIn(one, x, y));

    if (part) return { item: this.itemOf(part.id), distance: hit.distance };

    return this._layout.panes.some((pane) => isIn(pane, x, y))
      ? { item: this._between, distance: hit.distance }
      : null;
  }

  light(items: readonly (Item | null)[]): void {
    if (!this.visible) return;

    const lit = this.parts.filter(({ id }) => {
      const item = this._items.get(id);

      return item !== undefined && items.includes(item);
    });

    if (
      lit.length === this._lit.size &&
      lit.every(({ id }) => this._lit.has(id))
    ) {
      return;
    }

    this._lit = new Set(lit.map(({ id }) => id));
    this._paint();
  }

  /** What a hand has while it is on a part, whatever the part does by then. */
  itemOf(id: string): Item {
    const known = this._items.get(id);

    if (known) return known;

    const partOf = (): Part | undefined =>
      this.parts.find((part) => part.id === id);
    const item: Item = {
      get name() {
        return partOf()?.says ?? null;
      },
      press: () => partOf()?.press(),
      take: (raycaster) => partOf()?.take?.(raycaster),
      letGo: () => partOf()?.letGo?.(),
    };

    this._items.set(id, item);

    return item;
  }

  override dispose(): void {
    this._texture.dispose();
    this.material.dispose();
    this.geometry.dispose();
  }

  protected _paint(): void {
    const { _context: context, _layout: layout, size } = this;

    context.setTransform(PIXEL_RATIO, 0, 0, PIXEL_RATIO, 0, 0);
    context.clearRect(0, 0, size.width, size.height);
    for (const pane of layout.panes) {
      paintGlass(context, pane, pane.radius);
      paintRim(context, pane, pane.radius, RIM);
    }
    layout.paint?.(context);
    for (const { id, paint } of layout.parts) {
      paint(context, this._lit.has(id));
    }
    this._texture.needsUpdate = true;
  }
}
