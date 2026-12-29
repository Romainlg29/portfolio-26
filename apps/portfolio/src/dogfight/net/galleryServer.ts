import { readShownFlights, type ShownFlight } from "../flights/flight";
import { callAs, type Caller } from "./caller";
import { httpAddress } from "./httpAddress";

const PATIENCE_MILLISECONDS = 20_000;
const NOT_FOUND = 404;
const REFUSALS: ReadonlyMap<number, Refusal> = new Map([
  [403, "hidden"],
  [409, "stillCounts"],
  [422, "notTrue"],
]);

/**
 * Another of its pilots has hidden it, it could win the challenge of the day for others, or it is
 * a lesson or did not go as its recording says.
 */
export type Refusal = "hidden" | "stillCounts" | "notTrue" | "failed";

/** What pilots show to everybody. A server from before there was a gallery has none. */
export const fetchGallery = async (
  serverAddress: string,
  signal?: AbortSignal,
): Promise<readonly ShownFlight[]> => {
  const answer = await fetch(httpAddress(serverAddress, "/gallery"), {
    signal,
    cache: "no-store",
  });

  if (answer.status === NOT_FOUND) return [];
  if (!answer.ok) throw new Error(`The gallery answers ${answer.status}`);

  return readShownFlights(await answer.json());
};

type Sharing = {
  caller: Caller;
  id: number;
  isShared: boolean;
};

/** Shows a flight to everybody, or hides it again. Returns why not, or null if all is well. */
export const shareFlight = async (
  serverAddress: string,
  { caller, id, isShared }: Sharing,
): Promise<Refusal | null> => {
  const path = `/flights/${id}/${isShared ? "show" : "hide"}`;

  try {
    const answer = await fetch(httpAddress(serverAddress, path), {
      ...callAs(caller),
      method: "POST",
      signal: AbortSignal.timeout(PATIENCE_MILLISECONDS),
    });

    return answer.ok ? null : (REFUSALS.get(answer.status) ?? "failed");
  } catch {
    return "failed";
  }
};
