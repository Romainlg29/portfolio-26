import { Box3, type PerspectiveCamera, Vector3 } from "three";
import { SEATS } from "../../combat/seats";
import { jetOf } from "../../combat/ShownFight";
import type { Staged } from "../ReplayCamera";
import { openTo, type Rig, UP } from "./Rig";

const DEGREES = 45;
/** What is left round the outermost jets. */
const SPARE_TIMES = 2.2;
const LEAST_METERS = 1400;
/** Of its height, how far to the south it stands, for north to be up. */
const LEANS = 0.45;
/** And how far to the north it looks: the jets are then not under its upper edge. */
const LOOKS_NORTH = 0.12;
/** How soon it follows as they part. */
const FOLLOWS_SECONDS = 1.2;
const LEAST_ZOOM = 0.25;
const MOST_ZOOM = 4;

const box = new Box3();
const middle = new Vector3();
const extent = new Vector3();
const target = new Vector3();

/** Looks down from so high that all jets are in the picture. */
export class AboveRig implements Rig {
  protected readonly _middle = new Vector3();
  protected _meters = LEAST_METERS;
  protected _zoom = 1;
  protected _isNew = true;

  cut(): void {
    this._isNew = true;
  }

  /** @param times Of the height there is: under 1 it comes nearer */
  zoom(times: number): void {
    this._zoom = Math.min(Math.max(this._zoom * times, LEAST_ZOOM), MOST_ZOOM);
  }

  /** @hot */
  place(
    camera: PerspectiveCamera,
    staged: Staged,
    _seconds: number,
    handSeconds: number,
  ): void {
    const { own } = staged;

    box.makeEmpty();
    for (const who of SEATS) {
      const jet = jetOf(staged, who);

      if (jet.isSeen) box.expandByPoint(jet.position);
    }
    if (box.isEmpty()) box.expandByPoint(own.position);
    box.getCenter(middle);
    box.getSize(extent);

    const across = Math.max(extent.x / camera.aspect, extent.z, extent.y);
    const reach = across / (2 * Math.tan((DEGREES * Math.PI) / 360));
    const meters = Math.max(reach * SPARE_TIMES, LEAST_METERS) * this._zoom;
    const share = this._isNew
      ? 1
      : 1 - Math.exp(-handSeconds / FOLLOWS_SECONDS);

    this._isNew = false;
    this._middle.lerp(middle, share);
    this._meters += (meters - this._meters) * share;
    target.subVectors(this._middle, own.position);
    target.z -= this._meters * LOOKS_NORTH;
    camera.position.copy(target);
    camera.position.y += this._meters;
    camera.position.z += this._meters * LEANS;
    camera.up.copy(UP);
    camera.lookAt(target);
    openTo(camera, DEGREES);
  }
}
