import * as z from "zod/mini";
import { callAs, type Caller } from "./caller";
import { httpAddress } from "./httpAddress";

const PATIENCE_MILLISECONDS = 10_000;

const attempt = z.object({ id: z.string(), seed: z.number() });

/**
 * What the server gives to begin a lesson or a challenge with. It is good for one flight of
 * one pilot, and nothing counts without it.
 */
export type Attempt = z.infer<typeof attempt>;

/** It throws where the server cannot be asked, or is from before there were any. */
export const fetchAttempt = async (
  serverAddress: string,
  caller: Caller,
): Promise<Attempt> => {
  const answer = await fetch(httpAddress(serverAddress, "/attempts"), {
    ...callAs(caller),
    method: "POST",
    signal: AbortSignal.timeout(PATIENCE_MILLISECONDS),
  });

  if (!answer.ok) throw new Error(`The attempts answer ${answer.status}`);

  return z.parse(attempt, await answer.json());
};
