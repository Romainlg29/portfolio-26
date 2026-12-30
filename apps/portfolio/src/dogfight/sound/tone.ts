import { createGain } from "@/sound/graph/nodes";

/** One tone that sounds all the time, as loud as it is told. */
export type Tone = { source: OscillatorNode; level: GainNode };

/** Begins one, not heard yet. */
export const createTone = (
  context: AudioContext,
  type: OscillatorType,
  output: AudioNode,
): Tone => {
  const source = context.createOscillator();
  const level = createGain(context, 0);

  source.type = type;
  source.connect(level).connect(output);
  source.start();

  return { source, level };
};

/** Strikes one tone, which dies away by itself. */
export const ringTone = (
  { context, output }: { context: AudioContext; output: AudioNode },
  hertz: number,
  { seconds, level }: { seconds: number; level: number },
  afterSeconds = 0,
): void => {
  const start = context.currentTime + afterSeconds;
  const source = context.createOscillator();
  const gain = createGain(context, 0);

  source.type = "triangle";
  source.frequency.value = hertz;
  gain.gain.setTargetAtTime(level, start, 0.003);
  gain.gain.setTargetAtTime(0, start + seconds / 3, seconds / 4);
  source.connect(gain).connect(output);
  source.start(start);
  source.stop(start + seconds * 2);
};
