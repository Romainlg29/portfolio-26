import { createGain } from "@/sound/graph/nodes";
import type { Combat } from "../combat/Combat";
import type { FightEvent } from "../net/messages";
import {
  type InstructorVoice,
  type PlaneVoice,
  useAids,
} from "../school/useAids";
import { Clips } from "./Clips";
import {
  type InstructorLine,
  type Line,
  PLANE,
  PLANE_LINES,
  PLANE_TESTS,
} from "./lines";
import { PlaneCalls } from "./PlaneCalls";
import { Speaker } from "./Speaker";

const PLANE_LEVEL = 0.9;
const INSTRUCTOR_LEVEL = 0.85;
/** What is left of an instructor while the plane has a word to say. */
const TALKED_OVER = 0.3;
const GLIDE_SECONDS = 0.05;
/** How fast a line that is cut off dies away. */
const CUT_SECONDS = 0.02;
/** How long a call of the plane is worth saying. */
const CALL_SECONDS = 3;
const TEST_CALL_SECONDS = 2.5;
/** The last word of the test waits for all the others. */
const READY_SECONDS = 6;

type Voice = PlaneVoice | InstructorVoice;

/** One who speaks, in the voice that was chosen. */
class Speech {
  readonly speaker: Speaker;
  protected readonly _context: AudioContext;
  protected readonly _level: GainNode;
  protected _voice: Voice = "off";
  protected _clips: Clips | null = null;

  constructor(context: AudioContext, output: AudioNode) {
    this._context = context;
    this._level = createGain(context, 0);
    this._level.connect(output);
    this.speaker = new Speaker(
      (line) => (this._clips ? this._clips.find(line) : null),
      (clip) => this._play(clip),
    );
  }

  /** Returns whether it is another one than before. */
  choose(voice: Voice): boolean {
    if (voice === this._voice) return false;

    this.speaker.hush();
    this._voice = voice;
    this._clips = voice === "off" ? null : new Clips(this._context, voice);

    return true;
  }

  preload(lines: Iterable<Line>): void {
    void this._clips?.preload(lines);
  }

  turnTo(level: number): void {
    this._level.gain.setTargetAtTime(
      level,
      this._context.currentTime,
      GLIDE_SECONDS,
    );
  }

  protected _play(clip: AudioBuffer): { stop: () => void } {
    const { _context: context } = this;
    const source = context.createBufferSource();
    const gain = createGain(context, 1);

    source.buffer = clip;
    source.connect(gain).connect(this._level);
    source.start();

    return {
      stop: () => {
        gain.gain.setTargetAtTime(0, context.currentTime, CUT_SECONDS);
        source.stop(context.currentTime + CUT_SECONDS * 5);
      },
    };
  }
}

/** What the plane and the instructor say aloud. All of it is on the display too. */
export class CockpitVoices {
  protected readonly _context: AudioContext;
  protected readonly _plane: Speech;
  protected readonly _instructor: Speech;
  protected readonly _calls = new PlaneCalls();
  protected _wanted: readonly InstructorLine[] = [];

  constructor(context: AudioContext) {
    this._context = context;
    this._plane = new Speech(context, context.destination);
    this._instructor = new Speech(context, context.destination);
    this._followChoice(false);
  }

  /** Whether anybody speaks just now. */
  get isSpeaking(): boolean {
    return (
      this._plane.speaker.isSpeaking || this._instructor.speaker.isSpeaking
    );
  }

  /** Has the lines of what is flown at hand. */
  expect(lines: readonly InstructorLine[]): void {
    this._wanted = lines;
    this._instructor.preload(lines);
  }

  /** Has the instructor say these, instead of all that they were about to. */
  teach(lines: readonly InstructorLine[]): void {
    this._instructor.speaker.say(lines);
  }

  /** Says that a part of the helmet works. */
  passTest(index: number): void {
    const line = PLANE_TESTS[index];

    if (line) this._plane.speaker.add([line], TEST_CALL_SECONDS);
    if (index === PLANE_TESTS.length - 1) {
      this._plane.speaker.add([PLANE.ready], READY_SECONDS);
    }
  }

  hear(event: FightEvent, combat: Combat): void {
    this._calls.hear(event, combat);
  }

  hush(): void {
    this._plane.speaker.hush();
    this._instructor.speaker.hush();
  }

  /**
   * Goes on by a moment.
   * @param combat The fight that the pilot flies, or null while there is none to speak of
   */
  follow(
    combat: Combat | null,
    { seconds, isHeard, isChoosing }: VoiceMoment,
  ): void {
    const { speaker: plane } = this._plane;
    const { speaker: instructor } = this._instructor;
    const now = this._context.currentTime;

    this._followChoice(isChoosing);
    if (combat) this._call(combat, seconds);
    plane.advance(now);
    // A line that has begun goes on under the plane's, and the next one waits
    instructor.advance(now, !plane.isBusy);

    const share = plane.isSpeaking ? TALKED_OVER : 1;

    this._plane.turnTo(isHeard ? PLANE_LEVEL : 0);
    this._instructor.turnTo(isHeard ? INSTRUCTOR_LEVEL * share : 0);
  }

  protected _call(combat: Combat, seconds: number): void {
    const { urgent, others } = this._calls.advance(combat, seconds);
    const { speaker } = this._plane;

    if (urgent !== null) speaker.say([urgent]);
    if (others.length > 0) speaker.add(others, CALL_SECONDS);
  }

  /** @param isChoosing Whether whoever chooses wants to hear what they chose */
  protected _followChoice(isChoosing: boolean): void {
    const { planeVoice, instructorVoice } = useAids.getState();

    if (this._plane.choose(planeVoice)) {
      this._plane.preload(PLANE_LINES);
      if (isChoosing) this._plane.speaker.say([PLANE.ready]);
    }
    if (this._instructor.choose(instructorVoice)) {
      this._instructor.preload(this._wanted);
      if (isChoosing) this._instructor.speaker.say(["F08"]);
    }
  }
}

type VoiceMoment = {
  /** Since the last one */
  seconds: number;
  isHeard: boolean;
  /** Whether the page is open where a voice is chosen */
  isChoosing: boolean;
};
