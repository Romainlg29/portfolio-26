import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WindowFrames } from "@/headset/windowFrames";

/** A window that a headset has stopped: it takes requests, and never answers. */
const createStoppedWindow = () => ({
  requestAnimationFrame: vi.fn<(callback: FrameRequestCallback) => number>(
    () => 1,
  ),
  cancelAnimationFrame: vi.fn<(handle: number) => void>(),
  setTimeout: vi.fn<(work: () => void, milliseconds?: number) => number>(
    () => 5,
  ),
  clearTimeout: vi.fn<(handle: number) => void>(),
});

let stopped: ReturnType<typeof createStoppedWindow>;
let frames: WindowFrames;

beforeEach(() => {
  stopped = createStoppedWindow();
  vi.stubGlobal("window", { ...stopped });
  frames = new WindowFrames();
});

afterEach(() => {
  frames.release();
  vi.unstubAllGlobals();
});

describe("the window's frames while a headset is worn", () => {
  it("go on without any timer, until a shader is made", async () => {
    let asked = 0;

    frames.hold();
    await new Promise<void>((isMade) => {
      const ask = (): void => {
        asked += 1;
        if (asked === 3) isMade();
        else {
          window.requestAnimationFrame(() => window.setTimeout(ask, 0));
        }
      };

      ask();
    });

    expect(asked).toBe(3);
    expect(stopped.setTimeout).not.toHaveBeenCalled();
  });

  it("come also for whoever asked before the headset stopped them", async () => {
    frames.watch();
    await new Promise<number>((resolve) => {
      window.requestAnimationFrame(resolve);
      frames.hold();
    });

    expect(stopped.cancelAnimationFrame).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("are the headset's once it draws, and one for each", () => {
    const draw = vi.fn<(time: number) => void>(() => {
      window.requestAnimationFrame(draw);
    });

    frames.hold();
    window.requestAnimationFrame(draw);
    frames.run(10);
    frames.run(20);

    expect(draw.mock.calls).toStrictEqual([[10], [20]]);
  });
});

/** How often somebody draws in a while who asks for the next one each time. */
const countDrawn = async (): Promise<number> => {
  let drawn = 0;
  const draw = (): void => {
    drawn += 1;
    window.requestAnimationFrame(draw);
  };

  draw();
  await new Promise((resolve) => {
    setTimeout(resolve, 200);
  });

  return drawn;
};

describe("the pace of the window's frames", () => {
  it("is the headset's, as the page draws by them", async () => {
    frames.hold();

    const drawn = await countDrawn();

    expect(drawn).toBeGreaterThan(1);
    expect(drawn).toBeLessThan(18);
  });

  it("is quicker once the page draws no more, and only until it does", async () => {
    frames.hold();
    frames.hurry();
    expect(await countDrawn()).toBeGreaterThan(20);

    frames.release();
    frames.hold();
    expect(await countDrawn()).toBeLessThan(18);
  });
});

describe("what waits for the window's frames", () => {
  it("can be called off, theirs and those asked for before", () => {
    const draw = vi.fn<() => void>();

    frames.hold();
    window.cancelAnimationFrame(window.requestAnimationFrame(draw));
    window.clearTimeout(window.setTimeout(draw, 0));
    window.cancelAnimationFrame(7);
    frames.run(10);

    expect(draw).not.toHaveBeenCalled();
    expect(stopped.cancelAnimationFrame).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("is left to the window where it is a timer with time", () => {
    frames.hold();

    expect(window.setTimeout(() => {}, 300)).toBe(5);
    window.clearTimeout(5);
    expect(stopped.clearTimeout).toHaveBeenCalledExactlyOnceWith(5);
  });

  it("goes back to the window after, and nothing is lost", () => {
    const draw = vi.fn<() => void>();

    frames.hold();
    window.requestAnimationFrame(draw);
    frames.release();

    const [[answer]] = stopped.requestAnimationFrame.mock.calls as [
      [FrameRequestCallback],
    ];

    answer(10);
    frames.run(20);
    expect(draw).toHaveBeenCalledOnce();
  });
});
