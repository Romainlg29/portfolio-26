import { BackSide, type Camera, IcosahedronGeometry, Mesh } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { eyeDirection, skyColor, sunDisc } from "./air";
import { asWorn } from "./sight";
import { starlight } from "./starlight";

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

    material.colorNode = asWorn(
      skyColor(direction).add(sunDisc(direction)).add(starlight(direction)),
    );
    super(new IcosahedronGeometry(RADIUS_METERS, 3), material);
    this.frustumCulled = false;
    // After what hides it, which spares most of its pixels
    this.renderOrder = 1;
  }

  /**
   * Stays round the eye, which in a replay can be so far from the middle of the
   * world that it would see past the sky.
   * @hot
   */
  follow({ position }: Camera): void {
    this.position.copy(position);
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
