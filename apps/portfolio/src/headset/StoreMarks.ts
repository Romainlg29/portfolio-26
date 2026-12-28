import {
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  type Raycaster,
  SRGBColorSpace,
  Vector3,
} from "three";
import { ORDER, OVER_ALL } from "@/dogfight/vr/overlay";
import { hardpoints, useLoadout } from "@/jet/hardpoints";
import { isBehindBody } from "@/jet/hardpoints/behindBody";
import { describeLabel, nameOfLabel } from "@/jet/hardpoints/labels";
import {
  type Anchor,
  type LabelId,
  useLabels,
} from "@/jet/hardpoints/useLabels";
import { pressLabel } from "@/jet/labelActions";
import { currentRoute } from "@/router";
import type { Item, Met, Panel } from "./panel";

/** Each of the hardpoints, and the bay as one. */
const MOST = hardpoints.length + 1;
/** How wide one is a metre away, and how much more when a hand is on it. */
const SIZE = 0.036;
const LIT_SIZE = 0.054;
/** How far beside one a hand still has it, a metre away. */
const REACH = 0.024;
const REST = new Color("#b4bac1");
const LIT = new Color("#ffffff");
const TEXTURE_PIXELS = 128;

const NONE: readonly Anchor[] = [];

const matrix = new Matrix4();
const size = new Vector3();

type Mark = Item & { at: Vector3 };

const createMark = ({ id, at }: Anchor): Mark => ({
  at,
  get name() {
    return wordsFor(id);
  },
  press: () => pressLabel(id),
});

const wordsFor = (id: LabelId): string =>
  `${nameOfLabel(id)}: ${describeLabel(useLoadout.getState().assignment, id)}`;

/** The page's own marker: a small square on its corner. */
const paintDiamond = (): CanvasTexture => {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const half = TEXTURE_PIXELS / 2;
  const side = half * 1.2;

  canvas.width = TEXTURE_PIXELS;
  canvas.height = TEXTURE_PIXELS;
  context.translate(half, half);
  context.rotate(Math.PI / 4);
  context.fillStyle = "rgba(5, 6, 7, 0.7)";
  context.fillRect(-side / 2, -side / 2, side, side);
  context.lineWidth = 12;
  context.strokeStyle = "#ffffff";
  context.strokeRect(-side / 2, -side / 2, side, side);
  context.fillStyle = "#ffffff";
  context.fillRect(-side / 8, -side / 8, side / 4, side / 4);

  const texture = new CanvasTexture(canvas);

  texture.colorSpace = SRGBColorSpace;

  return texture;
};

/**
 * The hardpoints' markers for a headset, where the page's own are not seen.
 * They are all drawn at once, as large at any distance, and not through the jet.
 */
export class StoreMarks
  extends InstancedMesh<PlaneGeometry, MeshBasicMaterial>
  implements Panel
{
  protected _anchors: readonly Anchor[] = [];
  protected _marks: readonly Mark[] = [];
  /** Those that the jet does not hide */
  protected readonly _seen = new Set<Mark>();
  protected _lit: readonly (Item | null)[] = [];

  constructor() {
    super(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ ...OVER_ALL, map: paintDiamond() }),
      MOST,
    );
    for (let i = 0; i < MOST; i += 1) this.setColorAt(i, REST);
    this.instanceMatrix.setUsage(DynamicDrawUsage);
    this.instanceColor!.setUsage(DynamicDrawUsage);
    this.renderOrder = ORDER.words;
    this.frustumCulled = false;
    this.visible = false;
  }

  /** The nearest to the ray, of those that are near enough. */
  meet({ ray }: Raycaster): Met | null {
    let first: Mark | null = null;
    let nearest = REACH;

    if (!this.visible) return null;
    for (const mark of this._seen) {
      const beside =
        ray.distanceToPoint(mark.at) / ray.origin.distanceTo(mark.at);

      if (beside >= nearest) continue;
      first = mark;
      nearest = beside;
    }

    return first && { item: first, distance: ray.origin.distanceTo(first.at) };
  }

  light(items: readonly (Item | null)[]): void {
    this._lit = items;
  }

  /**
   * Turns them to the eyes, and leaves out those behind the jet.
   * @hot
   */
  faceTo(camera: PerspectiveCamera): void {
    this._follow();
    this._seen.clear();

    let count = 0;

    for (const mark of this._marks) {
      if (isBehindBody(camera.position, mark.at)) continue;

      const isLit = this._lit.includes(mark);
      const meters = camera.position.distanceTo(mark.at);

      this._seen.add(mark);
      matrix.makeRotationFromQuaternion(camera.quaternion);
      matrix.scale(size.setScalar(meters * (isLit ? LIT_SIZE : SIZE)));
      matrix.setPosition(mark.at);
      this.setMatrixAt(count, matrix);
      this.setColorAt(count, isLit ? LIT : REST);
      count += 1;
    }

    this.count = count;
    this.visible = count > 0;
    this.instanceMatrix.needsUpdate = true;
    this.instanceColor!.needsUpdate = true;
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
    super.dispose();
  }

  /** Marks what there is to mark: nothing while one is being chosen for. */
  protected _follow(): void {
    const { anchors, choosing } = useLabels.getState();
    const isThere = currentRoute().station === "jet" && choosing === null;
    const shown = isThere ? anchors : NONE;

    if (shown === this._anchors) return;

    this._anchors = shown;
    this._marks = shown.map((anchor) => createMark(anchor));
  }
}
