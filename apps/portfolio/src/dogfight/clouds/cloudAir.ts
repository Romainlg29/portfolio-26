import type { Atmosphere } from "@earthkit/globe";
import { type Camera, Vector3 } from "three";
import { float, uniform, vec3, vec4 } from "three/tsl";
import type { Node } from "three/webgpu";
import { hazeLight, hazeOver, skyLight, sunLight } from "../scene/air";

/** What the sun and the whole sky give to a cloud. */
const SUN_LIGHT = 11;
const SKY_LIGHT = new Vector3(0.9, 1.45, 2.3);

/**
 * This page's air, as much of earthkit's `Atmosphere` as its clouds read: what
 * lights them, and what hazes them on the way to the eye. The page has a sky of
 * its own, and earthkit's would take a second or so more to make.
 */
export const createCloudAir = (toSun: Vector3): Atmosphere => {
  // Uniforms all: earthkit keeps what it works out of them as constants, which
  // WGSL refuses for what three takes to be one and writes as a variable
  const sun = uniform(new Vector3()).onRenderUpdate((_frame, { value }) => {
    value.copy(sunLight.value).multiplyScalar(SUN_LIGHT);
  });
  const sky = uniform(new Vector3()).onRenderUpdate((_frame, { value }) => {
    value.copy(skyLight.value).multiply(SKY_LIGHT);
  });
  const moonLight = uniform(new Vector3());
  const air = {
    sunDirectionECEF: toSun,
    getSunAndSkyIlluminanceNode: () => ({
      sun,
      sky,
      moon: moonLight,
    }),
    createAerialPerspectiveAlongRay:
      (_camera: Camera) => (meters: Node<"float">) => {
        const lost = hazeOver(meters);

        return {
          transmittance: vec3(lost.oneMinus()),
          radiance: hazeLight.mul(lost),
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
