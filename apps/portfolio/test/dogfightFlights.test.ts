import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FlownFlight, LocalFlight } from "@/dogfight/flights/flight";
import { findJustFlown } from "@/dogfight/flights/findJustFlown";
import { Flights } from "@/dogfight/flights/Flights";
import type { FlightStorage } from "@/dogfight/flights/FlightStorage";
import { mergeFlights } from "@/dogfight/flights/mergeFlights";
import { describeLength, describeScore } from "@/dogfight/menu/flightWords";
import { fetchFlights } from "@/dogfight/net/flightServer";

const ADDRESS = "wss://combat.test/v1/play";
const CREATED = 201;
const OWNER = {
  pilot: 4,
  caller: { type: "browser", token: "secret" },
} as const;

const createStorage = () => {
  const flights = new Map<string, unknown>();
  const files = new Map<string, unknown>();
  const storage: FlightStorage = {
    list: () => Promise.resolve([...flights.values()]),
    readFile: (id) => Promise.resolve(files.get(id)),
    put: (flight, file) => {
      flights.set(flight.id, flight);
      files.set(flight.id, file);

      return Promise.resolve();
    },
    describe: (flight) => {
      flights.set(flight.id, flight);

      return Promise.resolve();
    },
    remove: (ids) => {
      for (const id of ids) {
        flights.delete(id);
        files.delete(id);
      }

      return Promise.resolve();
    },
  };

  return { storage, flights, files };
};

const refuse = () => Promise.reject(new Error("Private window"));

const noStorage: FlightStorage = {
  list: refuse,
  readFile: refuse,
  put: refuse,
  describe: refuse,
  remove: refuse,
};

const flownAt = (endedAt: number): FlownFlight => ({
  id: `flight-${endedAt}`,
  opponent: "Rookie",
  paints: ["gold", "aggressor"],
  score: "won",
  ending: "shotDown",
  seconds: 60,
  endedAt,
  file: new Uint8Array([endedAt]),
});

const local = (
  endedAt: number,
  uploadedAs: number | null = null,
): LocalFlight => {
  const { file, ...flight } = flownAt(endedAt);

  return { ...flight, attempt: null, uploadedAs, isRefused: file.length === 0 };
};

const server = (id: number, endedAt: number) => ({
  id,
  mode: "ranked" as const,
  side: "two" as const,
  opponent: "Falcon",
  players: [],
  paints: ["grey" as const, "ocean" as const],
  score: "lost" as const,
  ending: "shotDown",
  seconds: 90,
  endedAt,
  isShared: false,
});

const answer = vi.fn<typeof fetch>();

beforeEach(() => {
  answer.mockReset();
  vi.stubGlobal("fetch", answer);
});
afterEach(() => vi.unstubAllGlobals());

const createFlights = (storage: FlightStorage, token: string | null = null) =>
  new Flights({
    storage,
    serverAddress: ADDRESS,
    readCaller: () => (token === null ? null : { type: "browser", token }),
  });

describe("the flights of a browser", () => {
  it("are the last twenty, the newest first", async () => {
    const { storage, files } = createStorage();
    const flights = createFlights(storage);

    for (let i = 1; i <= 23; i += 1) await flights.keep(flownAt(i));

    const listed = await flights.list();

    expect(listed).toHaveLength(20);
    expect(listed[0]!.endedAt).toBe(23);
    expect(files.size).toBe(20);
    expect(answer).not.toHaveBeenCalled();
  });

  it("are read back as they were, and what is no flight is passed over", async () => {
    const { storage, flights: kept, files } = createStorage();

    await createFlights(storage).keep(flownAt(5));
    kept.set("odd", { id: "odd", seconds: "long" });

    const later = createFlights(storage);
    const [listed, ...others] = mergeFlights(await later.list(), []);

    expect(others).toEqual([]);
    expect(await later.read(listed!)).toEqual(new Uint8Array([5]));
    files.set("flight-5", "not bytes");
    await expect(later.read(listed!)).rejects.toThrow();
  });

  it("are sent in, and marked", async () => {
    const { storage } = createStorage();
    const flights = createFlights(storage, "secret");

    answer.mockResolvedValue(Response.json({ id: 9 }, { status: CREATED }));
    await flights.keep(flownAt(5));

    const [address, request] = answer.mock.calls[0]!;

    expect(address).toBe(
      "https://combat.test/v1/flights?opponent=Rookie&paints=gold%2Caggressor",
    );
    expect(request!.headers).toMatchObject({ Authorization: "Bearer secret" });
    expect((await flights.list())[0]!.uploadedAs).toBe(9);
  });

  it("are sent in at the next visit if they could not be", async () => {
    const { storage } = createStorage();

    answer.mockRejectedValueOnce(new Error("No line"));
    await createFlights(storage, "secret").keep(flownAt(5));
    answer.mockResolvedValue(Response.json({ id: 9 }, { status: CREATED }));

    const next = createFlights(storage, "secret");

    await next.sendPending();
    await next.sendPending();
    expect((await next.list())[0]!.uploadedAs).toBe(9);
    expect(answer).toHaveBeenCalledTimes(2);
  });

  it("are not sent again once the server has refused them", async () => {
    const { storage } = createStorage();

    answer.mockResolvedValue(new Response(null, { status: 400 }));
    await createFlights(storage, "secret").keep(flownAt(5));
    await createFlights(storage, "secret").sendPending();
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it("are still sent, and the last one is there, where nothing can be kept", async () => {
    const flights = createFlights(noStorage, "secret");

    answer.mockResolvedValue(Response.json({ id: 9 }, { status: CREATED }));
    await flights.keep(flownAt(5));
    expect(flights.last).toMatchObject({ opponent: "Rookie", serverId: 9 });
    expect(await flights.read(flights.last!)).toEqual(new Uint8Array([5]));
  });
});

describe("the list of flights", () => {
  it("has those of both, the newest first, and none twice", () => {
    const merged = mergeFlights(
      [local(3000), local(9000, 7)],
      [server(7, 9), server(6, 5)],
    );

    expect(merged.map(({ key }) => key)).toEqual([
      "local-flight-9000",
      "server-6",
      "local-flight-3000",
    ]);
  });

  it("has none of a server that knows of none", async () => {
    answer.mockResolvedValue(new Response(null, { status: 404 }));
    expect(await fetchFlights(ADDRESS, OWNER)).toEqual([]);
    expect(answer.mock.calls[0]![0]).toBe(
      "https://combat.test/v1/pilots/4/flights",
    );
  });

  it("refuses an answer that is no list", async () => {
    answer.mockResolvedValue(Response.json([{ id: "seven" }]));
    await expect(fetchFlights(ADDRESS, OWNER)).rejects.toThrow();
  });

  it("finds the fight that was just flown", () => {
    const fight = { mode: "ranked", opponent: "Falcon" } as const;
    const flights = [server(6, 1000)];

    expect(findJustFlown(flights, fight, 1_010_000)?.serverId).toBe(6);
    expect(findJustFlown(flights, fight, 9_000_000)).toBeNull();
  });

  it("says how long and how it went", () => {
    expect(describeLength(65.9)).toBe("1:05");
    expect(describeScore({ score: "won", ending: "forfeited" })).toBe("Won");
    expect(describeScore({ score: "drawn", ending: null })).toBe("Left");
  });
});
