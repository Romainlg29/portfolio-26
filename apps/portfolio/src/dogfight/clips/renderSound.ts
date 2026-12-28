import { createFilter, createGain, playLoop } from "@/sound/graph/nodes";
import type { LoopName } from "@/sound/synthesis/noise";
import { STRIKES } from "../sound/bursts";
import { createNoise } from "../sound/createNoise";
import { playBurst } from "../sound/playBurst";
import type { ClipSound, SoundFrame } from "./ClipSound";

export const SAMPLE_RATE = 48_000;
export const CHANNELS = 2;
const VOLUME = 0.6;
const FADES_SECONDS = 0.4;
/** Not as deep as it is slow: that would be under all that a phone plays. */
const SLOW_DEPTH = 0.5;

const NOISES = ["deep", "crackle", "pink"] as const satisfies LoopName[];

type Voice = {
  noise: (typeof NOISES)[number];
  filter: { type: BiquadFilterType; hertz: number };
  levelOf: (frame: SoundFrame) => number;
};

const VOICES: readonly Voice[] = [
  {
    noise: "deep",
    filter: { type: "lowpass", hertz: 400 },
    levelOf: ({ engine }) => 0.9 * engine,
  },
  {
    noise: "crackle",
    filter: { type: "lowpass", hertz: 900 },
    levelOf: ({ reheat }) => 0.45 * reheat,
  },
  {
    noise: "pink",
    filter: { type: "bandpass", hertz: 1000 },
    levelOf: ({ air }) => 0.3 * air,
  },
  {
    noise: "pink",
    filter: { type: "lowpass", hertz: 1100 },
    levelOf: ({ gun }) => 1.1 * gun,
  },
];

/**
 * Makes the sound of a clip at once, from what was written down of it.
 * @param frameSeconds How long each of its frames is shown
 */
export const renderSound = async (
  { frames, cues }: Pick<ClipSound, "frames" | "cues">,
  frameSeconds: number,
): Promise<AudioBuffer> => {
  const seconds = frames.length * frameSeconds;
  const context = new OfflineAudioContext(
    CHANNELS,
    Math.max(Math.round(seconds * SAMPLE_RATE), 1),
    SAMPLE_RATE,
  );
  const output = createGain(context, VOLUME);
  const noises = new Map(
    await Promise.all(
      NOISES.map(
        async (name) => [name, await createNoise(context, name)] as const,
      ),
    ),
  );

  output.gain.setValueAtTime(VOLUME, Math.max(seconds - FADES_SECONDS, 0));
  output.gain.linearRampToValueAtTime(0, seconds);
  output
    .connect(context.createDynamicsCompressor())
    .connect(context.destination);

  for (const { noise, filter, levelOf } of VOICES) {
    const source = playLoop(context, noises.get(noise)!);
    const level = createGain(context, 0);

    for (const [index, frame] of frames.entries()) {
      const at = (index + 1) * frameSeconds;

      level.gain.linearRampToValueAtTime(levelOf(frame), at);
      source.playbackRate.linearRampToValueAtTime(frame.pace ** SLOW_DEPTH, at);
    }
    source
      .connect(createFilter(context, filter.type, filter.hertz, 0.7))
      .connect(level)
      .connect(output);
  }

  for (const { name, at, share } of cues) {
    for (const burst of STRIKES[name].bursts) {
      playBurst(context, burst, {
        noise: noises.get("pink")!,
        output,
        side: 0,
        share,
        start: at,
      });
    }
  }

  return context.startRendering();
};
