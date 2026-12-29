import * as z from "zod/mini";
import { callAs, type Caller } from "./caller";
import { httpAddress } from "./httpAddress";

const PATIENCE_MILLISECONDS = 60_000;

const standing = z.object({
  place: z.number(),
  callsign: z.string(),
  seconds: z.number(),
});
const flown = z.object({ seconds: z.number(), standing });

/** Somebody's best at the challenge of a day. */
export type DailyStanding = z.infer<typeof standing>;

const addressOf = (serverAddress: string, day: number): string =>
  httpAddress(serverAddress, `/daily/${day}`);

/** The fastest of a day, the first of them first. */
export const fetchDaily = async (
  serverAddress: string,
  day: number,
  signal: AbortSignal,
): Promise<readonly DailyStanding[]> => {
  // The visitor's own time is not in an answer from before
  const answer = await fetch(addressOf(serverAddress, day), {
    signal,
    cache: "no-store",
  });

  if (!answer.ok) throw new Error(`The challenge answers ${answer.status}`);

  return z.parse(z.array(standing), await answer.json());
};

type Sending = {
  day: number;
  caller: Caller;
  attempt: string;
  file: Uint8Array<ArrayBuffer>;
};

/**
 * Sends a flight in, which the server flies again to take its time.
 * @returns Where the pilot's best of the day stands. It throws if it was not taken
 */
export const sendDaily = async (
  serverAddress: string,
  { day, caller, attempt, file }: Sending,
): Promise<DailyStanding> => {
  const { credentials, headers } = callAs(caller);
  const answer = await fetch(
    `${addressOf(serverAddress, day)}?attempt=${attempt}`,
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

  if (!answer.ok) throw new Error(`The challenge answers ${answer.status}`);

  return z.parse(flown, await answer.json()).standing;
};
