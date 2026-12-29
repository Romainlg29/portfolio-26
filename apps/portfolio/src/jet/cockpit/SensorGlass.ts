import { RenderTarget, type Texture, Vector2, Vector4 } from "three";
import {
  dot,
  float,
  fract,
  mix,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import type { Node } from "three/webgpu";
import { mains, ScreenMaterial } from "@/consoles/ScreenMaterial";
import { screenGlow } from "@/scene/leaveLight";

const LUMINANCE = vec3(0.2126, 0.7152, 0.0722);
const NO_PICTURE = new RenderTarget(1, 1);
/** Under the lines drawn over it, for them to be read. */
const BRIGHTEST = 0.55;
/** Where cold is white most of it is, and white lines must still be read. */
const BLACK_HOT_SHARE = 0.36;
const GRAIN = 0.035;
const GRAINS = vec2(838, 264);
/** A page's black, and what is drawn on it, as light. */
const BLACK = 0.004;
const DRAWN = 0.05;

/**
 * The mark is two bars side by side, as on a jet's own radar. It is darker round
 * each, so that they are seen on anything, but not on what is between them. In
 * shares of the screen's width.
 */
const MARK = {
  inner: 0.0065,
  outer: 0.0098,
  height: 0.012,
  clear: 0.0045,
  patch: 0.0135,
} as const;
const MARK_LIGHT = 0.9;
const PATCH_LIGHT = 0.25;

const grainAt = (place: Node<"vec2">, seconds: Node<"float">): Node<"float"> =>
  fract(
    sin(dot(place.mul(GRAINS).floor(), vec2(12.9898, 78.233)).add(seconds)).mul(
      43758.5453,
    ),
  ).sub(0.5);

/**
 * The wide screen's glass: its page, and in a part of it a camera's picture,
 * wherever the page has drawn nothing. The picture is a read, never a redraw.
 */
export class SensorGlass extends ScreenMaterial {
  /** Which part, as shares of the screen: left, top, right, bottom */
  readonly part = uniform(new Vector4(0, 0, 1, 1));
  readonly isPictureShown = uniform(0);
  readonly isBlackHot = uniform(0);
  /** Changes the grain, as each picture of a camera does */
  readonly seconds = uniform(0);
  /** The mark that a thumb moves, in the middle of its two bars: off the glass */
  readonly mark = uniform(new Vector2(-1, -1));
  /** Given its texture once there is a camera, of the same kind as this */
  readonly picture = texture(NO_PICTURE.texture);

  constructor(page: Texture, aspect: number) {
    super(page, aspect);
    this.name = "Cockpit_Screen";

    const place = uv();
    const within = step(this.part.x, place.x)
      .mul(step(this.part.y, place.y))
      .mul(step(place.x, this.part.z))
      .mul(step(place.y, this.part.w));
    const spot = place.sub(this.part.xy).div(this.part.zw.sub(this.part.xy));
    const signal = this.picture.sample(spot).r;
    const polar = mix(signal, signal.oneMinus().mul(0.8), this.isBlackHot);
    const grainy = polar.add(grainAt(place, this.seconds).mul(GRAIN)).max(0.01);
    const light = grainy
      .pow(1.7)
      .mul(mix(float(1), float(BLACK_HOT_SHARE), this.isBlackHot))
      .mul(BRIGHTEST);
    const drawn = dot(texture(page, place).rgb, LUMINANCE);
    const share = within
      .mul(this.isPictureShown)
      .mul(smoothstep(float(BLACK), float(DRAWN), drawn).oneMinus());

    const fromMark = place
      .sub(this.mark)
      .mul(vec2(1, uniform(1 / aspect)))
      .abs();
    const inPatch = step(fromMark.x.max(fromMark.y), float(MARK.patch)).mul(
      step(float(MARK.clear), fromMark.x),
    );
    const onBar = step(float(MARK.inner), fromMark.x)
      .mul(step(fromMark.x, float(MARK.outer)))
      .mul(step(fromMark.y, float(MARK.height)));

    this.emissiveNode = (this.emissiveNode as Node<"vec3">)
      .add(vec3(light).mul(share).mul(this.brightness).mul(screenGlow))
      .mul(mix(float(1), float(PATCH_LIGHT), inPatch))
      .add(
        vec3(MARK_LIGHT)
          .mul(onBar)
          .mul(this.brightness)
          .mul(mains)
          .mul(screenGlow),
      );
  }
}
