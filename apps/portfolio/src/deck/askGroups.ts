import type { Wish } from "@/dogfight/combat/useDogfight";
import { BATTLES, DRILLS, SKILLS } from "@/dogfight/menu/lobbyWords";
import type { Battle } from "@/dogfight/net/messages";
import type { BoardGroup, BoardKey } from "./board";
import { readWish, writeWish } from "./protocol";

const ASK = "ask-";
const BATTLE = "battle-";
/** Takes back what is waited for. */
export const CANCEL = "cancel";

/** The wish that a key asks for, or null for one that asks for none. */
export const wishOn = (id: string): Wish | null =>
  id.startsWith(ASK) ? readWish(id.slice(ASK.length)) : null;

/** The battle that a key chooses, or null for one that chooses none. */
export const battleOn = (id: string): Battle | null =>
  BATTLES.find(({ battle }) => id === `${BATTLE}${battle}`)?.battle ?? null;

type Asking = {
  battle: Battle;
  /** The keys against people, or what there is in their place */
  people: readonly BoardKey[];
};

/** A key that asks for a fight. */
export const askKey = (
  wish: Exclude<Wish, { type: "join" }>,
  key: Omit<BoardKey, "id">,
): BoardKey => ({ id: `${ASK}${writeWish(wish)}`, ...key });

export const peopleKeys = (battle: Battle): readonly BoardKey[] => [
  askKey({ type: "queue", battle }, { name: "Ranked fight", isMain: true }),
  askKey({ type: "host", battle }, { name: "Invite a friend" }),
];

/** Every fight there is to ask for. */
export const askGroups = ({
  battle: chosen,
  people,
}: Asking): readonly BoardGroup[] => [
  {
    label: "Battle",
    columns: 2,
    keys: BATTLES.map(({ battle, name }) => ({
      id: `${BATTLE}${battle}`,
      name,
      spoken: `Battle: ${name}${battle === chosen ? ", chosen" : ""}`,
      isOn: battle === chosen,
    })),
  },
  { label: "Against people", columns: 3, keys: people, isBeside: true },
  {
    label: "Training",
    columns: 3,
    keys: SKILLS.map(({ skill, name }) =>
      askKey(
        { type: "train", skill, battle: chosen },
        { name, spoken: `Training against a ${name.toLowerCase()} bot` },
      ),
    ),
  },
  {
    label: "Playground",
    columns: 3,
    isBeside: true,
    keys: DRILLS.map(({ drill, name }) =>
      askKey(
        { type: "playground", drill },
        { name, spoken: `Playground: ${name.toLowerCase()}` },
      ),
    ),
  },
];
