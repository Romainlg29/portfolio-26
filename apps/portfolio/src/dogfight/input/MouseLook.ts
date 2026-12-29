import { canPoint } from "./canPoint";

/** Whether there is a mouse, and a browser that gives it to a page. */
export const canTakeMouse = (): boolean =>
  "requestPointerLock" in Element.prototype && canPoint();

/** An iPhone takes no mouse, and has no such element at all. */
export const isMouseTaken = (): boolean => Boolean(document.pointerLockElement);

/**
 * The mouse, taken by the picture for the pilot to look round with: its pointer
 * is then gone, and it moves without an edge to stop at.
 */
export class MouseLook {
  protected readonly _onChange: (isTaken: boolean) => void;
  protected readonly _listening = new AbortController();
  protected _picture: Element | null = null;

  /** @param onChange Told when the mouse is taken, and when it is free again */
  constructor(onChange: (isTaken: boolean) => void) {
    this._onChange = onChange;
    document.addEventListener(
      "pointerlockchange",
      () => this._onChange(isMouseTaken()),
      { signal: this._listening.signal },
    );
  }

  /** Says what the mouse is over while it is taken. */
  show(picture: Element | null): void {
    this._picture = picture;
  }

  /** Asks the browser for the mouse, which it gives after a press only. */
  take(): void {
    if (canTakeMouse() && !isMouseTaken()) void this._ask();
  }

  letGo(): void {
    if (isMouseTaken()) document.exitPointerLock();
  }

  dispose(): void {
    this._listening.abort();
    this.letGo();
  }

  protected async _ask(): Promise<void> {
    try {
      await this._picture?.requestPointerLock();
    } catch {
      // Refused for a second after Escape: the next click asks again
    }
  }
}
