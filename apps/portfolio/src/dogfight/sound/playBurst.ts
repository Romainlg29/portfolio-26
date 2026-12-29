import { createFilter, createGain } from "@/sound/graph/nodes";
import type { Burst } from "./bursts";

type Playing = {
  noise: AudioBuffer;
  output: AudioNode;
  /** From -1, on the left, to 1 */
  side: number;
  share: number;
  /** When, by the clock of the context */
  start: number;
};

/** Plays one noise that dies away by itself. */
export const playBurst = (
  context: BaseAudioContext,
  { hertz, seconds, level, afterSeconds = 0 }: Burst,
  { noise, output, side, share, start: from }: Playing,
): void => {
  const start = from + afterSeconds;
  const source = context.createBufferSource();
  const filter = createFilter(context, "lowpass", hertz * 3, 0.7);
  const gain = createGain(context, level * share);
  const panner = context.createStereoPanner();

  panner.pan.value = side;
  source.buffer = noise;
  filter.frequency.setTargetAtTime(hertz, start, seconds / 4);
  gain.gain.setTargetAtTime(0, start, seconds / 3);
  source.connect(filter).connect(gain).connect(panner).connect(output);
  source.start(start, Math.random() * noise.duration, seconds * 2);
};
