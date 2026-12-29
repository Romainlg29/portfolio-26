import type { Caller } from "../net/caller";
import { fetchFlight, sendFlight, type Sent } from "../net/flightServer";
import {
  type FlownFlight,
  type ListedFlight,
  type LocalFlight,
  readLocalFlight,
} from "./flight";
import type { FlightStorage } from "./FlightStorage";
import { listLocal } from "./mergeFlights";

const MOST_KEPT = 20;

type FlightsOptions = {
  storage: FlightStorage;
  /** The combat server's, or null for a site without one */
  serverAddress: string | null;
  /** Who the pilot is to the server, or null while it has not said */
  readCaller: () => Caller | null;
};

/**
 * The training flights of this browser. They are kept in it as far as it lets
 * them, and sent to the server, if there is one, behind the visitor's back:
 * none of this may fail aloud.
 */
export class Flights {
  protected readonly _storage: FlightStorage;
  protected readonly _serverAddress: string | null;
  protected readonly _readCaller: () => Caller | null;
  protected _last: { flight: LocalFlight; file: Uint8Array } | null = null;
  /** One is sent after the other, so that none is sent twice */
  protected _sending: Promise<void> = Promise.resolve();
  protected _hasSentPending = false;

  constructor({ storage, serverAddress, readCaller }: FlightsOptions) {
    this._storage = storage;
    this._serverAddress = serverAddress;
    this._readCaller = readCaller;
  }

  /** The training flight that has just ended, also where nothing is kept. */
  get last(): ListedFlight | null {
    return this._last && listLocal(this._last.flight);
  }

  /** Another fight begins, and the last flight is not the one just flown. */
  forgetLast(): void {
    this._last = null;
  }

  /**
   * Keeps a flight, and sends it in.
   * @param isLeaving Whether the page goes away: it is sent at the next visit
   */
  async keep(
    { file, ...flown }: FlownFlight,
    isLeaving = false,
  ): Promise<void> {
    const flight = {
      attempt: null,
      ...flown,
      uploadedAs: null,
      isRefused: false,
    };

    this._last = { flight, file };

    const isKept = await quietly(this._storage.put(flight, file));

    if (isKept) await this._dropOldest();
    if (!isLeaving) await this._queue(() => this._send(flight, file));
  }

  /** What is kept here, the newest first. */
  async list(): Promise<readonly LocalFlight[]> {
    const kept = await this._readKept();
    const last = this._last?.flight;
    // What is known of the last one is newer than what is written of it
    const flights = last
      ? [...kept.filter(({ id }) => id !== last.id), last]
      : kept;

    return flights.toSorted((one, other) => other.endedAt - one.endedAt);
  }

  /** The recording of a flight. It throws if there is none to be had. */
  async read({ localId, serverId }: ListedFlight): Promise<Uint8Array> {
    const file = localId === null ? null : await this.readKept(localId);

    if (file) return file;
    if (serverId === null || this._serverAddress === null) {
      throw new Error("The recording is gone");
    }

    return fetchFlight(this._serverAddress, serverId, this._readCaller());
  }

  /** Sends what an earlier visit could not. Once in a visit is enough. */
  async sendPending(): Promise<void> {
    if (this._hasSentPending) return;

    this._hasSentPending = true;
    for (const { id } of await this.list()) {
      await this._queue(() => this._sendAgain(id));
    }
  }

  protected _queue(send: () => Promise<void>): Promise<void> {
    this._sending = this._sending.then(send).catch(() => {
      // It stays as it was, for the next visit
    });

    return this._sending;
  }

  /** It may have gone, or been sent, since it was in the list. */
  protected async _sendAgain(id: string): Promise<void> {
    const flight = (await this.list()).find((kept) => kept.id === id);

    if (flight?.uploadedAs !== null || flight.isRefused) return;

    const file = await this.readKept(id);

    if (file) await this._send(flight, file);
  }

  protected async _send(
    flight: LocalFlight,
    file: Uint8Array<ArrayBuffer>,
  ): Promise<void> {
    const caller = this._readCaller();

    if (this._serverAddress === null || caller === null) return;

    const { opponent, paints } = flight;
    const sent = await sendFlight(this._serverAddress, {
      caller,
      opponent,
      paints,
      file,
    });

    if (sent !== "later") await this._mark(flight, sent);
  }

  protected async _mark(
    flight: LocalFlight,
    sent: Exclude<Sent, "later">,
  ): Promise<void> {
    const marked: LocalFlight =
      sent === "refused"
        ? { ...flight, isRefused: true }
        : { ...flight, uploadedAs: sent.id };

    if (this._last?.flight.id === flight.id) this._last.flight = marked;

    // It can have made way for others meanwhile, and is not to come back
    const kept = await this._readKept();

    if (kept.some(({ id }) => id === flight.id)) {
      await quietly(this._storage.describe(marked));
    }
  }

  protected async _readKept(): Promise<LocalFlight[]> {
    try {
      const kept = await this._storage.list();

      return kept
        .map((flight) => readLocalFlight(flight))
        .filter((flight) => flight !== null);
    } catch {
      return [];
    }
  }

  /** What the server gave a flight of this browser to begin with, or null. */
  async readAttempt(id: string): Promise<string | null> {
    const flight = (await this.list()).find((kept) => kept.id === id);

    return flight?.attempt ?? null;
  }

  /** A recording that is still in this browser, by its id there, or null. */
  async readKept(id: string): Promise<Uint8Array<ArrayBuffer> | null> {
    if (this._last?.flight.id === id) return toOwnBytes(this._last.file);

    try {
      return toOwnBytes(await this._storage.readFile(id));
    } catch {
      return null;
    }
  }

  protected async _dropOldest(): Promise<void> {
    const kept = (await this._readKept()).toSorted(
      (one, other) => other.endedAt - one.endedAt,
    );
    const dropped = kept.slice(MOST_KEPT).map(({ id }) => id);

    if (dropped.length > 0) await quietly(this._storage.remove(dropped));
  }
}

const toOwnBytes = (file: unknown): Uint8Array<ArrayBuffer> | null =>
  file instanceof Uint8Array && file.buffer instanceof ArrayBuffer
    ? (file as Uint8Array<ArrayBuffer>)
    : null;

/** Whether it went well. A private window, or a full disk, is no trouble. */
const quietly = async (doing: Promise<void>): Promise<boolean> => {
  try {
    await doing;

    return true;
  } catch {
    return false;
  }
};
