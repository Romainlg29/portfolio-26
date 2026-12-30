import {
  type BufferGeometry,
  Group,
  MathUtils,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { GroundHeight } from "../combat/wreckOf";
import { type Airfield, layOut } from "./airfields";
import type { FixtureMaterial } from "./FixtureMaterial";
import {
  createAirliner,
  createFuelTruck,
  createMast,
  createSign,
  createSock,
  createSockPole,
  createTower,
  LIVERY_COUNT,
  SOCK_METERS,
} from "./fixtureShapes";
import { type AirfieldPlaces, pairsOf, pairsOfAll } from "./places";

/** Where the truck stands that fills an airliner: before its wing, and beside it. */
const TRUCK = { ahead: 5, aside: 11 } as const;
/** Beside the end of a bar that one holds at. */
const SIGN_ASIDE_METERS = 4;
/** Metres a second at which a windsock stands straight out: 15 knots. */
const SOCK_FILLS_AT = 7.7;
const SOCK_HANGS_RADIANS = 1.35;
const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, -1);

/** Along the runway from its middle, to the right of it, and which way it points. */
type Spot = { along: number; aside: number; degrees: number };

/** What stands about the runways, by its name: made once for all of them. */
const shapes = new Map<string, BufferGeometry>();

/** A copy of a shape to be moved: many stand there more than once, and take long to make. */
const copyOf = (name: string, create: () => BufferGeometry): BufferGeometry => {
  const shape = shapes.get(name) ?? create();

  shapes.set(name, shape);

  return shape.clone();
};

const placesOfAll = ({
  planes,
  towers,
  masts,
  holds,
  socks,
}: AirfieldPlaces): readonly (readonly [BufferGeometry, Spot])[] => {
  const spots = planes.map(([along, aside, degrees]) => ({
    along: along!,
    aside: aside!,
    degrees: degrees!,
  }));
  const still = ([along, aside]: readonly [number, number]): Spot => ({
    along,
    aside,
    degrees: 0,
  });

  return [
    ...spots.map(
      (spot, index) =>
        [
          copyOf(`airliner ${index % LIVERY_COUNT}`, () =>
            createAirliner(index),
          ),
          spot,
        ] as const,
    ),
    ...spots
      .filter((_spot, index) => index % 2 === 0)
      .map(
        (spot) =>
          [copyOf("FuelTruck", createFuelTruck), besidePlane(spot)] as const,
      ),
    ...towers.map(
      ([along, aside, height]) =>
        [createTower(height!), still([along!, aside!])] as const,
    ),
    ...pairsOfAll(masts).map(
      (at) => [copyOf("Mast", createMast), still(at)] as const,
    ),
    ...holds
      .map((line) => pairsOf(line))
      .flatMap(([one, other]) => [signAt(one!, other!), signAt(other!, one!)])
      .map((spot) => [copyOf("Sign", createSign), spot] as const),
    ...pairsOfAll(socks).map(
      (at) => [copyOf("SockPole", createSockPole), still(at)] as const,
    ),
  ];
};

const besidePlane = ({ along, aside, degrees }: Spot): Spot => {
  const radians = MathUtils.degToRad(degrees);
  const [sine, cosine] = [Math.sin(radians), Math.cos(radians)];

  return {
    along: along + cosine * TRUCK.ahead - sine * TRUCK.aside,
    aside: aside + sine * TRUCK.ahead + cosine * TRUCK.aside,
    degrees: degrees + 8,
  };
};

/** On the side of one end that the other one is not on, turned to who comes. */
const signAt = (
  [along, aside]: readonly [number, number],
  [farther]: readonly [number, number],
): Spot => ({
  along: along + Math.sign(along - farther) * SIGN_ASIDE_METERS,
  aside,
  degrees: 90,
});

/** What stands about one runway, as large as it is, and its windsocks in the wind. */
export class Fixtures extends Group {
  protected readonly _still: Mesh;
  protected readonly _socks: readonly Mesh[];
  protected readonly _sock = createSock();
  protected readonly _way = new Vector3();
  protected readonly _hang = new Quaternion();

  constructor(
    field: Airfield,
    places: AirfieldPlaces,
    {
      material,
      heightAt,
    }: { material: FixtureMaterial; heightAt: GroundHeight },
  ) {
    super();

    const { ahead, long, middle, placeAt } = layOut(field);
    const right = new Vector3(-ahead.z, 0, ahead.x);
    const standAt = (along: number, aside: number): Vector3 => {
      const place = placeAt(along + long / 2, aside);

      place.y = heightAt(place.x + middle.x, place.z + middle.z) - middle.y;

      return place;
    };
    const parts = placesOfAll(places).map(([shape, spot]) => {
      const radians = MathUtils.degToRad(spot.degrees);
      const way = ahead
        .clone()
        .multiplyScalar(Math.cos(radians))
        .addScaledVector(right, Math.sin(radians));
      const turned = new Matrix4()
        .makeRotationY(Math.atan2(-way.x, -way.z))
        .setPosition(standAt(spot.along, spot.aside));

      return shape.applyMatrix4(turned);
    });

    this._still = new Mesh(mergeGeometries(parts), material);
    for (const part of parts) part.dispose();
    this._socks = pairsOfAll(places.socks).map(([along, aside]) => {
      const sock = new Mesh(this._sock, material);

      sock.position.copy(standAt(along, aside));
      sock.position.y += SOCK_METERS - 0.4;

      return sock;
    });
    this.add(this._still, ...this._socks);
  }

  /**
   * @param wind How the air moves, metres a second
   * @hot
   */
  blow(wind: Vector3): void {
    const speed = wind.length();
    const hangs = 1 - Math.min(speed / SOCK_FILLS_AT, 1);

    this._hang.setFromUnitVectors(
      AHEAD,
      this._way.set(
        0,
        -Math.sin(hangs * SOCK_HANGS_RADIANS),
        -Math.cos(hangs * SOCK_HANGS_RADIANS),
      ),
    );
    for (const sock of this._socks) {
      if (speed > 0.1) {
        sock.quaternion.setFromAxisAngle(UP, Math.atan2(-wind.x, -wind.z));
      }
      sock.quaternion.multiply(this._hang);
    }
  }

  free(): void {
    this._still.geometry.dispose();
    this._sock.dispose();
  }
}
