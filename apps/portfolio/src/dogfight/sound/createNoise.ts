import { inSlices } from "@/scene/steps";
import { type LoopName, makeLoop } from "@/sound/synthesis/noise";

const LOOP_SECONDS = 4.1;

/** Makes a noise without an end, a few milliseconds at a time. */
export const createNoise = async (
  context: BaseAudioContext,
  name: LoopName,
): Promise<AudioBuffer> => {
  const samples = await inSlices(
    makeLoop(name, LOOP_SECONDS, context.sampleRate),
  );
  const buffer = context.createBuffer(1, samples.length, context.sampleRate);

  buffer.getChannelData(0).set(samples);

  return buffer;
};
