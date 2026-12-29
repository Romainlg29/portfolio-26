import * as z from "zod/mini";
import { callAs } from "./caller";
import { httpAddress } from "./httpAddress";

const PATIENCE_MILLISECONDS = 20_000;

/** What of the game an account keeps the settings of, as `settings.rs` has it. */
export const PARTS = [
  "controls",
  "loadout",
  "screens",
  "aids",
  "look",
] as const;

export type Part = (typeof PARTS)[number];

/** Each part as JSON, in the words of the page that wrote it. */
export type Settings = ReadonlyMap<Part, string>;

const kept = z.partialRecord(z.enum(PARTS), z.record(z.string(), z.unknown()));

const ask = async (
  serverAddress: string,
  request: RequestInit,
): Promise<Response> => {
  const { credentials, headers } = callAs({ type: "account" });
  const answer = await fetch(httpAddress(serverAddress, "/account/settings"), {
    ...request,
    credentials,
    headers: { ...headers, "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(PATIENCE_MILLISECONDS),
  });

  if (!answer.ok) throw new Error(`The settings answer ${answer.status}`);

  return answer;
};

/** It throws if nobody is signed in, or the server cannot be asked. */
export const fetchSettings = async (
  serverAddress: string,
): Promise<Settings> => {
  const answer = await ask(serverAddress, {});
  const settings = z.parse(kept, await answer.json());

  return new Map(
    PARTS.flatMap((part) =>
      settings[part] ? [[part, JSON.stringify(settings[part])]] : [],
    ),
  );
};

/** Has the server keep these parts, and leave the others. It throws if it did not. */
export const sendSettings = async (
  serverAddress: string,
  changed: Settings,
): Promise<void> => {
  const parts = [...changed].map(([part, text]) => `"${part}":${text}`);

  await ask(serverAddress, { method: "POST", body: `{${parts.join(",")}}` });
};
