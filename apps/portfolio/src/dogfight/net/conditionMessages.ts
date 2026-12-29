import * as z from "zod/mini";
import { FIRES, LEAKS, NO_DAMAGE, SYSTEMS, WHOLE } from "../combat/parts";

/** How a jet is, as the server says it: what is hit, and what its switches do. */

/** A server from before there was damage to parts says nothing of them. */
export const airframe = z._default(
  z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]),
  [...WHOLE],
);

const shares = (count: number) => z.array(z.number()).check(z.length(count));

/** Only said of a jet that has some, and never by an older server. */
export const damage = z._default(
  z.object({
    systems: shares(SYSTEMS.length),
    fires: shares(FIRES.length),
    leaks: shares(LEAKS.length),
  }),
  () => ({
    systems: [...NO_DAMAGE.systems],
    fires: [...NO_DAMAGE.fires],
    leaks: [...NO_DAMAGE.leaks],
  }),
);

const engineShares = z.tuple([z.number(), z.number()]);

/** Only said once a switch was thrown, and never by an older server. */
export const systems = z._default(
  z.object({
    engines: engineShares,
    auxiliary: z.number(),
    gear: z.number(),
    ice: z.number(),
  }),
  () => ({
    engines: [1, 1] as [number, number],
    auxiliary: 0,
    gear: 0,
    ice: 0,
  }),
);

/** What of that others see: a jet whose engine stands still, or its gear. */
export const seenSystems = z._default(
  z.object({ engines: engineShares, gear: z.number() }),
  () => ({ engines: [1, 1] as [number, number], gear: 0 }),
);
