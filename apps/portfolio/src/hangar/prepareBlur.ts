import {
  DataTexture,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
} from "three";
import { PMREMGenerator, type WebGPURenderer } from "three/webgpu";
import { firstPicture } from "@/loading";
import { compilePasses, recordPasses } from "@/scene/rehearse";

/** The hangar's picture's size, which its blur's shaders are written for. */
const WIDTH = 1024;
const HEIGHT = 512;

/**
 * Makes the pipelines that blur the hangar's picture for what shines in it,
 * while the picture is still on its way: three blurs it as it builds the first
 * material that reads it, and would stop there for them.
 */
export const prepareBlur = async (renderer: WebGPURenderer): Promise<void> => {
  const picture = new DataTexture(
    new Uint16Array(WIDTH * HEIGHT * 4),
    WIDTH,
    HEIGHT,
    RGBAFormat,
    HalfFloatType,
    EquirectangularReflectionMapping,
  );
  const generator = new PMREMGenerator(renderer as never);

  picture.minFilter = LinearFilter;
  picture.magFilter = LinearFilter;
  picture.needsUpdate = true;

  const passes = recordPasses(renderer, () => {
    generator.fromEquirectangular(picture);
  });

  // The pipelines go with the last who holds them: three's own, from then on
  void firstPicture.then(() => {
    generator.dispose();
    picture.dispose();
  });
  await compilePasses(renderer, passes);
};
