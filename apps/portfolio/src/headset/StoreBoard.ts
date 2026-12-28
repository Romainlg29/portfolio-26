import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  type Raycaster,
  SRGBColorSpace,
} from "three";
import { ORDER, OVER_ALL } from "@/dogfight/vr/overlay";
import { type HardpointId, hardpointOf, useLoadout } from "@/jet/hardpoints";
import { type Anchor, useLabels } from "@/jet/hardpoints/useLabels";
import { hangAt } from "@/jet/labelActions";
import { currentRoute } from "@/router";
import { type Item, meetObject, type Met, type Panel } from "./panel";
import {
  BOARD,
  type Cell,
  cellAt,
  cellsAt,
  HEAD_PIXELS,
  heightOf,
} from "./storeCells";

const WIDTH_METERS = 0.75;
const HEIGHT_METERS = (WIDTH_METERS * BOARD.height) / BOARD.width;
/** As far as a hand reaches out, and low enough for one to point at it. */
const FROM_EYES_METERS = 1.1;
const UNDER_METERS = 0.18;
const INK = "#e8edf0";
const DIM = "#9aa4ab";
const GROUND = "rgba(8, 10, 12, 0.94)";
const DARK = "#080b0e";
const RIM = "#43484d";
const LIT = "#2a3238";
const FONT = '"B612", sans-serif';
const CORNER = 14;

type Key = Item & Cell;

/** Where there is nothing to press: the ray ends on the board all the same. */
const BLANK: Item = { name: null, press: () => {} };

const createKey = (id: HardpointId, cell: Cell): Key => ({
  ...cell,
  name: null,
  press: () => {
    if (cell.choice === "close") useLabels.getState().choose(null);
    else hangAt(id, cell.choice);
  },
});

/** The hardpoint that is being chosen for, while it is marked before one. */
const chosenAnchor = (): Anchor | null => {
  const { anchors, choosing } = useLabels.getState();

  if (choosing === null || currentRoute().station !== "jet") return null;

  return anchors.find(({ id }) => id === choosing) ?? null;
};

/** What fits on the hardpoint that was pressed, on a board before the eyes. */
export class StoreBoard
  extends Mesh<PlaneGeometry, MeshBasicMaterial>
  implements Panel
{
  protected readonly _context: CanvasRenderingContext2D;
  protected readonly _texture: CanvasTexture;
  protected _id: HardpointId | null = null;
  protected _keys: readonly Key[] = [];
  protected _lit: readonly (Item | null)[] = [];

  constructor() {
    const canvas = document.createElement("canvas");

    canvas.width = BOARD.width;
    canvas.height = BOARD.height;

    const texture = new CanvasTexture(canvas);

    texture.colorSpace = SRGBColorSpace;
    super(
      new PlaneGeometry(WIDTH_METERS, HEIGHT_METERS),
      new MeshBasicMaterial({ ...OVER_ALL, map: texture }),
    );
    this._context = canvas.getContext("2d")!;
    this._texture = texture;
    this.renderOrder = ORDER.visor;
    this.frustumCulled = false;
    this.visible = false;
  }

  meet(raycaster: Raycaster): Met | null {
    const hit = this.visible ? meetObject(raycaster, this) : null;

    if (!hit?.uv) return null;

    const x = hit.uv.x * BOARD.width;
    const y = (1 - hit.uv.y) * BOARD.height;

    // Under its last row there is no board
    if (y > heightOf(this._keys)) return null;

    return { item: cellAt(this._keys, x, y) ?? BLANK, distance: hit.distance };
  }

  light(items: readonly (Item | null)[]): void {
    const isSame = this._keys.every(
      (key) => items.includes(key) === this._lit.includes(key),
    );

    this._lit = items;
    if (!isSame) this._paint();
  }

  /** Comes before the eyes as a hardpoint is pressed, and stays there. */
  faceTo({ position }: PerspectiveCamera): void {
    const anchor = chosenAnchor();
    const id = anchor === null ? null : (anchor.id as HardpointId);

    if (id === this._id) return;

    this._id = id;
    this._keys =
      id === null ? [] : cellsAt(id).map((cell) => createKey(id, cell));
    this.visible = anchor !== null;
    if (!anchor) return;

    this.position
      .copy(anchor.at)
      .sub(position)
      .setLength(FROM_EYES_METERS)
      .add(position);
    this.position.y -= UNDER_METERS;
    this.lookAt(position);
    this._paint();
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this._texture.dispose();
  }

  protected _paint(): void {
    const { _context: context, _id: id } = this;

    if (id === null) return;

    context.clearRect(0, 0, BOARD.width, BOARD.height);
    context.fillStyle = GROUND;
    context.strokeStyle = RIM;
    context.lineWidth = 4;
    context.beginPath();
    context.roundRect(2, 2, BOARD.width - 4, heightOf(this._keys) - 4, CORNER);
    context.fill();
    context.stroke();
    context.textBaseline = "middle";
    context.textAlign = "left";
    context.fillStyle = INK;
    context.font = `600 54px ${FONT}`;
    context.fillText(hardpointOf(id).name, 40, HEAD_PIXELS / 2 + 6);

    const carried = useLoadout.getState().assignment[id] ?? null;

    for (const key of this._keys) this._paintKey(key, key.choice === carried);
    this._texture.needsUpdate = true;
  }

  protected _paintKey(key: Key, isOn: boolean): void {
    const { _context: context } = this;
    const { x, y, width, height, words, mass } = key;
    const isLit = this._lit.includes(key);
    const middle = y + height / 2;

    context.beginPath();
    context.roundRect(x, y, width, height, CORNER);
    context.fillStyle = isOn ? INK : isLit ? LIT : GROUND;
    context.fill();
    context.strokeStyle = isLit ? INK : RIM;
    context.lineWidth = isLit ? 6 : 3;
    context.stroke();
    context.fillStyle = isOn ? DARK : INK;
    context.font = `600 44px ${FONT}`;
    context.fillText(words, x + 24, mass === null ? middle : middle - 20);
    if (mass === null) return;

    if (!isOn) context.fillStyle = DIM;
    context.font = `32px ${FONT}`;
    context.fillText(mass, x + 24, middle + 30);
  }
}
