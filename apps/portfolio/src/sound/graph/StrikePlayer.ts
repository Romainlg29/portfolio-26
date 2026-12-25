import type { Vector3Tuple } from "three";
import { hallShare, type Listener, metersTo } from "../hearing";
import { type StrikeName, strikes } from "../strikes";
import type { Library } from "./library";
import { createGain } from "./nodes";
import type { Output } from "./Output";
import { createPanner } from "./placing";

/** More at once than this are one noise: the next is left out. */
const MOST_AT_ONCE = 16;
/** No nearer than this, a click in the hand would be in one ear. */
const HAND_METERS = 0.8;
/** From the seat, what is as near as this is under the canopy too. */
const CABIN_METERS = 1.6;
const TO_HALL = 0.35;

/** Plays the short sounds, each from its place and never twice the same. */
export class StrikePlayer {
  protected readonly _context: BaseAudioContext;
  protected readonly _library: Library;
  protected readonly _output: Output;
  protected readonly _playing = new Set<AudioScheduledSourceNode>();
  protected _count = 0;

  constructor(context: BaseAudioContext, library: Library, output: Output) {
    this._context = context;
    this._library = library;
    this._output = output;
  }

  /** @param place Where, or in the visitor's own hands when left out */
  play(
    name: StrikeName,
    listener: Listener,
    isInCockpit: boolean,
    place?: Readonly<Vector3Tuple>,
  ): void {
    if (this._playing.size >= MOST_AT_ONCE) return;

    const { _context: context, _output: output } = this;
    const { level, meters = 1 } = strikes.get(name)!;
    const away = place ? metersTo(listener, place) : 0;
    const isInside = !place || (isInCockpit && away < CABIN_METERS);
    const source = this._createSource(name);
    const volume = createGain(context, level * (0.85 + Math.random() * 0.3));
    const placed = place
      ? createPanner(context, place, Math.max(meters, HAND_METERS))
      : null;
    const end = placed ?? volume;

    source.connect(volume);
    if (placed) volume.connect(placed);
    end.connect(isInside ? output.inside : output.outside);

    const hall = createGain(context, TO_HALL * hallShare(away) * meters);

    // Nothing in the cockpit is far enough from its walls to echo
    if (!isInside) volume.connect(hall).connect(output.hall);
    this._playing.add(source);
    source.onended = () => {
      this._playing.delete(source);
      end.disconnect();
      volume.disconnect();
      hall.disconnect();
    };
    source.start();
  }

  /** Another take of it than the last, a little higher or lower. */
  protected _createSource(name: StrikeName): AudioBufferSourceNode {
    const source = this._context.createBufferSource();
    const takes = this._library.strikes.get(name)!;

    this._count += 1;
    source.buffer = takes[this._count % takes.length]!;
    if (takes.length > 1) source.playbackRate.value = 0.95 + Math.random() / 10;

    return source;
  }
}
