import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepWindowFrames } from "@/dogfight/vr/keepWindowFrames";

const FRAME_MILLISECONDS = 20;

/** A window that a headset has stopped: it takes requests, and never answers. */
const createStoppedWindow = () => ({
  requestAnimationFrame: vi.fn<(callback: FrameRequestCallback) => number>(
    () => 1,
  ),
  cancelAnimationFrame: vi.fn<(handle: number) => void>(),
});

describe("the window's frames while a headset is worn", () => {
  let stopped: ReturnType<typeof createStoppedWindow>;

  beforeEach(() => {
    vi.useFakeTimers();
    stopped = createStoppedWindow();
    vi.stubGlobal("window", stopped);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("go on, for one that asks again and again until its shader is made", () => {
    let asked = 0;
    const isMade = vi.fn<() => void>();
    const ask = (): void => {
      asked += 1;
      if (asked === 3) isMade();
      else window.requestAnimationFrame(ask);
    };

    keepWindowFrames();
    window.requestAnimationFrame(ask);
    vi.advanceTimersByTime(3 * FRAME_MILLISECONDS);

    expect(isMade).toHaveBeenCalledOnce();
  });

  it("can be called off, theirs and those asked for before", () => {
    const { cancelAnimationFrame } = stopped;
    const draw = vi.fn<() => void>();

    keepWindowFrames();
    window.cancelAnimationFrame(window.requestAnimationFrame(draw));
    window.cancelAnimationFrame(7);
    vi.advanceTimersByTime(FRAME_MILLISECONDS);

    expect(draw).not.toHaveBeenCalled();
    expect(cancelAnimationFrame).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("are the window's own again after, and nothing that waits is lost", () => {
    const { requestAnimationFrame, cancelAnimationFrame } = stopped;
    const draw = vi.fn<() => void>();
    const giveBack = keepWindowFrames();

    window.requestAnimationFrame(draw);
    giveBack();
    vi.advanceTimersByTime(FRAME_MILLISECONDS);

    expect(draw).toHaveBeenCalledOnce();
    expect(window.requestAnimationFrame).toBe(requestAnimationFrame);
    expect(window.cancelAnimationFrame).toBe(cancelAnimationFrame);
  });
});
