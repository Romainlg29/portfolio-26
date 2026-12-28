import * as z from "zod/mini";
import { SIDES } from "../net/messages";

const score = z.enum(["won", "drawn", "lost"]);
const mode = z.enum(["ranked", "friendly", "training", "room"]);
const side = z.enum(SIDES);

/** What this browser knows of a training flight beside its recording. */
const localFlight = z.object({
  id: z.string(),
  opponent: z.string(),
  /** Null for a flight that was cut short, as its ending is */
  score: z.nullable(score),
  ending: z.nullable(z.string()),
  seconds: z.number(),
  /** Milliseconds, as `Date.now` */
  endedAt: z.number(),
  /** Its number at the server, once that has it */
  uploadedAs: z.nullable(z.number()),
  /** Whether the server wants it no more than before if it is asked again */
  isRefused: z.boolean(),
});

const serverFlight = z.object({
  id: z.number(),
  mode,
  side,
  opponent: z.string(),
  /** The callsigns of all, by the number of their side. Only among many */
  players: z._default(z.array(z.string()), () => []),
  score,
  ending: z.nullable(z.string()),
  seconds: z.number(),
  /** Seconds, unlike those of this browser */
  endedAt: z.number(),
});

export type LocalFlight = z.infer<typeof localFlight>;
export type ServerFlight = z.infer<typeof serverFlight>;

/** A training flight as it is handed over once it has been flown. */
export type FlownFlight = Pick<
  LocalFlight,
  "id" | "opponent" | "score" | "ending" | "seconds" | "endedAt"
> & { file: Uint8Array<ArrayBuffer> };

/** A flight in the list, wherever its recording is. */
export type ListedFlight = Omit<ServerFlight, "id" | "score"> & {
  key: string;
  score: ServerFlight["score"] | null;
  localId: string | null;
  serverId: number | null;
};

/** Reads what a browser kept, or null for what is no flight. */
export const readLocalFlight = (kept: unknown): LocalFlight | null =>
  z.safeParse(localFlight, kept).data ?? null;

export const readServerFlights = (answer: unknown): readonly ServerFlight[] =>
  z.parse(z.array(serverFlight), answer);
