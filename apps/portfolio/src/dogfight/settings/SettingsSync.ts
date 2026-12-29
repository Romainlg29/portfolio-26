import type { Welcome } from "../net/messages";
import {
  fetchSettings,
  type Part,
  sendSettings,
  type Settings,
} from "../net/settingsServer";
import { dropAgreed, keepAgreed, readAgreed } from "./agreedSettings";
import { KEPT_PARTS, type KeptPart } from "./keptParts";

/** Whoever turns a dial sends it once, when it has come to rest. */
const REST_MILLISECONDS = 2000;

const readHere = ({ storageKey }: KeptPart): string | null => {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
};

const writeHere = ({ storageKey, reread }: KeptPart, text: string): void => {
  try {
    localStorage.setItem(storageKey, text);
    reread();
  } catch {
    // This browser keeps nothing, and has its own for as long as it is open
  }
};

/**
 * Keeps the settings of the game the same in every browser that is signed in. A part that
 * was changed here since the two last met goes to the account, and any other comes from it.
 */
export class SettingsSync {
  protected readonly _serverAddress: string | null;
  /** Whose account it is, or null while nobody is signed in */
  protected _pilot: number | null = null;
  protected _agreed = new Map<Part, string>();
  protected _rest: ReturnType<typeof setTimeout> | undefined;
  protected _stops: readonly (() => void)[] = [];
  /** One thing after the other, so that no older word comes last */
  protected _asking: Promise<void> = Promise.resolve();

  constructor(serverAddress: string | null) {
    this._serverAddress = serverAddress;
  }

  /** The server is there, and says who it is. */
  meet({ account, pilot: { id } }: Welcome): Promise<void> {
    if (account === "signedOut") this._forget();
    if (account !== "signedIn" || id === undefined) return Promise.resolve();

    this._pilot = id;
    this._listen();

    return this._queue(() => this._agree(id));
  }

  dispose(): void {
    clearTimeout(this._rest);
    for (const stop of this._stops) stop();
    this._stops = [];
  }

  /** Nobody is signed in any more. The browser stays as it was set. */
  protected _forget(): void {
    this.dispose();
    this._pilot = null;
    dropAgreed();
  }

  protected _listen(): void {
    if (this._stops.length > 0) return;

    const listening = new AbortController();
    const wait = (): void => {
      clearTimeout(this._rest);
      this._rest = setTimeout(
        () => void this._queue(() => this._send()),
        REST_MILLISECONDS,
      );
    };

    // Some of it is set in the hangar, which is another page
    addEventListener("storage", wait, { signal: listening.signal });
    this._stops = [
      ...KEPT_PARTS.map(({ subscribe }) => subscribe(wait)),
      () => listening.abort(),
    ];
  }

  protected _queue(ask: () => Promise<void>): Promise<void> {
    this._asking = this._asking.then(ask).catch(() => {
      // What was changed is sent at the next visit
    });

    return this._asking;
  }

  protected async _agree(pilot: number): Promise<void> {
    if (this._serverAddress === null) return;

    const known = readAgreed(pilot);
    const kept = await fetchSettings(this._serverAddress);

    if (this._pilot !== pilot) return;

    this._agreed = new Map(known);
    for (const one of KEPT_PARTS) this._takeOver(one, kept);
    keepAgreed(pilot, this._agreed);
    await this._send();
  }

  protected _takeOver(one: KeptPart, kept: Settings): void {
    const before = this._agreed.get(one.part);
    const text = kept.get(one.part);

    if (text === undefined) {
      this._agreed.delete(one.part);

      return;
    }
    if (before !== undefined && readHere(one) !== before) return;

    writeHere(one, text);
    // As this page writes it, which can be in other words
    this._agreed.set(one.part, readHere(one) ?? text);
  }

  /** Sends what is not as it was agreed upon. */
  protected async _send(): Promise<void> {
    const pilot = this._pilot;
    const changed = new Map<Part, string>();

    for (const one of KEPT_PARTS) {
      const here = readHere(one);

      if (here !== null && here !== this._agreed.get(one.part)) {
        changed.set(one.part, here);
      }
    }

    if (this._serverAddress === null || pilot === null || changed.size === 0) {
      return;
    }

    await sendSettings(this._serverAddress, changed);
    if (this._pilot !== pilot) return;

    for (const [part, text] of changed) this._agreed.set(part, text);
    keepAgreed(pilot, this._agreed);
  }
}
