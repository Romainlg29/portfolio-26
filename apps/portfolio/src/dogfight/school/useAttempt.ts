import { create } from "zustand";
import { type Attempt, fetchAttempt } from "../net/attemptServer";
import { readCaller } from "../net/caller";
import { serverAddress } from "../serverAddress";

/** The attempt that the next lesson or challenge begins with, once the server has given it. */
export const useAttempt = create<{ next: Attempt | null }>()(() => ({
  next: null,
}));

let asks = 0;

/** Asks for the next one, for whoever the pilot is now. */
export const askAttempt = async (): Promise<void> => {
  const address = serverAddress();
  const caller = readCaller();
  const ask = (asks += 1);

  // What another pilot was given is of no use
  useAttempt.setState({ next: null });
  if (address === null || caller === null) return;

  try {
    const next = await fetchAttempt(address, caller);

    if (ask === asks) useAttempt.setState({ next });
  } catch {
    // A flight without one is flown all the same, and does not count
  }
};

/** Hands it over at the start of a flight, and asks for the one after it. */
export const takeAttempt = (): Attempt | null => {
  const { next } = useAttempt.getState();

  void askAttempt();

  return next;
};
