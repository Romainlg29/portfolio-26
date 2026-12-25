import type { Frequency, PilotMessage } from "../net/messages";
import { type NoticeStatus, useNotices } from "./useNotices";

const WORKER = "/dogfight-notices.js";
const SCOPE = "/dogfight";

type AppleNavigator = Navigator & { standalone?: boolean };

/** A Mac has no screen that is touched: an iPad says that it is one. */
const isAppleTouch = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

/** What can be said before anybody is asked. */
export const readSupport = (): NoticeStatus => {
  const canNotify =
    "serviceWorker" in navigator &&
    "PushManager" in globalThis &&
    "Notification" in globalThis;

  if (canNotify) {
    return Notification.permission === "denied" ? "blocked" : "off";
  }

  return isAppleTouch() && (navigator as AppleNavigator).standalone !== true
    ? "needsHomeScreen"
    : "unavailable";
};

const show = (status: NoticeStatus): void => useNotices.setState({ status });

const findSubscription = async (): Promise<PushSubscription | null> => {
  const registration = await navigator.serviceWorker.getRegistration(SCOPE);

  return (await registration?.pushManager.getSubscription()) ?? null;
};

/** As the server writes its key. */
const readKey = ({ options }: PushSubscription): string | null =>
  options.applicationServerKey &&
  btoa(String.fromCharCode(...new Uint8Array(options.applicationServerKey)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const subscribe = async (key: string): Promise<PushSubscription> => {
  await navigator.serviceWorker.register(WORKER, { scope: SCOPE });

  const { pushManager } = await navigator.serviceWorker.ready;

  return pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
};

/**
 * Has the browser told when somebody looks for a fight, also with the page
 * closed. The browser keeps the subscription, and the server where it leads.
 */
export class Notices {
  protected readonly _send: (message: PilotMessage) => void;
  protected _key: string | null = null;

  constructor(send: (message: PilotMessage) => void) {
    this._send = send;
  }

  /**
   * The server is there. It is told again of a subscription there is, as the
   * pilot may be another by now, or the server have lost its records.
   *
   * @param key The server's public key, which an older one does not send
   */
  async greet(key?: string): Promise<void> {
    this._key = key ?? null;

    const support = key === undefined ? "unavailable" : readSupport();

    if (key === undefined || support !== "off") return show(support);

    try {
      let subscription = await findSubscription();

      if (subscription && readKey(subscription) !== key) {
        await subscription.unsubscribe();
        subscription = await subscribe(key);
      }

      if (subscription) this._tell(subscription);
      show(subscription ? "on" : "off");
    } catch {
      show("off");
    }
  }

  /** To be called by a press: a browser lets nothing else ask. */
  async turnOn(): Promise<void> {
    if (this._key === null) return;

    show("asking");

    try {
      const permission = await Notification.requestPermission();

      if (permission !== "granted") return show(readSupport());

      // The server's answer shows how it went
      this._tell(await subscribe(this._key));
    } catch {
      show("failed");
    }
  }

  async turnOff(): Promise<void> {
    show("off");

    try {
      const subscription = await findSubscription();

      if (!subscription) return;

      this._send({ type: "unsubscribe", endpoint: subscription.endpoint });
      await subscription.unsubscribe();
    } catch {
      show("on");
    }
  }

  /** Changes how often, which shows once the server has taken it. */
  async choose(frequency: Frequency): Promise<void> {
    const subscription = await findSubscription();

    if (subscription) this._tell(subscription, frequency);
  }

  /** What the server made of it. */
  hear(isSubscribed: boolean, frequency?: Frequency | null): void {
    if (frequency) useNotices.setState({ frequency });

    // Only then is it news: one that is on stays on when it is told again
    if (useNotices.getState().status !== "asking") return;

    show(isSubscribed ? "on" : "failed");
  }

  protected _tell({ endpoint }: PushSubscription, frequency?: Frequency): void {
    this._send({
      type: "subscribe",
      endpoint,
      ...(frequency && { frequency }),
    });
  }
}
