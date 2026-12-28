import type { Rules } from "../flight/Rules";
import type { Line, LineListener } from "./Line";
import {
  type Battle,
  type Drill,
  type Ended,
  type PilotMessage,
  type Skill,
  trainingReport,
} from "./messages";

/** As the server has it: a view every third step. */
const STEPS_BETWEEN_VIEWS = 3;
const STEPS_PER_SECOND = 60;
/** As `crates/combat/src/battle.rs` has them. */
const ARENA_METERS: Readonly<Record<Battle, number>> = {
  dogfight: 12_000,
  bvr: 60_000,
};
/** The visitor's, in every training fight. */
const OWN_SIDE = "one";

const CALLSIGNS: Readonly<Record<Skill, string>> = {
  rookie: "Rookie",
  veteran: "Veteran",
  ace: "Ace",
};

const TARGETS: Readonly<Record<Drill, string>> = {
  free: "Nobody",
  drones: "Drone",
  bandit: "Bandit",
};

/** What a press does. The rest is of no use to a fight that is on. */
const ACTS: Readonly<
  Partial<Record<PilotMessage["type"], (rules: Rules) => void>>
> = {
  ready: (rules) => rules.beReady(),
  switchWeapon: (rules) => rules.switchWeapon(),
  launch: (rules) => rules.launch(),
  releaseDecoy: (rules) => rules.releaseDecoy(),
  releaseChaff: (rules) => rules.releaseChaff(),
  switchRadar: (rules) => rules.switchRadar(),
  leave: (rules) => rules.leave(),
};

type Terms = { battle?: Battle | undefined; isPlayground?: boolean };

let fights = 0;

/**
 * A fight against a bot in the page itself, by the server's rules and with its
 * messages: whoever listens cannot tell the two apart. It goes on by a step
 * for each `controls`, so it stops with the page.
 */
export class TrainingLine implements Line {
  protected readonly _rules: Rules;
  protected readonly _listener: LineListener;
  protected _fight = 0;
  protected _steps = 0;
  protected _isOn = false;

  constructor(rules: Rules, listener: LineListener) {
    this._rules = rules;
    this._listener = listener;
  }

  send(message: PilotMessage): void {
    const { _rules: rules } = this;

    if (message.type === "train") {
      rules.train(message);
      this._begin(CALLSIGNS[message.skill], { battle: message.battle });
    } else if (message.type === "playground") {
      rules.practise(message);
      this._begin(TARGETS[message.drill], { isPlayground: true });
    }
    if (!this._isOn) return;

    if (message.type === "controls") {
      rules.hold(message);
      rules.control(message.number, message.isFiring);
      this._step();
    } else {
      ACTS[message.type]?.(rules);
      if (message.type === "leave") this._report();
    }
  }

  close(): void {
    this._isOn = false;
  }

  protected _begin(
    callsign: string,
    { battle = "dogfight", isPlayground = false }: Terms,
  ): void {
    fights += 1;
    // The server's fights count up from one: none of them is below it
    this._fight = -fights;
    this._steps = 0;
    this._isOn = true;
    this._listener.onMessage({
      type: "matched",
      fight: this._fight,
      mode: "training",
      battle,
      side: OWN_SIDE,
      opponent: { callsign, rating: null },
      isResumed: false,
      isPlayground,
      stepsPerSecond: STEPS_PER_SECOND,
      arenaMeters: ARENA_METERS[battle],
    });
  }

  protected _step(): void {
    this._rules.step();
    this._steps += 1;
    if (this._steps % STEPS_BETWEEN_VIEWS === 0) this._report();
  }

  protected _report(): void {
    const { onMessage } = this._listener;
    const { view, events, end } = trainingReport.parse(this._rules.report());

    onMessage({ type: "view", fight: this._fight, ...view });
    if (events.length > 0) onMessage({ type: "events", events });
    if (!end) return;

    this._isOn = false;
    onMessage({
      type: "ended",
      score: scoreOf(end.winner),
      ending: end.ending,
      rating: null,
    });
  }
}

const scoreOf = (winner: string | null): Ended["score"] => {
  if (winner === null) return "drawn";

  return winner === OWN_SIDE ? "won" : "lost";
};
