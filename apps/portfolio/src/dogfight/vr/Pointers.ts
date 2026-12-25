import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector3,
} from "three";
import type { MenuKey } from "./pages";
import { ORDER, OVER_ALL } from "./overlay";
import type { VrMenu } from "./VrMenu";

/** How far a ray is drawn that meets nothing. */
const REACH_METERS = 1.2;
const THICKNESS_METERS = 0.0025;

type Pointer = {
  readonly ray: Mesh<BoxGeometry, MeshBasicMaterial>;
  source: XRInputSource | null;
  key: MenuKey | null;
};

/**
 * A ray from each hand, held or bare, to choose from the menu with. It is of
 * the wearer's room, as their hands are.
 */
export class Pointers extends Group {
  protected readonly _session: XRSession;
  protected readonly _menu: VrMenu;
  protected readonly _pointers: readonly Pointer[];
  protected readonly _geometry = new BoxGeometry(1, 1, 1).translate(0, 0, -0.5);
  protected readonly _material = new MeshBasicMaterial({
    ...OVER_ALL,
    opacity: 0.7,
  });
  protected readonly _raycaster = new Raycaster();
  protected readonly _direction = new Vector3();

  constructor(session: XRSession, menu: VrMenu) {
    super();
    this._session = session;
    this._menu = menu;
    this._pointers = [0, 1].map(() => {
      const ray = new Mesh(this._geometry, this._material);

      ray.renderOrder = ORDER.ray;
      ray.frustumCulled = false;
      ray.scale.set(THICKNESS_METERS, THICKNESS_METERS, REACH_METERS);
      this.add(ray);

      return { ray, source: null, key: null };
    });
    session.addEventListener("select", this._select);
  }

  /**
   * Takes in where the hands point.
   * @hot
   */
  track(frame: XRFrame, space: XRReferenceSpace): void {
    const { inputSources } = this._session;

    for (let index = 0; index < this._pointers.length; index += 1) {
      const pointer = this._pointers[index]!;
      const source = inputSources[index] ?? null;
      const pose = source && frame.getPose(source.targetRaySpace, space);

      pointer.source = pose ? source : null;
      pointer.ray.visible = Boolean(pose);
      if (!pose) continue;

      const { position, orientation } = pose.transform;

      pointer.ray.position.set(position.x, position.y, position.z);
      pointer.ray.quaternion.set(
        orientation.x,
        orientation.y,
        orientation.z,
        orientation.w,
      );
    }
  }

  /** Finds what each points at, once the cockpit is where it is to be drawn. */
  point(): void {
    for (const pointer of this._pointers) pointer.key = this._keyOf(pointer);
    this._menu.mark(this._pointers.map(({ key }) => key));
  }

  override dispose(): void {
    this._session.removeEventListener("select", this._select);
    this._geometry.dispose();
    this._material.dispose();
  }

  protected _keyOf({ ray, source }: Pointer): MenuKey | null {
    ray.scale.z = REACH_METERS;
    if (!source) return null;

    const { _raycaster: raycaster, _direction: direction } = this;

    ray.updateWorldMatrix(true, false);
    raycaster.ray.origin.setFromMatrixPosition(ray.matrixWorld);
    raycaster.ray.direction.copy(
      direction.set(0, 0, -1).transformDirection(ray.matrixWorld),
    );

    const [hit] = raycaster.intersectObject(this._menu, false);

    if (!hit?.uv) return null;

    ray.scale.z = hit.distance;

    return this._menu.keyAt(hit.uv);
  }

  /** A press of the trigger, or two fingertips of a bare hand together. */
  protected readonly _select = ({ inputSource }: XRInputSourceEvent): void => {
    if (!this.visible) return;

    const pointer = this._pointers.find(({ source }) => source === inputSource);

    pointer?.key?.press();
  };
}
