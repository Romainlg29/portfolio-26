import { Color } from "three";
import {
  attribute,
  float,
  mix,
  normalGeometry,
  smoothstep,
  varying,
} from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { linearColor } from "@/scene/linearColor";

const CLOTH = new Color(0x6c7258);
const LEATHER = new Color(0x4a4a44);
const CUFF = new Color(0x34362f);

/** Which way the skin faces where the leather is sewn to the cloth. */
const SEAM_FACES = -0.12;
const SEAM_WIDTH = 0.1;

/** A flyer's glove: cloth on the back, leather inside, with the seam between. */
export class GloveMaterial extends MeshStandardNodeMaterial {
  constructor() {
    super();

    // 1 on the cuff, which is knitted all round
    const cuff = attribute<"float">("cuff", "float");
    const across = varying(normalGeometry.x);
    const leather = smoothstep(
      SEAM_FACES + 0.03,
      SEAM_FACES - 0.03,
      across,
    ).mul(cuff.oneMinus());
    const seam = across
      .sub(SEAM_FACES)
      .abs()
      .div(SEAM_WIDTH)
      .saturate()
      .oneMinus()
      .mul(cuff.oneMinus());
    const skin = mix(linearColor(CLOTH), linearColor(LEATHER), leather);

    this.name = "Glove";
    this.colorNode = mix(skin, linearColor(CUFF), cuff).mul(
      seam.mul(0.55).oneMinus(),
    );
    this.roughnessNode = mix(float(0.92), float(0.6), leather);
    this.metalness = 0;
  }
}
