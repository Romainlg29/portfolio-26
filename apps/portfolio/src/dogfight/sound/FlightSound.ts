import { useSound } from "@/sound/useSound";
import { useBoard } from "../board/useBoard";
import { passedAt } from "../boot/selfTest";
import type { Dogfight } from "../combat/Dogfight";
import { isBotFight, useDogfight } from "../combat/useDogfight";
import type { Theatre } from "../replay/Theatre";
import { CockpitVoices } from "../voices/CockpitVoices";
import { isInVr } from "../vr/useVr";
import { CockpitSound } from "./CockpitSound";

type Flight = Pick<Dogfight, "combat" | "boot" | "school"> & {
  /** What tells of a sonic boom at the camera */
  theatre: Pick<Theatre, "listen">;
};

/** What makes a flight heard: the sounds of the seat, and those who speak over them. */
export class FlightSound {
  protected readonly _flight: Flight;
  protected readonly _sound: CockpitSound;
  protected readonly _voices: CockpitVoices;
  protected readonly _stops: readonly (() => void)[];
  protected _followedAt = performance.now();
  /** How many parts of the helmet have passed their test */
  protected _passed = 0;
  protected _wasFlown = false;

  protected constructor(flight: Flight, sound: CockpitSound) {
    const { combat, school, theatre } = flight;
    const voices = new CockpitVoices(sound.context);

    this._flight = flight;
    this._sound = sound;
    this._voices = voices;
    this._expect();
    this._stops = [
      combat.onEvent((event) => {
        sound.strike(event, combat);
        voices.hear(event, combat);
      }),
      theatre.listen({ onBoom: (boom) => sound.boom(boom, combat) }),
      school.onChime((chime) => sound.chime(chime)),
      school.lecture.onSay((lines) => voices.teach(lines)),
      // What a flight may need is fetched as it begins
      useDogfight.subscribe(({ stage }, before) => {
        if (stage === "fight" && before.stage !== "fight") {
          this._expect();
        }
      }),
    ];
  }

  static async create(flight: Flight): Promise<FlightSound> {
    return new FlightSound(flight, await CockpitSound.create());
  }

  /** Follows the fight, by a clock of its own. */
  follow(): void {
    const { combat, boot } = this._flight;
    const { stage, isPaused, mode, watching } = useDogfight.getState();
    const isStill = isPaused && mode === "training";
    // There is no seat to hear it from once the pilot is out
    const isAboard = stage === "fight" && !isStill && !combat.isOut;
    const isListening =
      useSound.getState().isOn &&
      (isInVr() || document.visibilityState === "visible");

    this._speak(isAboard && watching === null, isStill, isListening);
    this._sound.follow(combat, isListening && isAboard, boot.light.share);
    this._test(isListening && isAboard);
  }

  dispose(): void {
    for (const stop of this._stops) stop();
    this._sound.dispose();
  }

  /** A coach has a word in fights against a bot alone. */
  protected _expect(): void {
    const { run, lecture } = this._flight.school;
    const isTaught = run !== null || isBotFight(useDogfight.getState());

    this._voices.expect(isTaught ? lecture.lines : []);
  }

  protected _speak(
    isFlown: boolean,
    isStill: boolean,
    isListening: boolean,
  ): void {
    const { _voices: voices } = this;
    const now = performance.now();
    const seconds = (now - this._followedAt) / 1000;

    this._followedAt = now;
    // What was said of a moment is of no use after a break
    if (this._wasFlown && isStill) voices.hush();
    this._wasFlown = isFlown;
    voices.follow(isFlown ? this._flight.combat : null, {
      seconds,
      isHeard: isListening,
      isChoosing: useBoard.getState().page === "setup",
    });
    this._sound.isTalkedOver = isListening && voices.isSpeaking;
  }

  protected _test(isHeard: boolean): void {
    const { boot } = this._flight;
    const passed = boot.isTesting ? passedAt(boot.seconds) : 0;

    if (passed > this._passed && isHeard) {
      this._sound.passTest();
      this._voices.passTest(passed - 1);
    }
    this._passed = passed;
  }
}
