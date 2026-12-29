import * as z from "zod/mini";
import { httpAddress } from "@/dogfight/net/httpAddress";
import { serverAddress } from "@/dogfight/serverAddress";

const PATIENCE_MILLISECONDS = 20_000;

const refusal = z.object({ reason: z.string() });

/** The server, or the visitor, would not. `reason` is a word of `api.rs`, or one of our own. */
export class Refused extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(`Refused: ${reason}`);
    this.name = "Refused";
    this.reason = reason;
  }
}

const read = async (answer: Response): Promise<unknown> => {
  const text = await answer.text();

  try {
    return text === "" ? null : JSON.parse(text);
  } catch {
    throw new Refused("unavailable");
  }
};

const send = async (path: string, request: RequestInit): Promise<unknown> => {
  const address = serverAddress();

  if (address === null) throw new Refused("noAccounts");

  let answer: Response;

  try {
    answer = await fetch(httpAddress(address, `/account${path}`), {
      ...request,
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.timeout(PATIENCE_MILLISECONDS),
    });
  } catch {
    throw new Refused("unreachable");
  }

  const body = await read(answer);

  if (answer.ok) return body;

  throw new Refused(z.safeParse(refusal, body).data?.reason ?? "unavailable");
};

/** Throws `Refused` with the reason for whatever is not done. */
export const askAccount = (
  path: string,
  body: object = {},
  token: string | null = null,
): Promise<unknown> =>
  send(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });

const overview = z.object({
  username: z.string(),
  createdAt: z.number(),
  passkeys: z.array(
    z.object({
      id: z.number(),
      name: z.string(),
      addedAt: z.number(),
      usedAt: z.number(),
    }),
  ),
  recoveryCodes: z.number(),
  sessions: z.number(),
});

/** What the owner of an account sees of it. */
export type Overview = z.infer<typeof overview>;
export type KnownPasskey = Overview["passkeys"][number];

export const fetchOverview = async (): Promise<Overview> =>
  z.parse(overview, await send("", {}));
