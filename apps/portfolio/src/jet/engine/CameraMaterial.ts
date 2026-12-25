import { Color, type Texture } from "three";
import {
  dot,
  float,
  fract,
  mix,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import type { NozzleCamera } from "./NozzleCamera";
import { readPlumes } from "./PlumeView";

/** The camera's lens is open for a dark hangar, and a flame burns it white. */
const GAIN = 2;
/** Of the flames, what a filter before it lets in, for the flame holders to show. */
const FILTERED = 0.16;
const LUMINANCE = vec3(0.2126, 0.7152, 0.0722);
/** What the sensor makes of the dark, and how it is seen on a monitor. */
const GRAIN = 0.022;
const BRIGHTEST = 0.82;
const TINT = vec3(0.93, 1, 0.98);

/** Speckles that change with every picture. */
const grainAt = (place: Node<"vec2">, seconds: Node<"float">): Node<"float"> =>
  fract(
    sin(
      dot(place.mul(vec2(512, 288)).floor(), vec2(12.9898, 78.233)).add(
        seconds,
      ),
    ).mul(43758.5453),
  ).sub(0.5);

/**
 * The left monitor's glass while it shows the camera: grey and grainy, darker
 * at its edges, with what is written over it.
 */
export class CameraMaterial extends MeshStandardNodeMaterial {
  readonly seconds = uniform(0);

  constructor(camera: NozzleCamera, plumes: Node<"float">, words: Texture) {
    super();
    this.name = "Monitor_Camera";
    this.color = new Color("#050607");
    this.roughness = 0.22;

    const place = uv();
    const seen = texture(camera.picture.texture, place).rgb;
    const flames = readPlumes(camera.flames.texture, place, plumes);
    const light = dot(
      seen.mul(flames.a.oneMinus()).add(flames.rgb.mul(FILTERED)),
      LUMINANCE,
    ).mul(GAIN);
    // A sensor's shoulder: what is bright runs into white and no further
    const grey = light.div(light.add(1)).pow(0.8);
    const corner = place.sub(0.5).mul(vec2(1.05, 0.95)).length();
    const vignette = mix(float(1), float(0.35), smoothstep(0.3, 0.75, corner));
    const speckled = grey
      .mul(vignette)
      .add(grainAt(place, this.seconds).mul(GRAIN))
      .max(0.006);

    this.emissiveNode = TINT.mul(speckled.mul(BRIGHTEST)).add(
      texture(words, place).rgb,
    );
  }
}
