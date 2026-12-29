import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropGrant, listenForGrant, takeGrant } from "@/headset/granted";

const own = vi.fn<(callback: FrameRequestCallback) => number>(() => 1);

/** A session as a headset gives one, which it can end by itself. */
const createSession = () => {
  const target = new EventTarget();
  const session = Object.assign(target, {
    end: vi.fn<() => Promise<void>>(() => {
      target.dispatchEvent(new Event("end"));

      return Promise.resolve();
    }),
  });

  return session as unknown as XRSession & { end: typeof session.end };
};

let page: Partial<Window>;

/** Whether a frame that is asked for now is asked of the window itself. */
const hasOwnFrames = (): boolean => {
  own.mockClear();
  page.requestAnimationFrame!(() => {});

  return own.mock.calls.length === 1;
};

/** Opens a page in VR, or on a headset that refuses it. */
const open = (grantedVr?: Promise<XRSession>) => {
  page = {
    requestAnimationFrame: own,
    cancelAnimationFrame: () => {},
    ...(grantedVr && { grantedVr }),
  };
  vi.stubGlobal("window", page);
  vi.stubGlobal("navigator", { xr: new EventTarget() });
  listenForGrant();
};

beforeEach(() => own.mockClear());
afterEach(async () => {
  await dropGrant();
  vi.unstubAllGlobals();
});

describe("a page that a headset goes on in", () => {
  it("has the session, once, and the window's frames go on until then", async () => {
    const session = createSession();

    open(Promise.resolve(session));
    expect(hasOwnFrames()).toBe(false);

    expect(await takeGrant()).toBe(session);
    expect(hasOwnFrames()).toBe(true);
    expect(await takeGrant()).toBeNull();
  });

  it("has none where nobody was in VR, or the headset refused", async () => {
    open();
    expect(await takeGrant()).toBeNull();

    open(Promise.reject(new Error("No")));
    expect(await takeGrant()).toBeNull();
    expect(hasOwnFrames()).toBe(true);
  });

  it("has none once it was taken off while the page loaded", async () => {
    const session = createSession();

    open(Promise.resolve(session));
    await Promise.resolve();
    await session.end();

    expect(await takeGrant()).toBeNull();
    expect(hasOwnFrames()).toBe(true);
  });

  it("gives the page back where nothing comes of it for long", async () => {
    vi.useFakeTimers();

    const session = createSession();

    open(Promise.resolve(session));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(session.end).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(session.end).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("leaves VR where it has nothing to show in it", async () => {
    const session = createSession();

    open(Promise.resolve(session));
    await dropGrant();

    expect(session.end).toHaveBeenCalledOnce();
  });
});
