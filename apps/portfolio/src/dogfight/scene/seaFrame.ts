import {
  geodeticToEarthCentered,
  meridianRadiusOfCurvatureMeters,
  primeVerticalRadiusOfCurvatureMeters,
} from "@earthkit/globe/geodesy";
import { Object3D, Vector3 } from "three";

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

/**
 * The globe as earthkit's sea wants it, under a map that is flat: an object
 * whose own frame is earth-centred, placed so that a point of the map has the
 * page's axes, x east, y up and z south, with the eye at the middle.
 *
 * The globe is rolled under the eye rather than left where the map's middle is:
 * at the island's ends it would be a kilometre below the flat land, clouds and all.
 */
export class SeaFrame extends Object3D {
  protected readonly _longitude: number;
  protected readonly _latitude: number;
  protected readonly _metersPerLongitude: number;
  protected readonly _metersPerLatitude: number;
  protected readonly _place = new Float64Array(3);
  protected readonly _east = new Vector3();
  protected readonly _up = new Vector3();
  protected readonly _south = new Vector3();

  constructor(longitudeDegrees: number, latitudeDegrees: number) {
    super();
    this._longitude = radians(longitudeDegrees);
    this._latitude = radians(latitudeDegrees);
    this._metersPerLongitude =
      primeVerticalRadiusOfCurvatureMeters(this._latitude) *
      Math.cos(this._latitude);
    this._metersPerLatitude = meridianRadiusOfCurvatureMeters(this._latitude);
    this.matrixAutoUpdate = false;
    this.matrixWorldAutoUpdate = false;
  }

  /**
   * Puts the eye's place on the map at the middle of the page.
   * @hot
   */
  follow(eye: Vector3): void {
    const longitude = this._longitude + eye.x / this._metersPerLongitude;
    const latitude = this._latitude - eye.z / this._metersPerLatitude;
    const { _place: place, _east: east, _up: up } = this;

    geodeticToEarthCentered(longitude, latitude, eye.y, place);
    east.set(-Math.sin(longitude), Math.cos(longitude), 0);
    up.set(
      Math.cos(latitude) * Math.cos(longitude),
      Math.cos(latitude) * Math.sin(longitude),
      Math.sin(latitude),
    );
    this.matrixWorld
      .makeBasis(east, up, this._south.crossVectors(east, up))
      .setPosition(place[0]!, place[1]!, place[2]!)
      .invert();
  }
}
