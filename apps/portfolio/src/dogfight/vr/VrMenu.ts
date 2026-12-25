import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Vector2,
} from "three";
import type { MenuKey, MenuPage } from "./pages";
import { ORDER, OVER_ALL } from "./overlay";
import { type KeyBox, MENU_SIZE, paintMenu } from "./paintMenu";

/** Nearer than the panels of the cockpit, which it is drawn over. */
const METERS_AWAY = 0.62;
const METERS_DOWN = 0.04;
const WIDTH_METERS = 0.6;
/** Paper white by day, after the picture's tones are set. */
const BRIGHTNESS = 1.5;

const signOf = (page: MenuPage, pointed: readonly string[]): string =>
  [
    page.title,
    page.foot,
    ...pointed,
    ...page.lines,
    ...page.keys.flat().map(({ name }) => name),
  ].join("\n");

/** The page's menus as a panel before the pilot, for a hand to point at. */
export class VrMenu extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  protected readonly _context: CanvasRenderingContext2D;
  protected readonly _texture: CanvasTexture;
  protected _boxes: readonly KeyBox[] = [];
  /** By its name, as a page is made anew each time */
  protected readonly _pointed: string[] = [];
  protected _sign = "";

  constructor() {
    const canvas = document.createElement("canvas");
    const { width, height } = MENU_SIZE;

    canvas.width = width;
    canvas.height = height;

    const texture = new CanvasTexture(canvas);

    texture.colorSpace = SRGBColorSpace;
    super(
      new PlaneGeometry(WIDTH_METERS, (WIDTH_METERS * height) / width),
      new MeshBasicMaterial({ ...OVER_ALL, map: texture }),
    );
    this.material.color.setScalar(BRIGHTNESS);
    this._context = canvas.getContext("2d")!;
    this._texture = texture;
    this.position.set(0, -METERS_DOWN, -METERS_AWAY);
    this.renderOrder = ORDER.menu;
  }

  /** Shows a page, painted again only if it is another. */
  show(page: MenuPage): void {
    const sign = signOf(page, this._pointed);

    if (sign === this._sign) return;

    this._sign = sign;
    this._boxes = paintMenu(this._context, page, this._pointed);
    this._texture.needsUpdate = true;
  }

  /** What is at a place of the panel, from its lower left corner, 0 to 1. */
  keyAt({ x, y }: Vector2): MenuKey | null {
    const left = x * MENU_SIZE.width;
    const top = (1 - y) * MENU_SIZE.height;
    const box = this._boxes.find(
      (candidate) =>
        left >= candidate.x &&
        left <= candidate.x + candidate.width &&
        top >= candidate.y &&
        top <= candidate.y + candidate.height,
    );

    return box?.key ?? null;
  }

  /** Marks what is pointed at, by one hand or both, from now on. */
  mark(keys: readonly (MenuKey | null)[]): void {
    this._pointed.length = 0;
    for (const key of keys) if (key) this._pointed.push(key.name);
  }

  override dispose(): void {
    this._texture.dispose();
    this.material.dispose();
    this.geometry.dispose();
  }
}
