import { geodeticToEarthCentered } from "@earthkit/globe/geodesy";
import { Matrix4, Object3D, Vector3 } from "three";

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

/**
 * The globe as earthkit's sea wants it, round an arena that is flat: an object
 * whose own frame is earth-centred, placed so that a point of the arena has the
 * page's axes, x east, y up and z south, with the eye at the middle.
 */
export class SeaFrame extends Object3D {
  /** From the earth's centre to the arena's frame */
  protected readonly _fromEarth = new Matrix4();

  constructor(longitudeDegrees: number, latitudeDegrees: number) {
    super();

    const longitude = radians(longitudeDegrees);
    const latitude = radians(latitudeDegrees);
    const middle = new Float64Array(3);

    geodeticToEarthCentered(longitude, latitude, 0, middle);
    const east = new Vector3(-Math.sin(longitude), Math.cos(longitude), 0);
    const up = new Vector3(
      Math.cos(latitude) * Math.cos(longitude),
      Math.cos(latitude) * Math.sin(longitude),
      Math.sin(latitude),
    );
    const south = new Vector3().crossVectors(east, up);

    this._fromEarth
      .makeBasis(east, up, south)
      .setPosition(middle[0]!, middle[1]!, middle[2]!)
      .invert();
    this.matrixAutoUpdate = false;
    this.matrixWorldAutoUpdate = false;
  }

  /**
   * Puts the eye's place in the arena at the middle of the page.
   * @hot
   */
  follow(eye: Vector3): void {
    this.matrixWorld
      .makeTranslation(-eye.x, -eye.y, -eye.z)
      .multiply(this._fromEarth);
  }
}
