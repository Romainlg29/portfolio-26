import { SEATS, type Who } from "../combat/seats";
import { jetOf, type ShownJet } from "../combat/ShownFight";
import type { Wreck } from "../combat/wreckOf";
import type { FightEvent, Side } from "../net/messages";
import type { FlightReplay } from "../replay/FlightReplay";
import { type Boom, boomShareOf } from "../sound/boom";
import { nearness, type SoundName } from "../sound/heardOf";

/** Where a sound of the picture is half as loud. The camera is never far. */
const HALF_METERS = 450;
const LOUDEST_SPEED = 420;
/** Each round that strikes would be a buzz. */
const SECONDS_BETWEEN_ROUNDS = 0.07;
/** What it is about is heard, from however far it is watched. */
const LEAST_KILL_SHARE = 0.6;

/** What goes on without an end, as it is in one frame of the clip. */
export type SoundFrame = {
  engine: number;
  reheat: number;
  air: number;
  gun: number;
  pace: number;
};

/** One sound, and when it is in the clip. */
export type SoundCue = { name: SoundName; at: number; share: number };

/** Writes down what is to be heard in a clip, while its frames are filmed. */
export class ClipSound {
  readonly frames: SoundFrame[] = [];
  readonly cues: SoundCue[] = [];

  protected readonly _film: FlightReplay;
  protected _struckAt = -Infinity;

  constructor(film: FlightReplay) {
    this._film = film;
  }

  /** Takes in a frame, from where the camera is. */
  follow(): void {
    const { pace, trackedMissile, missiles, subject } = this._film;
    const jets = SEATS.map((who) => jetOf(this._film, who));
    const speed = Math.min(subject.velocity.length() / LOUDEST_SPEED, 1.4);
    const thrust = (jet: ShownJet): number =>
      jet.isSeen ? jet.throttle * this._shareOf(jet) : 0;
    const throttle = Math.max(...jets.map((jet) => thrust(jet)));
    const isFiring = jets.map((jet) =>
      jet.isSeen && jet.isFiring ? this._shareOf(jet) : 0,
    );

    const isMotorOn =
      trackedMissile !== null &&
      missiles.get(trackedMissile)?.isBurning === true;

    this.frames.push({
      engine: Math.min(throttle, 1),
      // A missile's motor roars as a reheat does
      reheat: isMotorOn || throttle > 1 ? 1 : 0,
      air: speed ** 2,
      gun: Math.max(...isFiring),
      pace: pace ?? 1,
    });
  }

  /**
   * Takes in what happens.
   * @param at Seconds from the start of the clip
   * @param seatOf Whom the event means by a side
   */
  tell(event: FightEvent, at: number, seatOf: (side: Side) => Who): void {
    const { missiles } = this._film;
    const jetBy = (side: Side): ShownJet => jetOf(this._film, seatOf(side));

    switch (event.type) {
      case "launched":
        this._add("launch", at, jetBy(event.by));
        break;
      case "decoyReleased":
        this._add("flare", at, jetBy(event.by));
        break;
      case "hit":
        this._strike(event.weapon === "gun", at, jetBy(event.on));
        break;
      case "missileEnded": {
        const missile = missiles.get(event.missile);

        if (missile) this._add("boom", at, missile.follower);
        break;
      }
      case "targetDowned":
        this.blowUp(at);
        break;
      case "chaffReleased":
      case "downed":
    }
  }

  /** The shock wave of a jet goes by the camera. */
  boom(at: number, boom: Boom): void {
    this.cues.push({ name: "sonicBoom", at, share: boomShareOf(boom) });
  }

  /** A jet is lost. */
  blowUp(at: number): void {
    this.cues.push(
      { name: "missile", at, share: LEAST_KILL_SHARE },
      { name: "boom", at, share: 1 },
    );
  }

  /** One is lost that the clip is not about. */
  blowUpFar(at: number, wreck: Wreck): void {
    this._add("missile", at, wreck);
    this._add("boom", at, wreck);
  }

  protected _strike(isRound: boolean, at: number, jet: ShownJet): void {
    if (isRound && at - this._struckAt < SECONDS_BETWEEN_ROUNDS) return;

    this._struckAt = at;
    this._add(isRound ? "round" : "missile", at, jet);
  }

  protected _add(
    name: SoundName,
    at: number,
    source: Pick<ShownJet, "position">,
  ): void {
    this.cues.push({ name, at, share: this._shareOf(source) });
  }

  protected _shareOf({ position }: Pick<ShownJet, "position">): number {
    return nearness(
      position.distanceTo(this._film.subject.position),
      HALF_METERS,
    );
  }
}
