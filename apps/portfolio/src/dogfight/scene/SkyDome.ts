import { BackSide, IcosahedronGeometry, Mesh } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { eyeDirection, skyColor, sunDisc } from "./air";

/** Just inside of what the camera sees. */
const RADIUS_METERS = 350_000;

/** The sky, drawn behind everything. */
export class SkyDome extends Mesh<IcosahedronGeometry, MeshBasicNodeMaterial> {
  constructor() {
    const material = new MeshBasicNodeMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
    });
    const direction = eyeDirection();

    material.colorNode = skyColor(direction).add(sunDisc(direction));
    super(new IcosahedronGeometry(RADIUS_METERS, 3), material);
    this.frustumCulled = false;
    // After what hides it, which spares most of its pixels
    this.renderOrder = 1;
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
