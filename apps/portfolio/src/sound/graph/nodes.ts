/** The browser's nodes, each made with what it needs in one call. */

export const createGain = (
  context: BaseAudioContext,
  level: number,
): GainNode => {
  const node = context.createGain();

  node.gain.value = level;

  return node;
};

export const createFilter = (
  context: BaseAudioContext,
  type: BiquadFilterType,
  hertz: number,
  sharpness: number,
): BiquadFilterNode => {
  const node = context.createBiquadFilter();

  node.type = type;
  node.frequency.value = hertz;
  node.Q.value = sharpness;

  return node;
};

/** Plays a noise that has no end, from some way into it. */
export const playLoop = (
  context: BaseAudioContext,
  buffer: AudioBuffer,
  offsetSeconds = 0,
): AudioBufferSourceNode => {
  const source = context.createBufferSource();

  source.buffer = buffer;
  source.loop = true;
  source.start(context.currentTime, offsetSeconds % buffer.duration);

  return source;
};

/** Slower than any tone here: where one starts from. */
const STILL_HERTZ = 20;

/**
 * Plays a tone that has no end.
 * @param strengths Its overtones', from the tone itself
 */
export const playTone = (
  context: BaseAudioContext,
  strengths: readonly number[],
  hertz = STILL_HERTZ,
): OscillatorNode => {
  const source = context.createOscillator();
  const imaginary = Float32Array.of(0, ...strengths);
  const wave = context.createPeriodicWave(
    new Float32Array(imaginary.length),
    imaginary,
    { disableNormalization: true },
  );

  source.setPeriodicWave(wave);
  source.frequency.value = hertz;
  source.start();

  return source;
};
