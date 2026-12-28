import * as z from "zod/mini";
import { SIDES } from "../net/messages";

/** `FLIGHT` and a version, then the header after its length. */
const LENGTH_AT = 7;
const HEADER_AT = LENGTH_AT + 4;

const side = z.enum(SIDES);

const header = z.object({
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
        /** Whose doing it was, to whom, and who was lost */
        by: z.optional(z.nullable(side)),
        on: z.optional(side),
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
