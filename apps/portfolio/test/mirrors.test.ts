import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addStrip,
  copyPicture,
  feedStrips,
  needsMirror,
  partUnder,
} from "@/shell/mirror/mirrors";
import { letGlassRest } from "../vite/stillGlass";

const SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const CHROME =
  "Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36";

describe("the picture behind the glass", () => {
  it("is copied for the browsers that cannot bend it, Chrome on an iPhone too", () => {
    expect(needsMirror(SAFARI)).toBe(true);
    expect(needsMirror(SAFARI.replace("Version/26.1", "CriOS/146.0"))).toBe(
      true,
    );
    expect(needsMirror(CHROME)).toBe(false);
  });

  it("is what lies right under a strip, whatever the picture's fineness", () => {
    const shown = { left: 10, top: 20, width: 400, height: 800 };
    const strip = { left: 10, top: 720, width: 400, height: 100 };

    expect(partUnder(strip, shown, { width: 800, height: 1600 })).toEqual([
      0, 1400, 800, 200,
    ]);
    expect(partUnder(shown, shown, { width: 300, height: 700 })).toEqual([
      0, 0, 300, 700,
    ]);
  });
});

/** A strip whose copies each take a while, and how many were made. */
const setUp = (copyMilliseconds: number) => {
  vi.useFakeTimers();

  const box = { left: 0, top: 0, width: 100, height: 100 };
  const drawImage = vi.fn(
    () => void vi.setSystemTime(Date.now() + copyMilliseconds),
  );
  const canvas = {
    width: 0,
    height: 0,
    getBoundingClientRect: () => box,
    getContext: () => ({ drawImage }),
  } as unknown as HTMLCanvasElement & { copies?: number };
  const clock = vi
    .spyOn(performance, "now")
    .mockImplementation(() => Date.now());
  const askFrame = vi.fn(() => copyPicture(canvas));
  const stopFeed = feedStrips(askFrame);
  const stopStrip = addStrip(canvas);

  return {
    canvas,
    drawImage,
    draw: () => copyPicture(canvas),
    stop: () => {
      stopStrip();
      stopFeed();
      clock.mockRestore();
    },
  };
};

describe("the glass over a still picture", () => {
  it("is not drawn again: the installed Glisse can be told so", () => {
    const glisse = readFileSync(
      new URL("../node_modules/glisse/dist/index.js", import.meta.url),
      "utf8",
    );

    expect(letGlassRest(glisse)).toContain("media.copies ?? frame");
    expect(() => letGlassRest("another version")).toThrow("Glisse");
  });
});

describe("the copies of it", () => {
  afterEach(() => void vi.useRealTimers());

  it("wait for the frame to be over, or Safari never shows it", async () => {
    const { draw, drawImage, stop } = setUp(0);

    draw();
    expect(drawImage).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(drawImage).toHaveBeenCalled();
    stop();
  });

  it("are of every picture where they cost nothing", async () => {
    const { canvas, draw, drawImage, stop } = setUp(0);

    await vi.advanceTimersByTimeAsync(0);
    drawImage.mockClear();
    for (let frame = 0; frame < 10; frame += 1) {
      draw();
      await Promise.resolve();
    }
    expect(drawImage).toHaveBeenCalledTimes(10);
    expect(canvas.copies).toBe(11);
    stop();
  });

  it("are few where they are slow, and there is one of the last picture", async () => {
    const { draw, drawImage, stop } = setUp(20);

    for (let frame = 0; frame < 10; frame += 1) {
      await Promise.resolve();
      draw();
    }
    expect(drawImage).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(drawImage).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(drawImage).toHaveBeenCalledTimes(2);
    stop();
  });
});
