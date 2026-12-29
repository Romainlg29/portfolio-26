import type { Wish } from "@/dogfight/combat/useDogfight";
import type { Board, BoardKey } from "./board";
import { type PlainWish, readWish, writeWish } from "./protocol";
import { type Step, stepKeyId } from "./useStep";

const ASK = "ask-";

/** The wish that a key asks for, or null for one that asks for none. */
export const wishOn = (id: string): Wish | null =>
  id.startsWith(ASK) ? readWish(id.slice(ASK.length)) : null;

/** A key that asks for a fight. */
export const askKey = (
  wish: PlainWish,
  key: Omit<BoardKey, "id">,
): BoardKey => ({ id: `${ASK}${writeWish(wish)}`, ...key });

export type StepPage = Pick<Board, "title" | "back" | "progress"> &
  Partial<Pick<Board, "lines" | "hero">> & {
    keys: readonly BoardKey[];
  };

export const stepKey = (step: Step, key: Omit<BoardKey, "id">): BoardKey => ({
  id: stepKeyId(step),
  ...key,
});

export const backTo = (step: Step): BoardKey => stepKey(step, { name: "Back" });
