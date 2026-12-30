import type { RootStore } from "@react-three/fiber";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Handover } from "@/headset/handover";
import { windowFrames } from "@/headset/windowFrames";
import { WornSession, type WornPlace } from "@/headset/WornSession";

const createSession = (): XRSession =>
  Object.assign(new EventTarget(), {
    end(this: EventTarget) {
      this.dispatchEvent(new Event("end"));

      return Promise.resolve();
    },
  }) as unknown as XRSession;

const createPage = () => {
  const xr = {
    enabled: false,
    setReferenceSpaceType: vi.fn<() => void>(),
    setFramebufferScaleFactor: vi.fn<() => void>(),
    setReferenceSpace: vi.fn<() => void>(),
    setSession: vi.fn<() => Promise<void>>(async () => {}),
    _onSessionEnd: vi.fn<() => void>(),
  };
  const state = {
    renderer: { xr, setAnimationLoop: vi.fn<() => Promise<void>>() },
    setFrameloop: vi.fn<() => void>(),
    xr: { disconnect: vi.fn<() => void>() },
  };

  return { xr, store: { getState: () => state } as unknown as RootStore };
};

const createPlace = (told: string[]): WornPlace => ({
  name: "hangar-vr",
  features: [],
  onChange: (state) => void told.push(JSON.stringify(state)),
  rehearse: () => Promise.resolve(),
  prepare: () => {
    told.push("prepare");

    return Promise.resolve();
  },
  saveBy: () => [],
  begin: () => void told.push("begin"),
  track: () => {},
  end: () => void told.push("end"),
});

const OPENED = '{"isOpen":true,"hasFailed":false}';
const FAILED = '{"hasFailed":true}';

/** Whether a frame that is asked for now is asked of the window itself. */
const hasOwnFrames = (): boolean => {
  ownFrame.mockClear();
  window.requestAnimationFrame(() => {});

  return ownFrame.mock.calls.length === 1;
};

const ownFrame = vi.fn<() => number>(() => 0);

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("window", {
    requestAnimationFrame: ownFrame,
    cancelAnimationFrame: () => {},
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a headset that shows a place", () => {
  it("gives the page back once it is taken off, and can be put on again", async () => {
    const told: string[] = [];
    const { store, xr } = createPage();
    const worn = new WornSession(store, createPlace(told));

    await worn.enter(createSession());
    expect(told).toStrictEqual([OPENED, "prepare", "begin"]);
    expect(xr.enabled).toBe(true);
    // A second press while it is on asks for nothing
    await worn.enter(createSession());
    expect(told).toHaveLength(3);

    worn.dispose();
    expect(told.at(-1)).toBe("end");
    expect(xr.enabled).toBe(false);
    expect(hasOwnFrames()).toBe(true);

    await worn.enter(createSession());
    expect(told.at(-1)).toBe("begin");
    worn.dispose();
  });
});

describe("a headset that goes on in another page", () => {
  it("is let go of without its end, which is the other page's from then on", async () => {
    const told: string[] = [];
    const { store, xr } = createPage();
    const worn = new WornSession(store, createPlace(told));
    const session = createSession();
    const hasEnded = vi.fn<() => void>();

    session.addEventListener("end", hasEnded);
    expect(worn.give()).toBeNull();
    await worn.enter(session);
    expect(worn.give()).toBe(session);
    expect(hasEnded).not.toHaveBeenCalled();
    expect(xr._onSessionEnd).toHaveBeenCalledOnce();
    expect(told.at(-1)).toBe("end");
    expect(hasOwnFrames()).toBe(true);

    void session.end();
    expect(told.filter((word) => word === "end")).toHaveLength(1);

    await worn.enter(createSession());
    expect(told.at(-1)).toBe("begin");
    worn.dispose();
  });

  it("is given back if it asks for no picture there", async () => {
    vi.useFakeTimers();

    const session = createSession();
    const hasEnded = vi.fn<() => void>();
    const page = new Handover();

    page.offer(new WornSession(createPage().store, createPlace([])));
    session.addEventListener("end", hasEnded);

    const taking = page.take(session);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(await taking).toBe(false);
    expect(hasEnded).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("is given back by a page that has nothing to show", async () => {
    const session = createSession();
    const hasEnded = vi.fn<() => void>();

    session.addEventListener("end", hasEnded);
    expect(await new Handover().take(session)).toBe(false);
    expect(hasEnded).toHaveBeenCalledOnce();
  });

  it("has the frame's own work go on while the page round it is worn", () => {
    const framed = new Handover();
    const parent = new Handover();
    const work = vi.fn<() => void>();

    parent.findFramed = () => framed;
    windowFrames.watch();
    parent.tellFrame(16);
    window.requestAnimationFrame(work);
    expect(work).not.toHaveBeenCalled();
    parent.tellFrame(32);
    expect(work).toHaveBeenCalledOnce();

    parent.tellLeft();
    expect(hasOwnFrames()).toBe(true);
  });
});

describe("a headset that cannot show a place, or not at once", () => {
  it("does not begin if it is taken off while the place is made", async () => {
    const told: string[] = [];
    const { store, xr } = createPage();
    const session = createSession();
    const worn = new WornSession(store, {
      ...createPlace(told),
      prepare: () => session.end(),
    });

    await worn.enter(session);
    expect(told).toStrictEqual([OPENED, "end"]);
    expect(xr.setSession).not.toHaveBeenCalled();
  });

  it("gives the page back when the place cannot be made", async () => {
    const told: string[] = [];
    const worn = new WornSession(createPage().store, {
      ...createPlace(told),
      prepare: () => Promise.reject(new Error("no shaders")),
    });

    await worn.enter(createSession());
    expect(told).toStrictEqual([OPENED, FAILED, "end"]);
    expect(hasOwnFrames()).toBe(true);
  });

  it("shows the place without what takes too long to make", async () => {
    vi.useFakeTimers();

    const told: string[] = [];
    const worn = new WornSession(createPage().store, {
      ...createPlace(told),
      prepare: () => new Promise(() => {}),
    });
    const entering = worn.enter(createSession());

    await vi.advanceTimersByTimeAsync(10_000);
    await entering;
    expect(told.at(-1)).toBe("begin");
    worn.dispose();
    vi.useRealTimers();
  });

  it("opens also where it could not be made ready", async () => {
    const told: string[] = [];
    const worn = new WornSession(createPage().store, {
      ...createPlace(told),
      rehearse: () => Promise.reject(new Error("no shaders")),
    });

    await worn.rehearse();
    await worn.enter(createSession());
    expect(told.at(-1)).toBe("begin");
    worn.dispose();
  });

  it("gives the page back when the headset is refused", async () => {
    vi.stubGlobal("navigator", {
      xr: { requestSession: () => Promise.reject(new Error("no")) },
    });

    const told: string[] = [];
    const worn = new WornSession(createPage().store, createPlace(told));

    await worn.enter();
    expect(told).toStrictEqual([OPENED, FAILED, '{"isOpen":false}']);
  });
});
