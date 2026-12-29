import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board } from "@/deck/board";
import { readBoard, toBoard } from "@/dogfight/board/readBoard";
import { openPage, useBoard } from "@/dogfight/board/useBoard";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import type { ListedFlight, ServerFlight } from "@/dogfight/flights/flight";
import { mergeFlights } from "@/dogfight/flights/mergeFlights";
import { isShown, tellSent, useSharing } from "@/dogfight/gallery/useSharing";
import { fetchFlight } from "@/dogfight/net/flightServer";
import { fetchGallery } from "@/dogfight/net/galleryServer";
import { rosterOf } from "@/dogfight/replay/roster";
import {
  COMPACT_ROOM,
  FLYING_ROOM,
  SIDEWAYS_ROOM,
  WORN_ROOM,
} from "@/jet/cockpit/pages/boardLayout";
import { expectToFit } from "./expectToFit";

const ADDRESS = "wss://combat.test/v1/play";
const HIDDEN = 403;

vi.mock("@/dogfight/serverAddress", () => ({ serverAddress: () => ADDRESS }));

const flight: ServerFlight = {
  id: 7,
  mode: "ranked",
  side: "two",
  opponent: "Heron",
  players: [],
  paints: [],
  score: "won",
  ending: "shotDown",
  seconds: 90,
  endedAt: 5,
  isShared: false,
};
const listed = (id: number): ListedFlight => ({
  ...flight,
  key: `server-${id}`,
  localId: null,
  serverId: id,
});

const dogfight = {} as Dogfight;
const context = {
  dogfight,
  isCompact: false,
  isSideways: false,
  isWorn: false,
  layout: null,
};
const read = (): Board => toBoard(readBoard(context));
const namesOn = ({ groups, tabs }: Board) =>
  [...groups.flatMap(({ keys }) => keys), ...tabs].map(({ name }) => name);
const press = (id: string): void => {
  const { groups, tabs } = readBoard(context);

  [...groups.flatMap(({ keys }) => keys), ...tabs].find((key) => key.id === id)!
    .press!();
};

const expectToFitAnywhere = (): void => {
  const readFor = (changed: Partial<typeof context>) =>
    toBoard(readBoard({ ...context, ...changed }));

  expectToFit(read(), FLYING_ROOM);
  expectToFit(readFor({ isCompact: true }), COMPACT_ROOM);
  expectToFit(readFor({ isCompact: true, isSideways: true }), SIDEWAYS_ROOM);
  expectToFit(readFor({ isWorn: true }), WORN_ROOM);
};

const answer = vi.fn<typeof fetch>();

beforeEach(() => {
  answer.mockReset();
  vi.stubGlobal("fetch", answer);
  vi.stubGlobal("localStorage", { getItem: () => "secret" });
  useDogfight.setState(useDogfight.getInitialState());
  useBoard.setState(useBoard.getInitialState());
  useSharing.setState(useSharing.getInitialState());
  openPage("flights");
});
afterEach(() => vi.unstubAllGlobals());

describe("sharing one's flights", () => {
  it("shares the one that is pressed, and takes it back at the next press", async () => {
    useBoard.setState({ list: { flights: [listed(7)], isPartial: false } });
    press("share-flights");
    expect(read().title).toBe("Share your flights");

    answer.mockResolvedValue(new Response(null, { status: 204 }));
    press("share-server-7");
    await vi.waitFor(() => expect(isShown(listed(7))).toBe(true));
    press("share-server-7");
    await vi.waitFor(() => expect(isShown(listed(7))).toBe(false));

    expect(answer.mock.calls.map(([address]) => address)).toEqual([
      "https://combat.test/v1/flights/7/show",
      "https://combat.test/v1/flights/7/hide",
    ]);
    expect(answer.mock.calls[0]![1]!.headers).toEqual({
      Authorization: "Bearer secret",
    });
  });

  it("says why one cannot be shared", async () => {
    useBoard.setState({ list: { flights: [listed(7)], isPartial: false } });
    press("share-flights");
    answer.mockResolvedValue(new Response(null, { status: HIDDEN }));
    press("share-server-7");
    await vi.waitFor(() => expect(read().alert).toMatch(/does not want it/));
    expect(isShown(listed(7))).toBe(false);
  });

  it("offers only what the server has", () => {
    const here = { ...listed(8), key: "local-8", localId: "8", serverId: null };

    useBoard.setState({ list: { flights: [here], isPartial: false } });
    expect(namesOn(read())).toEqual(["Heron", "Gallery"]);
  });
});

describe("the menu with one's flights", () => {
  it("is read again once a flight is with the server", () => {
    const readAgain = vi.fn<() => void>();
    const stop = useSharing.subscribe(readAgain);

    tellSent();
    stop();
    expect(readAgain).toHaveBeenCalledOnce();
  });

  it("has room for all of it", () => {
    const flights = Array.from({ length: 20 }, (_item, id) => listed(id));

    useBoard.setState({
      isSharing: true,
      list: { flights, isPartial: false },
    });
    useSharing.setState({ refused: { id: 7, words: "Try again. ".repeat(5) } });
    expectToFitAnywhere();
    useBoard.setState({ isSharing: false });
    expectToFitAnywhere();
    openPage("gallery");
    useBoard.setState({
      gallery: flights.map((shown) => ({
        ...shown,
        pilot: "Longest Callsign 99",
        opponent: "Cobalt Tempest 35",
      })),
    });
    expectToFitAnywhere();
  });

  it("knows of a flight of this browser what the server says of it", () => {
    const { mode: _mode, side: _side, players: _players, ...rest } = flight;
    const local = {
      ...rest,
      id: "here",
      uploadedAs: 7,
      isRefused: false,
      attempt: null,
    };
    const merged = (isShared: boolean) =>
      mergeFlights([local], [{ ...flight, isShared }]);

    expect(merged(true)).toMatchObject([{ key: "local-here", isShared: true }]);
    expect(merged(false)[0]!.isShared).toBe(false);
  });
});

describe("the gallery", () => {
  it("lists what others show, by who shows it", async () => {
    answer.mockResolvedValue(Response.json([{ ...flight, pilot: "Falcon" }]));

    const [shown] = await fetchGallery(ADDRESS);

    expect(shown!.pilot).toBe("Falcon");
    openPage("gallery");
    useBoard.setState({ gallery: [{ ...listed(7), pilot: "Falcon" }] });

    const key = read().groups[0]!.keys[0]!;

    expect(key).toMatchObject({
      name: "Falcon",
      note: "Won against Heron, 1:30",
    });
    readBoard(context).back!.press!();
    expect(useBoard.getState().page).toBe("flights");
  });

  it("is empty at a server from before there was one", async () => {
    answer.mockResolvedValue(new Response(null, { status: 404 }));
    expect(await fetchGallery(ADDRESS)).toEqual([]);
  });

  it("does not call the pilot of another's flight the visitor", () => {
    const header = { teams: [], rangeHasTargets: null } as never;
    const own = (pilot?: string) =>
      rosterOf(header, { ...listed(7), pilot })[0]!.callsign;

    expect(own("Falcon")).toBe("Falcon");
    expect(own()).toBe("You");
  });

  it("asks for a recording as who the visitor is, and keeps no copy", async () => {
    answer.mockImplementation(() =>
      Promise.resolve(new Response(new Uint8Array([1]))),
    );
    await fetchFlight(ADDRESS, 7, { type: "account" });
    await fetchFlight(ADDRESS, 7, null);

    expect(answer.mock.calls[0]![1]).toMatchObject({
      credentials: "include",
      cache: "no-store",
    });
    expect(answer.mock.calls[1]![1]!.headers).toBeUndefined();
  });
});
