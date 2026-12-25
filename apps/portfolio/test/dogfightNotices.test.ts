import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PilotMessage } from "@/dogfight/net/messages";
import { Notices, readSupport } from "@/dogfight/notices/Notices";
import { useNotices } from "@/dogfight/notices/useNotices";

const KEY = "AQID-_8";
const ENDPOINT = "https://push.example/abc";

/** A browser that can be subscribed, and what it keeps. */
const createBrowser = (permission: NotificationPermission = "granted") => {
  let subscription: PushSubscription | null = null;
  const pushManager = {
    getSubscription: () => Promise.resolve(subscription),
    subscribe: vi.fn(
      ({ applicationServerKey }: { applicationServerKey: string }) => {
        const key = Buffer.from(applicationServerKey, "base64url");

        subscription = {
          endpoint: ENDPOINT,
          options: { applicationServerKey: Uint8Array.from(key).buffer },
          unsubscribe: () => {
            subscription = null;

            return Promise.resolve(true);
          },
        } as unknown as PushSubscription;

        return Promise.resolve(subscription);
      },
    ),
  };
  const registration = { pushManager };

  vi.stubGlobal("PushManager", {});
  vi.stubGlobal("Notification", {
    permission: "default",
    requestPermission: () => {
      vi.stubGlobal("Notification", { permission });

      return Promise.resolve(permission);
    },
  });
  vi.stubGlobal("navigator", {
    userAgent: "a browser",
    maxTouchPoints: 0,
    serviceWorker: {
      register: () => Promise.resolve(registration),
      ready: Promise.resolve(registration),
      getRegistration: () => Promise.resolve(registration),
    },
  });

  return { pushManager, isSubscribed: () => subscription !== null };
};

const status = () => useNotices.getState().status;

let said: PilotMessage[] = [];
let notices = new Notices((message) => said.push(message));

beforeEach(() => {
  said = [];
  notices = new Notices((message) => said.push(message));
  useNotices.setState(useNotices.getInitialState());
});

afterEach(() => vi.unstubAllGlobals());

describe("notices of who looks for a fight", () => {
  it("are on once the server has taken them", async () => {
    createBrowser();
    await notices.greet(KEY);
    expect(status()).toBe("off");

    await notices.turnOn();
    expect(said).toEqual([{ type: "subscribe", endpoint: ENDPOINT }]);
    expect(status()).toBe("asking");

    notices.hear(true);
    expect(status()).toBe("on");
  });

  it("say when the server or the visitor does not want them", async () => {
    createBrowser();
    await notices.greet(KEY);
    await notices.turnOn();
    notices.hear(false);
    expect(status()).toBe("failed");

    createBrowser("denied");
    await notices.greet(KEY);
    await notices.turnOn();
    expect(status()).toBe("blocked");
  });

  it("are told to the server again on each visit", async () => {
    const { pushManager } = createBrowser();

    await pushManager.subscribe({ applicationServerKey: KEY });
    await notices.greet(KEY);

    expect(status()).toBe("on");
    expect(said).toEqual([{ type: "subscribe", endpoint: ENDPOINT }]);
    expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
  });

  it("are asked for anew when the server has another key", async () => {
    const { pushManager } = createBrowser();

    await pushManager.subscribe({ applicationServerKey: "BBBB" });
    await notices.greet(KEY);

    expect(pushManager.subscribe).toHaveBeenCalledTimes(2);
    expect(status()).toBe("on");
  });

  it("are turned off in the browser and on the server", async () => {
    const browser = createBrowser();

    await browser.pushManager.subscribe({ applicationServerKey: KEY });
    await notices.greet(KEY);
    await notices.turnOff();

    expect(said.at(-1)).toEqual({ type: "unsubscribe", endpoint: ENDPOINT });
    expect(browser.isSubscribed()).toBe(false);
    expect(status()).toBe("off");
  });
});

describe("how often notices come and whether they do", () => {
  it("come as often as the server has kept it", async () => {
    const { pushManager } = createBrowser();

    await pushManager.subscribe({ applicationServerKey: KEY });
    await notices.greet(KEY);
    notices.hear(true, "daily");
    expect(useNotices.getState().frequency).toBe("daily");

    await notices.choose("eachTime");
    expect(said.at(-1)).toEqual({
      type: "subscribe",
      endpoint: ENDPOINT,
      frequency: "eachTime",
    });
    expect(useNotices.getState().frequency).toBe("daily");

    notices.hear(true, "eachTime");
    expect(useNotices.getState().frequency).toBe("eachTime");
  });

  it("are not offered by an older server", async () => {
    createBrowser();
    await notices.greet();

    expect(status()).toBe("unavailable");
  });
});

describe("a browser that cannot notify", () => {
  const support = (userAgent: string, more: object = {}) => {
    vi.stubGlobal("navigator", { userAgent, maxTouchPoints: 0, ...more });

    return readSupport();
  };

  it("is sent to the Home Screen on an iPhone or iPad only", () => {
    const touch = { maxTouchPoints: 5 };

    expect(support("Mozilla/5.0 (iPhone; CPU iPhone OS 26_1)")).toBe(
      "needsHomeScreen",
    );
    expect(support("Mozilla/5.0 (Macintosh; Intel)", touch)).toBe(
      "needsHomeScreen",
    );
    expect(support("Mozilla/5.0 (Macintosh; Intel)")).toBe("unavailable");
    expect(support("Mozilla/5.0 (Linux; Android 16)", touch)).toBe(
      "unavailable",
    );
    // Too old an iPhone, as it is on the Home Screen already
    expect(support("(iPhone)", { standalone: true })).toBe("unavailable");
  });
});
