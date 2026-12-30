import * as z from "zod/mini";
import {
  ENGINES,
  FIRES,
  LEAKS,
  NO_DAMAGE,
  SYSTEMS,
  WHOLE,
} from "../combat/parts";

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
    /** Only said once some is gone, and never by an older server */
    oil: z._default(shares(ENGINES.length), () => [...NO_DAMAGE.oil]),
  }),
  () => ({
    systems: [...NO_DAMAGE.systems],
    fires: [...NO_DAMAGE.fires],
    leaks: [...NO_DAMAGE.leaks],
    oil: [...NO_DAMAGE.oil],
  }),
);

/** The nose wheel's, the left one's and the right one's. */
const wheelShares = z._default(
  z.tuple([z.number(), z.number(), z.number()]),
  () => [1, 1, 1] as [number, number, number],
);

const engineShares = z.tuple([z.number(), z.number()]);

/** Only said once a switch was thrown, and never by an older server. */
export const systems = z._default(
  z.object({
    engines: engineShares,
    auxiliary: z.number(),
    gear: z.number(),
    ice: z.number(),
    /** The rest is for an older server, on which nothing goes too fast */
    bay: z._default(z.number(), 0),
    gearWholeness: z._default(z.number(), 1),
    bayWholeness: z._default(z.number(), 1),
    legs: wheelShares,
    tyres: wheelShares,
  }),
  () => ({
    engines: [1, 1] as [number, number],
    auxiliary: 0,
    gear: 0,
    ice: 0,
    bay: 0,
    gearWholeness: 1,
    bayWholeness: 1,
    legs: [1, 1, 1] as [number, number, number],
    tyres: [1, 1, 1] as [number, number, number],
  }),
);

/** What goes too fast for what it bears: `overspeed.rs` of the rules. */
export const overspeeds = z._default(
  z.array(z.enum(["airframe", "bay", "gear"])),
  () => [],
);

/** What of that others see: a jet whose engine stands still, or its gear. */
export const seenSystems = z._default(
  z.object({
    engines: engineShares,
    gear: z.number(),
    /** `airfields/broken.ts` */
    broken: z._default(z.number(), 0),
  }),
  () => ({ engines: [1, 1] as [number, number], gear: 0, broken: 0 }),
);
