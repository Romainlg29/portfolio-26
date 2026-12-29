import * as z from "zod/mini";
import type { Paint } from "@/deck/useLook";
import { readServerFlights, type ServerFlight } from "../flights/flight";
import { callAs, type Caller } from "./caller";
import { httpAddress } from "./httpAddress";

/** The server takes no more. */
const LARGEST_BYTES = 6 * 1024 * 1024;
const PATIENCE_MILLISECONDS = 60_000;
const NOT_FOUND = 404;
/** It is no recording, or too large, and will not be another time either. */
const REFUSALS: ReadonlySet<number> = new Set([400, 413]);

const kept = z.object({ id: z.number() });

/** What became of a flight that was sent in: `later` is worth another try. */
export type Sent = { id: number } | "refused" | "later";

/** Whose flights are asked for, and what shows that they may have them. */
export type Owner = { pilot: number; caller: Caller | null };

/** Nobody says who they are where the server has not said it either. */
const callAsAny = (caller: Caller | null) => (caller ? callAs(caller) : {});

/**
 * The last flights of the pilot who asks, the newest first. A server from before there
 * were any has none.
 */
export const fetchFlights = async (
  serverAddress: string,
  { pilot, caller }: Owner,
  signal?: AbortSignal,
): Promise<readonly ServerFlight[]> => {
  const address = httpAddress(serverAddress, `/pilots/${pilot}/flights`);
  // The one that has just been flown is not in an answer from before
  const answer = await fetch(address, {
    ...callAsAny(caller),
    signal,
    cache: "no-store",
  });

  if (answer.status === NOT_FOUND) return [];
  if (!answer.ok) throw new Error(`The flights answer ${answer.status}`);

  return readServerFlights(await answer.json());
};

/** The recording of a flight: one of whoever asks, or one that is shown to everybody. */
export const fetchFlight = async (
  serverAddress: string,
  id: number,
  caller: Caller | null,
): Promise<Uint8Array<ArrayBuffer>> => {
  const answer = await fetch(httpAddress(serverAddress, `/flights/${id}`), {
    ...callAsAny(caller),
    cache: "no-store",
  });

  if (!answer.ok) throw new Error(`The flight answers ${answer.status}`);

  return new Uint8Array(await answer.arrayBuffer());
};

type Sending = {
  caller: Caller;
  opponent: string;
  paints: readonly Paint[];
  file: Uint8Array<ArrayBuffer>;
};

/** Sends a training flight in, for bots to learn from. */
export const sendFlight = async (
  serverAddress: string,
  { caller, opponent, paints, file }: Sending,
): Promise<Sent> => {
  if (file.length > LARGEST_BYTES) return "refused";

  const against = new URLSearchParams({
    opponent,
    paints: paints.join(","),
  }).toString();

  const { credentials, headers } = callAs(caller);

  try {
    const answer = await fetch(
      httpAddress(serverAddress, `/flights?${against}`),
      {
        method: "POST",
        credentials,
        headers: {
          ...headers,
          "Content-Type": "application/octet-stream",
        },
        body: file,
        signal: AbortSignal.timeout(PATIENCE_MILLISECONDS),
      },
    );

    if (REFUSALS.has(answer.status)) return "refused";

    return answer.ok ? z.parse(kept, await answer.json()) : "later";
  } catch {
    return "later";
  }
};
