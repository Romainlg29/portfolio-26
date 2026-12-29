import * as z from "zod/mini";
import { PAINTS } from "@/deck/useLook";
import { RANK_IDS } from "@/deck/useRecords";

// Named so, as it is no promise's
const { catch: orElse } = z;

const plain = { paint: "grey", rank: "cadet" } as const;

/** How a pilot is dressed. One that this page has never heard of is a plain one. */
export const look = orElse(
  z.object({ paint: z.enum(PAINTS), rank: z.enum(RANK_IDS) }),
  plain,
);
