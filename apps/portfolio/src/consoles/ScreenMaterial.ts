import { Color, type Texture, Vector2, Vector4 } from "three";
import { float, step, texture, uniform, uv, vec2 } from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { isHeadset } from "@/quality/isHeadset";
import { screenGlow } from "@/scene/leaveLight";

/** The pointer's dot, as shares of the screen's width. */
const POINTER_RADIUS = 0.0055;
/** A place outside the glass, where the dot does not show. */
const AWAY = -1;

/** A step finer than a headset would take: the lenses soften it once more. */
const BIAS = isHeadset() ? -0.6 : 0;

/** What the jet leaves of the mains, 1 when it leaves them alone. */
export const mains = uniform(1);

/**
 * A monitor's glass: the console glowing behind it, with the pointer and the
 * prompt's caret drawn by the shader, so neither draws the console again.
 */
export class ScreenMaterial extends MeshStandardNodeMaterial {
  readonly pointer = uniform(new Vector2(AWAY, AWAY));
  /** Off where the cursor is a hand, which would be a second pointer */
  readonly isPointerLit = uniform(1);
  /** The caret's centre and half its size, in the screen's coordinates */
  readonly caret = uniform(new Vector4(0, 0, 0, 0));
  readonly isCaretLit = uniform(0);
  readonly brightness = uniform(1);

  constructor(page: Texture, aspect: number) {
    super();
    this.color = new Color("#050607");
    this.roughness = 0.22;

    const place = uv();
    const offset = place.sub(this.pointer).mul(vec2(1, uniform(1 / aspect)));
    const dot = step(offset.length(), float(POINTER_RADIUS)).mul(
      this.isPointerLit,
    );
    const near = place.sub(this.caret.xy).abs();
    const caretDot = step(near.x, this.caret.z)
      .mul(step(near.y, this.caret.w))
      .mul(this.isCaretLit);

    this.emissiveNode = texture(page, place)
      .bias(float(BIAS))
      .rgb.add(dot.add(caretDot).mul(0.8))
      .mul(this.brightness)
      .mul(mains)
      .mul(screenGlow);
  }

  hidePointer(): void {
    this.pointer.value.set(AWAY, AWAY);
  }
}
