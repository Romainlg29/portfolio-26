import * as z from "zod/mini";
import { PAINTS } from "@/deck/useLook";
import { SIDES } from "../net/messages";

// Named so, as it is no promise's
const { catch: orElse } = z;

const score = z.enum(["won", "drawn", "lost"]);
const mode = z.enum(["ranked", "friendly", "training", "room"]);
const side = z.enum(SIDES);
/**
 * How each jet was painted, by the number of its side. Empty for a flight from
 * before that was kept, and grey where this page has never heard of the paint.
 */
const paints = z._default(
  z.readonly(z.array(orElse(z.enum(PAINTS), "grey"))),
  () => [],
);

/** What this browser knows of a training flight beside its recording. */
const localFlight = z.object({
  id: z.string(),
  opponent: z.string(),
  paints,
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
  /** What the server gave a lesson or a challenge to begin with, so that it counts */
  attempt: z._default(z.nullable(z.string()), null),
});

const serverFlight = z.object({
  id: z.number(),
  mode,
  side,
  opponent: z.string(),
  /** The callsigns of all, by the number of their side. Only among many */
  players: z._default(z.array(z.string()), () => []),
  paints,
  score,
  ending: z.nullable(z.string()),
  seconds: z.number(),
  /** Seconds, unlike those of this browser */
  endedAt: z.number(),
  /** Whether everybody can see it */
  isShared: z._default(z.boolean(), false),
});

/** One in the gallery, as whoever shows it has it. */
const shownFlight = z.extend(serverFlight, { pilot: z.string() });

export type LocalFlight = z.infer<typeof localFlight>;
export type ServerFlight = z.infer<typeof serverFlight>;
export type ShownFlight = z.infer<typeof shownFlight>;

/** A training flight as it is handed over once it has been flown. */
export type FlownFlight = Pick<
  LocalFlight,
  "id" | "opponent" | "paints" | "score" | "ending" | "seconds" | "endedAt"
> &
  Partial<Pick<LocalFlight, "attempt">> & { file: Uint8Array<ArrayBuffer> };

/** A flight in the list, wherever its recording is. */
export type ListedFlight = Omit<ServerFlight, "id" | "score"> & {
  key: string;
  score: ServerFlight["score"] | null;
  localId: string | null;
  serverId: number | null;
  /** Whose flight it is, or nobody for the visitor's own */
  pilot?: string;
};

/** Reads what a browser kept, or null for what is no flight. */
export const readLocalFlight = (kept: unknown): LocalFlight | null =>
  z.safeParse(localFlight, kept).data ?? null;

export const readServerFlights = (answer: unknown): readonly ServerFlight[] =>
  z.parse(z.array(serverFlight), answer);

export const readShownFlights = (answer: unknown): readonly ShownFlight[] =>
  z.parse(z.array(shownFlight), answer);
