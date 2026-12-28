import type { LocalFlight } from "./flight";

/**
 * Where a browser keeps flights. Any of it may fail, and what it gives back may
 * be from another version of the page: whoever reads it has to look at it.
 */
export type FlightStorage = {
  list: () => Promise<readonly unknown[]>;
  readFile: (id: string) => Promise<unknown>;
  /** Puts a flight there, in place of the one of that id. */
  put: (flight: LocalFlight, file: Uint8Array) => Promise<void>;
  /** Changes what is known of a flight, and leaves its recording. */
  describe: (flight: LocalFlight) => Promise<void>;
  remove: (ids: readonly string[]) => Promise<void>;
};

const DATABASE = "dogfight-flights";
const VERSION = 1;
/** Apart, so that a list does not read all recordings. */
const FLIGHTS = "flights";
const FILES = "files";

const troubleOf = (error: DOMException | null): Error =>
  error ?? new Error("The browser keeps nothing");

const openDatabase = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, VERSION);

    opening.addEventListener("upgradeneeded", () => {
      opening.result.createObjectStore(FLIGHTS, { keyPath: "id" });
      opening.result.createObjectStore(FILES);
    });
    opening.addEventListener("success", () => resolve(opening.result));
    opening.addEventListener("error", () => reject(troubleOf(opening.error)));
  });

const answerOf = <Answer>(request: IDBRequest<Answer>): Promise<Answer> =>
  new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(troubleOf(request.error)));
  });

/** Settles once all of it is on the disk, or none of it is. */
const doneOf = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve());
    transaction.addEventListener("abort", () =>
      reject(troubleOf(transaction.error)),
    );
  });

/** Keeps flights in IndexedDB, which it opens the first time it is needed. */
export const createFlightStorage = (): FlightStorage => {
  let opening: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => (opening ??= openDatabase());
  const write = async (
    change: (flights: IDBObjectStore, files: IDBObjectStore) => void,
  ): Promise<void> => {
    const database = await open();
    const transaction = database.transaction([FLIGHTS, FILES], "readwrite");

    change(transaction.objectStore(FLIGHTS), transaction.objectStore(FILES));
    await doneOf(transaction);
  };
  const read = async (name: string): Promise<IDBObjectStore> =>
    (await open()).transaction(name).objectStore(name);

  return {
    list: async () => answerOf<unknown[]>((await read(FLIGHTS)).getAll()),
    readFile: async (id) => answerOf<unknown>((await read(FILES)).get(id)),
    put: (flight, file) =>
      write((flights, files) => {
        flights.put(flight);
        files.put(file, flight.id);
      }),
    describe: (flight) => write((flights) => void flights.put(flight)),
    remove: (ids) =>
      write((flights, files) => {
        for (const id of ids) {
          flights.delete(id);
          files.delete(id);
        }
      }),
  };
};
