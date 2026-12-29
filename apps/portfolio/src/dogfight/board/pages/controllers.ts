import type { BoardKey } from "@/deck/board";
import { fightControllers, gripLines } from "@/deck/controllers";
import { pressWornKeys, readWornKeys, WORN_KEYS } from "@/deck/wornKeys";
import type { LiveKey, LivePage, ReadPage } from "../liveBoard";
import { sectionKeys } from "../sectionKeys";
import { useBoard } from "../useBoard";

const live = (key: BoardKey): LiveKey => ({
  ...key,
  press: () => void pressWornKeys(key.id),
});

/** The buttons, each to be given something else to do. */
const readChange = (): LivePage | null => {
  const page = readWornKeys();

  return (
    page && {
      ...page,
      back: page.back && live(page.back),
      tabs: page.tabs.map((key) => live(key)),
      groups: page.groups.map((group) => ({
        ...group,
        keys: group.keys.map((key) => live(key)),
      })),
    }
  );
};

/** What does what, for who wears a headset. */
export const readControllers: ReadPage = () => {
  const { section } = useBoard.getState();

  return (
    readChange() ?? {
      title: "Controls",
      lines: gripLines(section),
      entries: fightControllers(section),
      tabs: [...sectionKeys(), live(WORN_KEYS)],
      groups: [],
    }
  );
};
