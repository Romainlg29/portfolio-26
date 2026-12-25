import { hallShare, type Listener, metersTo } from "../hearing";
import type { MovingPart } from "../movingParts";
import { Glide } from "./Glide";
import type { Library } from "./library";
import { createFilter, createGain, playLoop, playTone } from "./nodes";
import type { Output } from "./Output";
import { createPanner } from "./placing";

/** A gear pump: a tone rough with its teeth. */
const PUMP_TONE = [0.6, 0.45, 0.2, 0.28, 0.1, 0.12];
const NEAR_METERS = 2.5;
const TO_HALL = 0.35;
/** Without news of it for this long, the part is still. */
const STILL_SECONDS = 0.14;
/** After which the voice is over, unless it has moved again. */
const OVER_SECONDS = 0.9;
/** The slowest a pump turns, of its speed. */
const LEAST_PITCH = 0.62;

const createVoice = (
  context: BaseAudioContext,
  { loops }: Library,
  output: Output,
  part: MovingPart,
) => {
  const pump = playTone(context, PUMP_TONE, part.hertz * LEAST_PITCH);
  const flow = playLoop(context, loops.pink);
  const waves = playLoop(context, loops.drift, part.hertz % 5);
  const wander = createGain(context, 90);
  const body = createFilter(context, "lowpass", part.hertz * 5, 0.7);
  const hiss = createFilter(context, "bandpass", part.hertz * 6, 0.6);
  const level = createGain(context, 0);
  const panner = createPanner(context, part.place, NEAR_METERS);
  const hall = createGain(context, 0);

  waves.connect(wander).connect(pump.detune);
  pump.connect(createGain(context, 0.35)).connect(body).connect(level);
  flow.connect(hiss).connect(level);
  level.connect(panner).connect(output.outside);
  level.connect(hall).connect(output.hall);

  return {
    level: level.gain,
    pitch: new Glide(pump.frequency, 0.08),
    hall: new Glide(hall.gain),
    sources: [pump, flow, waves],
    ends: [panner, hall],
  };
};

type Voice = ReturnType<typeof createVoice>;

/** What moves a part of the jet, heard on the part for as long as it moves. */
export class MotionVoice {
  protected readonly _context: BaseAudioContext;
  protected readonly _part: MovingPart;
  protected readonly _create: () => Voice;
  protected _voice: Voice | null = null;

  constructor(
    context: BaseAudioContext,
    library: Library,
    output: Output,
    part: MovingPart,
  ) {
    this._context = context;
    this._part = part;
    this._create = () => createVoice(context, library, output, part);
  }

  /**
   * Moves for a frame. It falls silent by itself when no other comes.
   * @param speedShare Of the part's full speed, 0 to 1
   */
  move(speedShare: number, listener: Listener): void {
    const now = this._context.currentTime;

    this._voice ??= this._start();

    const { level, pitch, hall, sources } = this._voice;

    // The silence of the last frame is not to come after all
    level.cancelScheduledValues(now);
    level.setTargetAtTime(
      this._part.level * (0.4 + 0.6 * speedShare),
      now,
      0.05,
    );
    level.setTargetAtTime(0, now + STILL_SECONDS, 0.07);
    pitch.to(
      this._part.hertz * (LEAST_PITCH + (1 - LEAST_PITCH) * speedShare),
      now,
    );
    hall.to(TO_HALL * hallShare(metersTo(listener, this._part.place)), now);
    for (const source of sources) source.stop(now + OVER_SECONDS);
  }

  protected _start(): Voice {
    const voice = this._create();

    voice.sources[0]!.onended = () => {
      for (const end of voice.ends) end.disconnect();
      if (this._voice === voice) this._voice = null;
    };

    return voice;
  }
}
