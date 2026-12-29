import { createFilter, createGain, playLoop } from "@/sound/graph/nodes";

/** A noise that never ends, through a filter and at a level that glide. */
export class Voice {
  readonly level: GainNode;
  readonly filter: BiquadFilterNode;

  constructor(
    context: AudioContext,
    buffer: AudioBuffer,
    output: AudioNode,
    filter: { type: BiquadFilterType; hertz: number },
  ) {
    this.level = createGain(context, 0);
    this.filter = createFilter(context, filter.type, filter.hertz, 0.7);
    playLoop(context, buffer)
      .connect(this.filter)
      .connect(this.level)
      .connect(output);
  }
}
