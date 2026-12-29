import { useEffect } from "react";
import { refresh, useAccount } from "@/account/useAccount";
import { todayIs } from "@/deck/useDaily";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { listServer, mergeFlights } from "../flights/mergeFlights";
import { readCaller } from "../net/caller";
import { fetchDaily } from "../net/dailyServer";
import { fetchLeaderboard } from "../net/fetchLeaderboard";
import { fetchFlights } from "../net/flightServer";
import { fetchGallery } from "../net/galleryServer";
import { serverAddress } from "../serverAddress";
import { useJustFlown } from "./useJustFlown";
import { type FlightList, useBoard } from "./useBoard";

const ROOMS_MILLISECONDS = 3000;

/** The flights of this browser at once, and those of the server once it answers. */
const useFlightList = ({ flights }: Dogfight): void => {
  const isOpen = useBoard((state) => state.page === "flights");
  const pilot = useDogfight((state) => state.pilot?.id);

  useEffect(() => {
    if (!isOpen) return;

    const stopping = new AbortController();
    const { signal } = stopping;
    const address = serverAddress();
    const show = (list: FlightList): void => {
      if (!signal.aborted) useBoard.setState({ list });
    };
    const read = async (): Promise<void> => {
      const local = mergeFlights(await flights.list(), []);

      show({ flights: local, isPartial: false });
      if (address === null || pilot === undefined) return;

      try {
        const server = await fetchFlights(
          address,
          { pilot, caller: readCaller() },
          signal,
        );

        // Read again: one can have been sent in meanwhile
        const merged = mergeFlights(await flights.list(), server);

        show({ flights: merged, isPartial: false });
      } catch {
        show({ flights: local, isPartial: true });
      }
    };

    void read();

    return () => stopping.abort();
  }, [flights, pilot, isOpen]);
};

/** What others show, anew each time that it is looked at. */
const useGallery = (): void => {
  const isOpen = useBoard((state) => state.page === "gallery");

  useEffect(() => {
    const address = serverAddress();

    if (!isOpen || address === null) return;

    const stopping = new AbortController();
    const { signal } = stopping;

    fetchGallery(address, signal).then(
      (shown) =>
        useBoard.setState({
          gallery: shown.map((flight) => listServer(flight)),
        }),
      () => {
        if (!signal.aborted) useBoard.setState({ gallery: "failed" });
      },
    );

    return () => stopping.abort();
  }, [isOpen]);
};

/** Reads them anew each time that they are looked at. */
const useStandings = (): void => {
  const isOpen = useBoard((state) => state.page === "pilots");

  useEffect(() => {
    const address = serverAddress();

    if (!isOpen || address === null) return;

    const stopping = new AbortController();

    fetchLeaderboard(address, stopping.signal).then(
      (standings) => useBoard.setState({ standings }),
      () => {
        // Without it there is still a fight to be had
      },
    );

    return () => stopping.abort();
  }, [isOpen]);
};

/** The same for the challenge of today. */
const useFastest = (): void => {
  const isOpen = useBoard((state) => state.page === "daily");

  useEffect(() => {
    const address = serverAddress();

    if (!isOpen || address === null) return;

    const stopping = new AbortController();

    fetchDaily(address, todayIs(), stopping.signal).then(
      (fastest) => useBoard.setState({ fastest }),
      () => {
        // It can be flown all the same
      },
    );

    return () => stopping.abort();
  }, [isOpen]);
};

/** Asks again and again who has a room open, for as long as that is looked at. */
const useRooms = (dogfight: Dogfight): void => {
  const isOpen = useBoard((state) => state.page === "rooms");
  const isOnline = useDogfight((state) => state.isOnline === true);

  useEffect(() => {
    if (!isOpen || !isOnline) return;

    dogfight.listRooms();

    const timer = setInterval(() => dogfight.listRooms(), ROOMS_MILLISECONDS);

    return () => clearInterval(timer);
  }, [dogfight, isOpen, isOnline]);
};

/**
 * Asks who is signed in while that is looked at. The server knows the pilot by
 * the line, which has to be made anew once that is somebody else.
 */
const useOwner = (dogfight: Dogfight): void => {
  const isOpen = useBoard((state) => state.page === "account");
  const status = useAccount((state) => state.status);
  const username = useAccount((state) => state.overview?.username);

  useEffect(() => {
    if (isOpen) void refresh();
  }, [isOpen]);

  useEffect(() => {
    if (status !== "signedIn" && status !== "signedOut") return;

    const { account, pilot } = useDogfight.getState();
    const isKnown =
      account === status &&
      (username === undefined || username === pilot?.callsign);

    // What was typed has done its work
    useBoard.setState({ field: null });
    if (!isKnown) dogfight.meetAgain();
  }, [dogfight, status, username]);
};

const useFlown = (): void => {
  const flown = useJustFlown();

  useEffect(() => useBoard.setState({ flown }), [flown]);
};

/** Fetches what the pages of the menu tell of, while they are open. */
export const useBoardData = (dogfight: Dogfight): void => {
  useFlightList(dogfight);
  useGallery();
  useStandings();
  useFastest();
  useRooms(dogfight);
  useOwner(dogfight);
  useFlown();
};
