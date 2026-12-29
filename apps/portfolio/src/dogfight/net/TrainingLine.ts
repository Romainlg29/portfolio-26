import { type Paint, wornPaint } from "@/deck/useLook";
import type { FlownFlight } from "../flights/flight";
import { scoreOf } from "../flights/scoreOf";
import type { Rules } from "../flight/Rules";
import type { Attempt } from "./attemptServer";
import { BOT_CALLSIGNS, botPaintOf } from "./bots";
import { readTerms } from "../school/flownLesson";
import type { Line, LineListener } from "./Line";
import {
  type Battle,
  type Drill,
  type PilotMessage,
  trainingReport,
} from "./messages";

/** As the server has it: a view every third step. */
const STEPS_BETWEEN_VIEWS = 3;
const STEPS_PER_SECOND = 60;
/** The visitor's, in every training fight. */
const OWN_SIDE = "one";

const TARGETS: Readonly<Record<Drill, string>> = {
  free: "Nobody",
  drones: "Drone",
  bandit: "Bandit",
  rival: "Instructor",
  chaser: "Instructor",
  heat: "Instructor",
  far: "Instructor",
  radar: "Instructor",
  duel: "Instructor",
};

/** What was hardly flown is not worth keeping. */
const SHORTEST_KEPT_SECONDS = 5;

/** @param isLeaving Whether the page goes away */
type KeepFlight = (flight: FlownFlight, isLeaving: boolean) => void;

/** Hands over what a lesson or a challenge begins with, or null where none is to be had. */
type TakeAttempt = () => Attempt | null;

type CourseMessage = Extract<PilotMessage, { type: "daily" | "lesson" }>;

type End = Pick<FlownFlight, "score" | "ending">;

const CUT_SHORT: End = { score: null, ending: null };

const keepNothing: KeepFlight = () => {};
const takeNone: TakeAttempt = () => null;

/** What a press does. The rest is of no use to a fight that is on. */
const ACTS: Readonly<
  Partial<
    Record<PilotMessage["type"], (rules: Rules, message: PilotMessage) => void>
  >
> = {
  ready: (rules) => rules.beReady(),
  switchWeapon: (rules) => rules.switchWeapon(),
  launch: (rules) => rules.launch(),
  releaseDecoy: (rules) => rules.releaseDecoy(),
  releaseChaff: (rules) => rules.releaseChaff(),
  putOutFire: (rules) => rules.putOutFire(),
  switchRadar: (rules) => rules.switchRadar(),
  lock: (rules, message) => {
    if (message.type === "lock") rules.lock(message.look);
  },
  select: (rules, message) => {
    if (message.type === "select") rules.select(message.id);
  },
  leave: (rules) => rules.leave(),
};

const BEGINS: ReadonlySet<PilotMessage["type"]> = new Set([
  "train",
  "playground",
  "daily",
  "lesson",
]);

type Terms = {
  battle?: Battle | undefined;
  isPlayground?: boolean;
};

let fights = 0;

/**
 * A fight against a bot in the page itself, by the server's rules and with its
 * messages: whoever listens cannot tell the two apart. It goes on by a step
 * for each `controls`, so it stops with the page.
 */
export class TrainingLine implements Line {
  protected readonly _rules: Rules;
  protected readonly _listener: LineListener;
  protected readonly _keep: KeepFlight;
  protected readonly _takeAttempt: TakeAttempt;
  /** What the server knows the flight by, if it is to count */
  protected _attempt: string | null = null;
  protected _fight = 0;
  protected _id = "";
  protected _opponent = "";
  /** The visitor's and the opponent's, as the fight began */
  protected _paints: readonly Paint[] = [];
  /** The first step that was flown, and the last one that is known of */
  protected _liveSince: number | null = null;
  protected _lastStep = 0;
  protected _steps = 0;
  protected _isOn = false;

  /**
   * @param keep Takes each flight in once it is over, or cut short
   * @param takeAttempt Has what the server gives to begin with
   */
  constructor(
    rules: Rules,
    listener: LineListener,
    keep: KeepFlight = keepNothing,
    takeAttempt: TakeAttempt = takeNone,
  ) {
    this._rules = rules;
    this._listener = listener;
    this._keep = keep;
    this._takeAttempt = takeAttempt;
  }

  send(message: PilotMessage): void {
    const { _rules: rules } = this;

    if (BEGINS.has(message.type)) {
      // The rules have room for one: the next takes the place of its recording
      this.close();
      this._attempt = null;
    }
    if (message.type === "train") {
      rules.train(message);
      this._begin(BOT_CALLSIGNS[message.skill], { battle: message.battle });
    } else if (message.type === "playground") {
      rules.practise(message);
      this._begin(TARGETS[message.drill], { isPlayground: true });
    } else if (message.type === "daily" || message.type === "lesson") {
      this._beginCourse(message);
    }
    if (!this._isOn) return;

    if (message.type === "controls") {
      rules.hold(message);
      rules.control(message.number, message.isFiring);
      this._step();
    } else {
      ACTS[message.type]?.(rules, message);
      if (message.type === "leave") this._report();
    }
  }

  /** What everybody flies alike, and what counts if the server has given an attempt at it. */
  protected _beginCourse(message: CourseMessage): void {
    const { _rules: rules } = this;
    const attempt = this._takeAttempt();

    this._attempt = attempt?.id ?? null;
    if (message.type === "daily") {
      rules.flyDaily(message.day);
      this._begin("Daily challenge", { isPlayground: true });

      return;
    }

    const { setting } = readTerms(rules.lesson(message.lesson));

    rules.flyLesson(message.lesson, attempt?.seed);
    if (setting.type === "train") this._begin(BOT_CALLSIGNS[setting.skill]);
    else this._begin(TARGETS[setting.drill], { isPlayground: true });
  }

  close(): void {
    if (this._isOn) this._handOver(CUT_SHORT);
    this._isOn = false;
  }

  /** Keeps what was flown so far: the page may be gone in a moment. */
  save(): void {
    if (this._isOn) this._handOver(CUT_SHORT, true);
  }

  protected _begin(
    callsign: string,
    { battle = "dogfight", isPlayground = false }: Terms = {},
  ): void {
    const paint = botPaintOf(callsign);

    fights += 1;
    // The server's fights count up from one: none of them is below it
    this._fight = -fights;
    this._steps = 0;
    this._isOn = true;
    this._id = `${Date.now()}-${fights}`;
    this._opponent = callsign;
    this._paints = [wornPaint(), paint];
    this._liveSince = null;
    this._listener.onMessage({
      type: "matched",
      fight: this._fight,
      mode: "training",
      battle,
      side: OWN_SIDE,
      opponent: { callsign, rating: null, look: { paint, rank: "cadet" } },
      isResumed: false,
      isPlayground,
      stepsPerSecond: STEPS_PER_SECOND,
      arenaMeters: this._rules.mapMeters,
    });
  }

  protected _step(): void {
    this._rules.step();
    this._steps += 1;
    if (this._steps % STEPS_BETWEEN_VIEWS === 0) this._report();
  }

  protected _report(): void {
    const { onMessage, onLesson } = this._listener;
    const { view, events, end, lesson } = trainingReport.parse(
      this._rules.report(),
    );

    if (view.phase === "live") this._liveSince ??= view.step;
    this._lastStep = view.step;
    onMessage({ type: "view", fight: this._fight, ...view });
    if (events.length > 0) onMessage({ type: "events", events });
    if (lesson) onLesson?.(lesson);
    if (!end) return;

    const { ending } = end;
    const score = scoreOf(end.winner, OWN_SIDE);

    this._isOn = false;
    // Before anybody is told, who then may want to see it again
    this._handOver({ score, ending });
    onMessage({ type: "ended", score, ending, rating: null });
  }

  protected _handOver(end: End, isLeaving = false): void {
    if (this._liveSince === null) return;

    const seconds = (this._lastStep - this._liveSince) / STEPS_PER_SECOND;

    if (seconds < SHORTEST_KEPT_SECONDS) return;

    try {
      const file = this._rules.record();

      if (!file) return;

      const { _id: id, _opponent: opponent, _paints: paints } = this;
      const { _attempt: attempt } = this;
      const endedAt = Date.now();

      this._keep(
        { ...end, id, opponent, paints, attempt, seconds, endedAt, file },
        isLeaving,
      );
    } catch {
      // The fight is worth more than its recording
    }
  }
}
