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
    expect(page.requestAnimationFrame).not.toBe(own);

    expect(await takeGrant()).toBe(session);
    expect(page.requestAnimationFrame).toBe(own);
    expect(await takeGrant()).toBeNull();
  });

  it("has none where nobody was in VR, or the headset refused", async () => {
    open();
    expect(await takeGrant()).toBeNull();

    open(Promise.reject(new Error("No")));
    expect(await takeGrant()).toBeNull();
    expect(page.requestAnimationFrame).toBe(own);
  });

  it("has none once it was taken off while the page loaded", async () => {
    const session = createSession();

    open(Promise.resolve(session));
    await Promise.resolve();
    await session.end();

    expect(await takeGrant()).toBeNull();
    expect(page.requestAnimationFrame).toBe(own);
  });

  it("leaves VR where it has nothing to show in it", async () => {
    const session = createSession();

    open(Promise.resolve(session));
    await dropGrant();

    expect(session.end).toHaveBeenCalledOnce();
  });
});
