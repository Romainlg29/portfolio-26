import { create } from "zustand";
import type { ListedFlight } from "../flights/flight";
import { readCaller } from "../net/caller";
import { type Refusal, shareFlight } from "../net/galleryServer";
import { serverAddress } from "../serverAddress";

const REFUSAL_WORDS: Readonly<Record<Refusal, string>> = {
  hidden: "Somebody who flew in it does not want it in the gallery.",
  notTrue:
    "Lessons stay private, and so does what the server cannot fly again.",
  stillCounts:
    "It can go into the gallery in two days, once its challenge is over.",
  failed: "The server did not answer. Try again.",
};

type SharingState = {
  /** Whether everybody can see a flight, by its number, as changed in this visit */
  changed: ReadonlyMap<number, boolean>;
  /** The number of the one that is being changed */
  busy: number | null;
  /** Why the last one could not be, or null */
  refused: { id: number; words: string } | null;
};

export const useSharing = create<SharingState>()(() => ({
  changed: new Map(),
  busy: null,
  refused: null,
}));

/** A flight has gone to the server, and can be shared from now on: whoever looks reads it again. */
export const tellSent = (): void => useSharing.setState({ refused: null });

/** Whether everybody can see it. */
export const isShown = ({
  serverId,
  isShared,
}: Pick<ListedFlight, "serverId" | "isShared">): boolean =>
  serverId === null
    ? false
    : (useSharing.getState().changed.get(serverId) ?? isShared);

/** Shows it to everybody, or hides it again if they can see it. */
export const toggleShown = async (flight: ListedFlight): Promise<void> => {
  const { serverId: id } = flight;
  const address = serverAddress();
  const caller = readCaller();

  if (id === null || address === null || caller === null) return;
  if (useSharing.getState().busy !== null) return;

  const isShared = !isShown(flight);

  useSharing.setState({ busy: id, refused: null });

  const refusal = await shareFlight(address, { caller, id, isShared });

  useSharing.setState(({ changed }) =>
    refusal === null
      ? { busy: null, changed: new Map(changed).set(id, isShared) }
      : { busy: null, refused: { id, words: REFUSAL_WORDS[refusal] } },
  );
};
