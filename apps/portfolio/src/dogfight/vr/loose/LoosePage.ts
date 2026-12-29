import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  type PlaneGeometry,
  type Raycaster,
  SRGBColorSpace,
} from "three";
import { Painter } from "@/consoles/Painter";
import type { Region } from "@/consoles/regions";
import type { LoosePage as PageName } from "@/deck/arrangement";
import { cutWindow, paintRim } from "@/headset/glass";
import { type Item, meetObject, type Met } from "@/headset/panel";
import { ORDER, OVER_ALL } from "@/headset/overlay";
import type { Blueprint } from "@/jet/blueprint";
import { pageOf } from "@/jet/cockpit/paintWideScreen";
import { paintLonePane } from "@/jet/cockpit/pages/panes";
import { whileLit } from "@/jet/cockpit/screenPower";
import { screenGlow } from "@/scene/leaveLight";
import { playCue } from "@/sound/cues";
import { createScreen } from "../pictureScreen";
import { WINDOW_RADIUS } from "./ThingFrame";

/** In the units of the cockpit's screens. */
const PAGE = { width: 334, height: 214, margin: 16 } as const;
const PIXEL_RATIO = 2;
/** A little of the world comes through it. */
const OPACITY = 0.92;
const BRIGHTNESS = 1.3;
/** A page is drawn no more often than this, however quick it is on the screen. */
const LEAST_MILLISECONDS = 150;
const LEAST_STILL = 1000;

type PageItem = Item & { regionId: string };

/** One page of the wide screen, out of it: drawn by itself, and it answers. */
export class LoosePage extends Mesh<PlaneGeometry, MeshBasicMaterial> {
  readonly page: PageName;
  protected readonly _painter: Painter;
  protected readonly _texture: CanvasTexture;
  protected readonly _items = new Map<string, PageItem>();
  protected _lit: string | null = null;
  protected _drawnAt = -Infinity;

  constructor(page: PageName) {
    const canvas = document.createElement("canvas");

    canvas.width = PAGE.width * PIXEL_RATIO;
    canvas.height = PAGE.height * PIXEL_RATIO;

    const texture = new CanvasTexture(canvas);

    texture.colorSpace = SRGBColorSpace;
    texture.generateMipmaps = false;
    // As a picture that was drawn: its first row is at the top
    texture.flipY = false;
    super(
      createScreen(PAGE.width, PAGE.height),
      new MeshBasicMaterial({ ...OVER_ALL, map: texture }),
    );
    this.page = page;
    this.renderOrder = ORDER.picture;
    this.frustumCulled = false;
    this._texture = texture;
    this._painter = new Painter(canvas.getContext("2d")!, PAGE.width);
  }

  /** How long it has been due, in milliseconds: less than nothing if it is not. */
  lateness(milliseconds: number): number {
    const { live } = pageOf(this.page, null);
    const pace = Math.max(
      live?.milliseconds ?? LEAST_STILL,
      LEAST_MILLISECONDS,
    );

    return milliseconds - this._drawnAt - pace;
  }

  /** Has it glow by the light there is now, or it would dazzle until it is drawn. */
  glow(): void {
    this.material.color.setScalar(BRIGHTNESS * screenGlow.value);
  }

  draw(milliseconds: number, blueprint: Blueprint | null): void {
    const { _painter: painter, page } = this;
    const { width, height, margin } = PAGE;

    this._drawnAt = milliseconds;
    painter.begin(height, { activeId: this._lit, query: "" });
    whileLit(() => {
      paintLonePane(
        painter,
        page,
        {
          x: margin,
          y: margin * 0.6,
          width: width - margin * 2,
          height: height - margin * 1.6,
        },
        blueprint,
      );

      return 0;
    })(painter, 0);

    const glass = { x: 0, y: 0, width, height };

    cutWindow(painter.context, glass, WINDOW_RADIUS, OPACITY);
    paintRim(painter.context, glass, WINDOW_RADIUS, 1.5);
    painter.end();
    this._texture.needsUpdate = true;
  }

  /** What there is to press on it where a ray goes, or null for its bare glass. */
  meet(raycaster: Raycaster): Met | null {
    const hit = meetObject(raycaster, this);

    if (!hit?.uv) return null;

    const at = { x: hit.uv.x * PAGE.width, y: hit.uv.y * PAGE.height };
    const region = this._painter.regions.findLast(
      ({ x, y, width, height }) =>
        at.x >= x && at.x < x + width && at.y >= y && at.y < y + height,
    );

    return region
      ? { item: this._itemOf(region), distance: hit.distance }
      : null;
  }

  /** Has what the hands are on be lit, if that is on this page. */
  light(items: readonly (Item | null)[]): void {
    const lit =
      [...this._items.values()].find((item) => items.includes(item))
        ?.regionId ?? null;

    if (lit === this._lit) return;

    this._lit = lit;
    this._drawnAt = -Infinity;
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this._texture.dispose();
  }

  /** The same one for as long as a hand is on the same thing. */
  protected _itemOf({ id }: Region): Item {
    const known = this._items.get(id);

    if (known) return known;

    const item = { name: null, regionId: id, press: () => this._press(id) };

    this._items.set(id, item);

    return item;
  }

  protected _press(id: string): void {
    const region = this._painter.regions.find((found) => found.id === id);

    if (!region) return;

    playCue("tile");
    region.activate();
    // What it changed is seen at once
    this._drawnAt = -Infinity;
  }
}
