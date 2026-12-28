import * as z from "zod/mini";
import { SIDES } from "../net/messages";

/** `FLIGHT` and a version, then the header after its length. */
const LENGTH_AT = 7;
const HEADER_AT = LENGTH_AT + 4;

const side = z.enum(SIDES);

const header = z.object({
  /** Among many, the first jet of each one's team. Between two there are none */
  teams: z._default(z.array(side), () => []),
  /** False where one flies alone, null for a fight between two */
  rangeHasTargets: z.nullable(z.boolean()),
  /** By the step that each happened at */
  events: z.array(
    z.tuple([
      z.number(),
      z.object({
        type: z.string(),
        missile: z.optional(z.number()),
        weapon: z.optional(z.string()),
        hasHit: z.optional(z.boolean()),
        /** Who did it, or who hit the one last that is lost */
        by: z.optional(z.nullable(side)),
        /** Whom it was done to */
        on: z.optional(side),
        /** Who is lost, among many */
        side: z.optional(side),
      }),
    ]),
  ),
});

export type FlightHeader = z.infer<typeof header>;

/**
 * Reads what a recording says of itself, as `crates/combat/src/recording.rs`
 * writes it, or null if it is none.
 */
export const readHeader = (file: Uint8Array): FlightHeader | null => {
  if (file.length < HEADER_AT) return null;

  const view = new DataView(file.buffer, file.byteOffset, file.length);
  const end = HEADER_AT + view.getUint32(LENGTH_AT, true);

  try {
    const text = new TextDecoder().decode(file.subarray(HEADER_AT, end));

    return z.safeParse(header, JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
};
