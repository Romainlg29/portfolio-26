import { type PerspectiveCamera, Vector3 } from "three";
import type { GroundHeight } from "../combat/wreckOf";
import { jetOf } from "../combat/ShownFight";
import type { FlightReplay, Overlay } from "./FlightReplay";
import { PLACES_A_SECOND, type Track } from "./FlightTracks";
import { TEAM_COLORS } from "./teamColors";
import type { FilmedJet } from "./roster";
import { useFlightReplay } from "./useFlightReplay";

const DRAWS_EVERY_MILLISECONDS = 66;
/** Of the land under it: finer is not to be seen on so small a map. */
const LAND_PIXELS = 128;
const SEA = [14, 22, 32] as const;
const LAND = [58, 64, 66] as const;
/** What the highest land adds to that. */
const HIGHEST_METERS = 2600;
const HIGHEST_ADDS = 110;
/** Round all that was flown over. */
const SPARE_SHARE = 0.12;
const LEAST_METERS = 4000;
/** How much of what a jet flew stays bright behind it. */
const BRIGHT_PLACES = 12 * PLACES_A_SECOND;
/** Each side of the picture that the camera has, on the map. */
const SIGHT_PIXELS = 26;
const PRESS_WITHIN_PIXELS = 28;

const place = new Vector3();

type Square = { left: number; top: number; meters: number };

/** The flight from above, north up: who is where, and how they came there. */
export class FilmMap implements Overlay {
  protected readonly _canvas: HTMLCanvasElement;
  protected readonly _pen: CanvasRenderingContext2D;
  protected readonly _land = document.createElement("canvas");
  protected readonly _groundHeight: GroundHeight;
  protected _square: Square | null = null;
  protected _drawnAt = -Infinity;

  constructor(canvas: HTMLCanvasElement, groundHeight: GroundHeight) {
    this._canvas = canvas;
    this._pen = canvas.getContext("2d")!;
    this._groundHeight = groundHeight;
  }

  show(camera: PerspectiveCamera, film: FlightReplay): void {
    const now = performance.now();
    const isEarly = now - this._drawnAt < DRAWS_EVERY_MILLISECONDS;
    const { flight } = useFlightReplay.getState();

    if (isEarly || !flight || !film.tracks.isWhole) return;

    this._drawnAt = now;
    this._square ??= this._survey(film);

    const { _pen: pen, _canvas: canvas } = this;
    const pixels = this._fit();

    pen.imageSmoothingEnabled = true;
    pen.drawImage(this._land, 0, 0, canvas.width, canvas.height);
    pen.lineWidth = 1.5 * pixels;
    pen.lineJoin = "round";
    for (const [id, track] of film.tracks.missiles) {
      pen.strokeStyle = TEAM_COLORS[film.teamOfMissile(id)];
      this._drawMissileWay(track, film);
    }
    for (const jet of flight.jets) this._drawJetWay(jet, film);
    this._drawSight(camera, film, pixels);
    for (const jet of flight.jets) this._drawJet(jet, film, pixels);
  }

  /** The jet at a place on the map, from its left and its top, or null. */
  jetAt(x: number, y: number, film: FlightReplay): FilmedJet | null {
    const { flight } = useFlightReplay.getState();
    const scale = this._canvas.width / this._canvas.clientWidth;
    let nearest: FilmedJet | null = null;
    let least = PRESS_WITHIN_PIXELS * scale;

    for (const jet of flight?.jets ?? []) {
      const { isSeen, position } = jetOf(film, jet.who);
      const pixels = Math.hypot(
        this._x(position.x) - x * scale,
        this._y(position.z) - y * scale,
      );

      if (!isSeen || pixels >= least) continue;

      nearest = jet;
      least = pixels;
    }

    return nearest;
  }

  /** Takes a square with all of the flight in it, and draws the land there. */
  protected _survey({ tracks: { bounds } }: FlightReplay): Square {
    const width = bounds.right - bounds.left;
    const height = bounds.bottom - bounds.top;
    const meters = Math.max(
      Math.max(width, height) * (1 + 2 * SPARE_SHARE),
      LEAST_METERS,
    );
    const square = {
      left: (bounds.left + bounds.right - meters) / 2,
      top: (bounds.top + bounds.bottom - meters) / 2,
      meters,
    };

    this._drawLand(square);

    return square;
  }

  protected _drawLand({ left, top, meters }: Square): void {
    const { _land: land } = this;
    const pen = land.getContext("2d")!;
    const image = new ImageData(LAND_PIXELS, LAND_PIXELS);
    const step = meters / LAND_PIXELS;

    land.width = LAND_PIXELS;
    land.height = LAND_PIXELS;
    for (let i = 0; i < LAND_PIXELS * LAND_PIXELS; i += 1) {
      const x = left + ((i % LAND_PIXELS) + 0.5) * step;
      const z = top + (Math.floor(i / LAND_PIXELS) + 0.5) * step;
      const height = this._groundHeight(x, z);
      const isLand = height > 0;
      const adds = isLand ? (height / HIGHEST_METERS) * HIGHEST_ADDS : 0;
      const [red, green, blue] = isLand ? LAND : SEA;

      image.data.set([red + adds, green + adds, blue + adds, 255], i * 4);
    }
    pen.putImageData(image, 0, 0);
  }

  /** @returns How many of the canvas's pixels one of the page's is */
  protected _fit(): number {
    const { _canvas: canvas } = this;
    const size = Math.round(canvas.clientWidth * devicePixelRatio);

    if (canvas.width !== size) {
      canvas.width = size;
      canvas.height = size;
    }

    return devicePixelRatio;
  }

  protected _x(x: number): number {
    const { left, meters } = this._square!;

    return ((x - left) / meters) * this._canvas.width;
  }

  protected _y(z: number): number {
    const { top, meters } = this._square!;

    return ((z - top) / meters) * this._canvas.width;
  }

  protected _drawJetWay({ who, team }: FilmedJet, film: FlightReplay): void {
    const track = film.tracks.jets.get(who);

    if (!track) return;

    const now = Math.floor(film.seconds * PLACES_A_SECOND);
    const { _pen: pen } = this;

    pen.strokeStyle = TEAM_COLORS[team];
    pen.globalAlpha = 0.35;
    this._stroke(track, track.from, track.until);
    pen.globalAlpha = 1;
    this._stroke(track, Math.max(now - BRIGHT_PLACES, track.from), now + 1);
  }

  /** A missile's is only there while it is in the air. */
  protected _drawMissileWay(track: Track, film: FlightReplay): void {
    const now = Math.floor(film.seconds * PLACES_A_SECOND);

    if (track.isAt(now)) this._stroke(track, track.from, now + 1);
  }

  protected _stroke(track: Track, from: number, until: number): void {
    const { _pen: pen } = this;
    let isDown = false;

    pen.beginPath();
    for (let i = from; i < Math.min(until, track.until); i += 1) {
      if (!track.isAt(i)) {
        isDown = false;
        continue;
      }

      const { x, z } = track.write(place, i);

      if (isDown) pen.lineTo(this._x(x), this._y(z));
      else pen.moveTo(this._x(x), this._y(z));
      isDown = true;
    }
    pen.stroke();
  }

  protected _drawSight(
    camera: PerspectiveCamera,
    { own }: FlightReplay,
    pixels: number,
  ): void {
    const { _pen: pen } = this;
    const x = this._x(camera.position.x + own.position.x);
    const y = this._y(camera.position.z + own.position.z);

    camera.getWorldDirection(place);

    const way = Math.atan2(place.z, place.x);
    const half = Math.atan(
      (Math.tan((camera.fov * Math.PI) / 360) / camera.zoom) * camera.aspect,
    );

    pen.fillStyle = "rgb(241 243 245 / 20%)";
    pen.beginPath();
    pen.moveTo(x, y);
    pen.arc(x, y, SIGHT_PIXELS * pixels, way - half, way + half);
    pen.fill();
  }

  protected _drawJet(
    { who, team }: FilmedJet,
    film: FlightReplay,
    pixels: number,
  ): void {
    const { isSeen, position, velocity } = jetOf(film, who);

    if (!isSeen) return;

    const { _pen: pen } = this;
    const isFollowed = useFlightReplay.getState().followed === who;
    const size = (isFollowed ? 6.5 : 5) * pixels;

    pen.save();
    pen.translate(this._x(position.x), this._y(position.z));
    pen.rotate(Math.atan2(velocity.x, -velocity.z));
    pen.beginPath();
    pen.moveTo(0, -size * 1.2);
    pen.lineTo(size * 0.9, size);
    pen.lineTo(0, size * 0.5);
    pen.lineTo(-size * 0.9, size);
    pen.closePath();
    pen.fillStyle = TEAM_COLORS[team];
    pen.strokeStyle = "#050607";
    pen.lineWidth = 3 * pixels;
    pen.stroke();
    pen.fill();
    pen.restore();
  }
}
