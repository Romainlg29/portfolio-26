import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  type PerspectiveCamera,
  Vector3,
} from "three";
import { attribute, varying, vertexIndex } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { jetOf } from "../combat/ShownFight";
import type { FlightReplay } from "../replay/FlightReplay";
import { PLACES_A_SECOND, type Track } from "../replay/FlightTracks";
import { TEAM_COLORS } from "../replay/teamColors";
import type { FilmedJet } from "../replay/roster";
import { useFlightReplay } from "../replay/useFlightReplay";

/** How long ago a ribbon begins. */
const SECONDS = 14;
const PLACES = SECONDS * PLACES_A_SECOND;
/** Eight jets, and as many missiles as are ever in the air. */
const RIBBONS = 20;
const POINTS = RIBBONS * (PLACES + 2);
/** Half as wide as it is seen, of the picture's height: about two pixels. */
const HALF_WIDTH = 0.0014;
/** At the thing itself. It is fainter the longer ago it was there. */
const OPACITY = 0.85;
/** Its light in the scene, where the sun is far over 1. */
const LIGHT = 1.6;

const colors = {
  own: new Color(TEAM_COLORS.own).multiplyScalar(LIGHT),
  friend: new Color(TEAM_COLORS.friend).multiplyScalar(LIGHT),
  foe: new Color(TEAM_COLORS.foe).multiplyScalar(LIGHT),
};

const NOBODY: readonly FilmedJet[] = [];

const before = new Vector3();
const point = new Vector3();
const along = new Vector3();
const towards = new Vector3();
const aside = new Vector3();

/**
 * Ribbons that always turn their flat side to the camera, all in one draw. Each
 * goes from where something was a while ago to where it is.
 */
export class PathRibbons extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  protected readonly _places: BufferAttribute;
  /** Red, green, blue, and how much of it covers what is behind */
  protected readonly _inks: BufferAttribute;
  protected readonly _order: BufferAttribute;
  /** Whose ribbon is drawn just now, and from where it is seen */
  protected readonly _drawn = {
    track: null as Track | null,
    position: point,
    color: colors.own,
  };
  /** Points and corners that are written yet */
  protected _count = 0;
  protected _corners = 0;
  /** Half of a ribbon's width a metre from the camera, for its lens */
  protected _width = 0;

  constructor() {
    const geometry = new BufferGeometry();

    super(
      geometry,
      new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        side: DoubleSide,
      }),
    );
    this._places = new BufferAttribute(new Float32Array(POINTS * 2 * 3), 3);
    this._inks = new BufferAttribute(new Float32Array(POINTS * 2 * 4), 4);
    this._order = new BufferAttribute(new Uint16Array(POINTS * 6), 1);
    this._places.setUsage(DynamicDrawUsage);
    this._inks.setUsage(DynamicDrawUsage);
    this._order.setUsage(DynamicDrawUsage);
    geometry.setAttribute("position", this._places);
    geometry.setAttribute("ink", this._inks);
    geometry.setIndex(this._order);
    geometry.setDrawRange(0, 0);
    this.frustumCulled = false;
    this.renderOrder = 2;
    this.visible = false;

    const ink = attribute<"vec4">("ink", "vec4");
    // Its two sides are points in turn. The last pixel fades: nothing else smooths
    // the edges of what is seen through
    const across = varying(vertexIndex.mod(2).toFloat());
    const edge = across.min(across.oneMinus()).div(across.fwidth()).saturate();

    this.material.colorNode = ink.xyz;
    this.material.opacityNode = ink.w.mul(edge);
  }

  /**
   * `rows` is how many pixels high the picture is.
   * @hot
   */
  follow(film: FlightReplay, camera: PerspectiveCamera, rows: number): void {
    const { flight } = useFlightReplay.getState();
    // Half a pixel more on each side, as the last one fades
    const half = HALF_WIDTH + 0.5 / rows;

    this._count = 0;
    this._corners = 0;
    this._width =
      (half * 2 * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom;
    for (const { who, team } of flight?.jets ?? NOBODY) {
      const { isSeen, position } = jetOf(film, who);

      if (!isSeen) continue;

      this._choose(film.tracks.jets.get(who), position, colors[team]);
      this._draw(film, camera);
    }
    for (const id of film.missiles.keys()) {
      const track = film.tracks.missiles.get(id);
      const color = colors[film.teamOfMissile(id)];

      this._choose(track, film.missiles.get(id)!.follower.position, color);
      this._draw(film, camera);
    }
    this._places.needsUpdate = true;
    this._inks.needsUpdate = true;
    this._order.needsUpdate = true;
    this.geometry.setDrawRange(0, this._corners);
  }

  free(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  /** @hot */
  protected _choose(
    track: Track | undefined,
    position: Vector3,
    color: Color,
  ): void {
    const { _drawn: drawn } = this;

    drawn.track = track ?? null;
    drawn.position = position;
    drawn.color = color;
  }

  /**
   * From the places that are behind it to where it is just now.
   * @hot
   */
  protected _draw(film: FlightReplay, camera: PerspectiveCamera): void {
    const { track, position, color } = this._drawn;

    if (!track) return;

    const { seconds, own } = film;
    const now = Math.min(seconds * PLACES_A_SECOND, track.until - 1);
    const last = Math.floor(now);
    const first = Math.max(last - PLACES, track.from);

    if (this._count + PLACES + 2 > POINTS) return;

    let isFirst = true;

    for (let i = first; i <= last + 1; i += 1) {
      // The last is where it is now, and not where it will be
      const isLast = i === last + 1;

      if (!isLast && !track.isAt(i)) {
        isFirst = true;
        continue;
      }
      if (isLast) point.copy(position);
      else track.write(point, i);
      point.sub(own.position);

      const age = Math.max(now - i, 0) / PLACES;

      this._addPoint(camera, isFirst, color, OPACITY * (1 - age) ** 1.5);
      isFirst = false;
    }
  }

  /** @hot */
  protected _addPoint(
    camera: PerspectiveCamera,
    isFirst: boolean,
    color: Color,
    opacity: number,
  ): void {
    const { _count: count, _places: places, _inks: inks } = this;

    towards.subVectors(camera.position, point);

    // The first has no way behind it yet to be across of
    const half = isFirst ? 0 : towards.length() * this._width;

    if (!isFirst) along.subVectors(point, before);
    aside.crossVectors(along, towards).normalize().multiplyScalar(half);
    before.copy(point);
    for (let side = 0; side < 2; side += 1) {
      const index = count * 2 + side;

      if (side === 0) point.add(aside);
      else point.addScaledVector(aside, -2);
      places.setXYZ(index, point.x, point.y, point.z);
      inks.setXYZW(index, color.r, color.g, color.b, opacity);
    }
    this._count += 1;
    if (!isFirst) this._join(count * 2);
  }

  /** Two triangles from the point before to this one. */
  protected _join(from: number): void {
    const { _order: order } = this;

    for (const corner of CORNERS) {
      order.setX(this._corners, from + corner);
      this._corners += 1;
    }
  }
}

/** From the first of a point's two, back to the two of the one before it. */
const CORNERS = [-2, -1, 0, 0, -1, 1] as const;
