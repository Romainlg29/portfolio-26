import { isHeadset } from "@/quality/isHeadset";
import { windowFrames } from "./windowFrames";
import type { WornSession } from "./WornSession";

declare global {
  interface Window {
    /** How the hangar and the fight in its frame pass a headset to one another */
    handover?: Handover | undefined;
  }
}

/**
 * One headset for two pages, of which one is in a frame of the other. It is worn all
 * along: the page that shows its place gives the session to the other, which
 * draws in it from then on. Both are of one origin, so they call each other.
 */
export class Handover {
  /** The page in this one's frame, while there is one */
  findFramed: (() => Handover | undefined) | null = null;

  protected _worn: WornSession | null = null;
  protected _isFollowing = false;

  /** Whether this page's own place is what the headset shows, or is about to. */
  get isWorn(): boolean {
    return this._worn?.isOpen === true;
  }

  /**
   * The place of this page is ready to be shown.
   * @returns Takes it away
   */
  offer(worn: WornSession): () => void {
    this._worn = worn;

    return () => {
      if (this._worn === worn) this._worn = null;
    };
  }

  /** The page round this one shows no more in a headset. */
  stopFollowing(): void {
    if (!this._isFollowing) return;

    this._isFollowing = false;
    windowFrames.release();
  }

  /**
   * A frame of the page round this one, which is worn. A headset stops the window's
   * own in both, and this page still has to get ready.
   * @hot
   */
  run(milliseconds: number): void {
    if (!this._isFollowing) windowFrames.hold();
    this._isFollowing = true;
    windowFrames.run(milliseconds);
  }

  /** Has the framed page go on by this one's frames. @hot */
  readonly tellFrame = (milliseconds: number): void =>
    this.findFramed?.()?.run(milliseconds);

  /** The window has its own frames again, or another page draws. */
  readonly tellLeft = (): void => this.findFramed?.()?.stopFollowing();

  /** Stops showing this page's place, and leaves the headset on. */
  give(): XRSession | null {
    return this._worn?.give() ?? null;
  }

  /**
   * Shows this page's place in it.
   * @returns Whether it does. If not, the headset has been given back
   */
  async take(session: XRSession): Promise<boolean> {
    // Its clock begins anew: what is still to be made waits by it
    this.stopFollowing();
    if (!this._worn) {
      await session.end();

      return false;
    }

    await this._worn.enter(session);

    return this._worn.isDrawing();
  }
}

/** This page's own. */
export const handover = new Handover();

/** Lets the page round this one find it, before anything here waits for a frame. */
export const openHandover = (): void => {
  window.handover = handover;
  if (isHeadset()) windowFrames.watch();
};
