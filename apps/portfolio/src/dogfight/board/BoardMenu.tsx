import { type FC, useCallback, useEffect } from "react";
import type { Board, Heard } from "@/deck/board";
import { listenToKeys } from "@/deck/listenToKeys";
import { useBoardOnScreen } from "@/jet/cockpit/boardOnScreen";
import type { Dogfight } from "../combat/Dogfight";
import { useEmbed } from "../embed/useEmbed";
import { BoardKeys } from "./BoardKeys";
import { hearOnBoard } from "./hearOnBoard";
import { pressKey } from "./pressKey";
import { useBoardData } from "./useBoardData";
import { useShownBoard } from "./useShownBoard";

type BoardMenuProps = { dogfight: Dogfight };

/** Puts the menu on the wide screen of the jet that flies. */
const FlyingBoard: FC<BoardMenuProps & { board: Board }> = ({
  dogfight,
  board,
}) => {
  const { listens } = board;
  const press = useCallback((id: string) => pressKey(dogfight, id), [dogfight]);

  useEffect(() => useBoardOnScreen.setState({ board, press }), [board, press]);
  // The screen is only seen from the seat, not from behind a missile
  useEffect(() => dogfight.combat.missileWatch.stop(), [dogfight]);
  useEffect(
    () => () => {
      useBoardOnScreen.setState({ board: null });
    },
    [],
  );
  useEffect(() => {
    if (!listens) return;

    return listenToKeys(listens, (heard: Heard) =>
      hearOnBoard(dogfight, heard),
    );
  }, [dogfight, listens]);

  return <BoardKeys board={board} onPress={press} />;
};

/**
 * The menu of the dogfight. It is on a screen of the cockpit: of this page's
 * jet, or out of sight in the hangar's frame, of the jet in the hangar.
 */
export const BoardMenu: FC<BoardMenuProps> = ({ dogfight }) => {
  const isFlight = useEmbed((state) => state.view === "flight");
  const isReady = useEmbed((state) => state.isReady);
  const board = useShownBoard(dogfight);

  useBoardData(dogfight);
  useEffect(() => useEmbed.setState({ board }), [board]);

  return isFlight && isReady && board ? (
    <FlyingBoard dogfight={dogfight} board={board} />
  ) : null;
};
