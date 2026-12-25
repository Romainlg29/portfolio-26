import type { Atmosphere } from "@earthkit/globe";
import { type Camera, Vector3 } from "three";
import { exp, float, uniform, vec3, vec4 } from "three/tsl";
import type { Node } from "three/webgpu";
import { SUN_COLOR } from "../scene/air";

/** What the sun and the whole sky give to a cloud. */
const SUN_LIGHT = 11;
const SKY_LIGHT = new Vector3(0.9, 1.45, 2.3);
/** The colour that the far distance turns to, and in how many metres. */
const HAZE = vec3(0.74, 0.97, 1.2);
const HAZE_METERS = 62_000;

/**
 * This page's air, as much of earthkit's `Atmosphere` as its clouds read: what
 * lights them, and what hazes them on the way to the eye. The page has a sky of
 * its own, and earthkit's would take a second or so more to make.
 */
export const createCloudAir = (sun: Vector3): Atmosphere => {
  // Uniforms all: earthkit keeps what it works out of them as constants, which
  // WGSL refuses for what three takes to be one and writes as a variable
  const sunLight = uniform(
    new Vector3(SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b).multiplyScalar(
      SUN_LIGHT,
    ),
  );
  const skyLight = uniform(SKY_LIGHT);
  const moonLight = uniform(new Vector3());
  const air = {
    sunDirectionECEF: sun,
    getSunAndSkyIlluminanceNode: () => ({
      sun: sunLight,
      sky: skyLight,
      moon: moonLight,
    }),
    createAerialPerspectiveAlongRay:
      (_camera: Camera) => (meters: Node<"float">) => {
        const through = exp(meters.div(-HAZE_METERS));

        return {
          transmittance: vec3(through),
          radiance: HAZE.mul(through.oneMinus()),
        };
      },
    context: {
      nightSky: { moonDirection: uniform(new Vector3(0, 0, -1)) },
      // For decks of clouds that are not drawn, of which there are none
      undrawnDeckBrightness: float(1),
      createCameraNodes: () => ({ overcastRadiance: vec3(0) }),
      getOvercastHorizonHaze: () => vec4(0),
    },
  };

  return air as unknown as Atmosphere;
};
