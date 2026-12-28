import type { FlightReplay } from "../../replay/FlightReplay";
import { useFlightReplay } from "../../replay/useFlightReplay";

/** To the right, up and ahead, by where each key is. */
const WAYS: ReadonlyMap<string, readonly [number, number, number]> = new Map([
  ["KeyA", [-1, 0, 0]],
  ["KeyD", [1, 0, 0]],
  ["KeyQ", [0, -1, 0]],
  ["KeyE", [0, 1, 0]],
  ["KeyS", [0, 0, -1]],
  ["KeyW", [0, 0, 1]],
]);

type Pressed = Pick<KeyboardEvent, "code" | "shiftKey">;

/** Flies the free camera for as long as its keys are held. */
export class FreeFlight {
  protected readonly _film: Pick<FlightReplay, "hand">;
  protected readonly _held = new Set<string>();

  constructor(film: Pick<FlightReplay, "hand">) {
    this._film = film;
  }

  /** @returns Whether it is one of its keys, while there is a camera to fly */
  press({ code, shiftKey }: Pressed): boolean {
    const isFree = useFlightReplay.getState().angle === "free";

    if (!isFree || !WAYS.has(code)) return false;

    this._held.add(code);
    this._fly(shiftKey);

    return true;
  }

  letGo({ code, shiftKey }: Pressed): void {
    this._held.delete(code);
    this._fly(shiftKey);
  }

  stop(): void {
    this._held.clear();
    this._fly(false);
  }

  protected _fly(isHurried: boolean): void {
    let right = 0;
    let up = 0;
    let ahead = 0;

    for (const code of this._held) {
      const [toRight, upward, onward] = WAYS.get(code)!;

      right += toRight;
      up += upward;
      ahead += onward;
    }
    this._film.hand?.flown.fly(right, up, ahead, isHurried);
  }
}
