import type { Ended } from "../net/messages";

const KILLS: ReadonlySet<Ended["ending"]> = new Set([
  "shotDown",
  "crashed",
  "collided",
]);

/** Who does not come home. */
export type Fallen = { own: boolean; foe: boolean };

/** Whether a jet was lost at the end. */
export const isKill = ({ ending }: Ended): boolean => KILLS.has(ending);

export const fallenOf = (ended: Ended): Fallen => ({
  own: isKill(ended) && ended.score !== "won",
  foe: isKill(ended) && ended.score !== "lost",
});
