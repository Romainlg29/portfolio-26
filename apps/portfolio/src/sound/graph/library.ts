import { inSlices, type Steps } from "@/scene/steps";
import { makeHall } from "../synthesis/hall";
import { type LoopName, makeLoop } from "../synthesis/noise";
import { makeStrike } from "../synthesis/strike";
import { type StrikeName, strikes } from "../strikes";

/** All the sound there is, made in the page: nothing of it is downloaded. */
export type Library = {
  loops: Readonly<Record<LoopName, AudioBuffer>>;
  strikes: ReadonlyMap<StrikeName, readonly AudioBuffer[]>;
  hall: AudioBuffer;
};

const LOOP_SECONDS = 5.3;
/** The slow waves come round later, for the two not to repeat together. */
const DRIFT_SECONDS = 7.1;

const toBuffer = (
  context: BaseAudioContext,
  channels: readonly Float32Array[],
): AudioBuffer => {
  const buffer = context.createBuffer(
    channels.length,
    channels[0]!.length,
    context.sampleRate,
  );

  for (const [index, samples] of channels.entries()) {
    buffer.getChannelData(index).set(samples);
  }

  return buffer;
};

const makeAll = function* (context: BaseAudioContext): Steps<Library> {
  const { sampleRate } = context;
  const makeOne = function* (name: LoopName, seconds: number) {
    return toBuffer(context, [yield* makeLoop(name, seconds, sampleRate)]);
  };
  const pink = yield* makeOne("pink", LOOP_SECONDS);
  const deep = yield* makeOne("deep", LOOP_SECONDS);
  const crackle = yield* makeOne("crackle", LOOP_SECONDS);
  const drift = yield* makeOne("drift", DRIFT_SECONDS);
  const hall = toBuffer(context, [
    yield* makeHall(sampleRate, 0),
    yield* makeHall(sampleRate, 1),
  ]);
  const made = new Map<StrikeName, readonly AudioBuffer[]>();

  for (const [name, recipe] of strikes) {
    const takes: AudioBuffer[] = [];

    for (let take = 0; take < (recipe.takes ?? 1); take += 1) {
      takes.push(toBuffer(context, [makeStrike(recipe, sampleRate, take + 1)]));
      yield;
    }
    made.set(name, takes);
  }

  return { loops: { pink, deep, crackle, drift }, hall, strikes: made };
};

/** Makes it a few milliseconds at a time: the page goes on meanwhile. */
export const makeLibrary = (context: BaseAudioContext): Promise<Library> =>
  inSlices(makeAll(context));
