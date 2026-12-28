import * as z from "zod/mini";
import { httpAddress } from "./httpAddress";

const standing = z.object({
  callsign: z.string(),
  rating: z.number(),
  wins: z.number(),
  draws: z.number(),
  losses: z.number(),
});

export type Standing = z.infer<typeof standing>;

const MOST = 10;

/** Where the server that is played on at an address tells who flies best. */
export const leaderboardAddress = (serverAddress: string): string =>
  httpAddress(serverAddress, `/leaderboard?limit=${MOST}`);

/** The best pilots, the first of them first. */
export const fetchLeaderboard = async (
  serverAddress: string,
  signal: AbortSignal,
): Promise<readonly Standing[]> => {
  const answer = await fetch(leaderboardAddress(serverAddress), { signal });

  if (!answer.ok) throw new Error(`The leaderboard answers ${answer.status}`);

  return z.parse(z.array(standing), await answer.json());
};
