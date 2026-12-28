import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { Vector3 } from "three";
import { useBoardOnScreen } from "@/jet/cockpit/boardOnScreen";
import { roomOf } from "@/jet/cockpit/pages/board";
import type { HeadLook } from "../combat/HeadLook";
import { readingOf } from "./readingOf";

type BoardReadingProps = {
  head: HeadLook;
  /** Of the wide screen, in the frame of the jet */
  corners: readonly Vector3[] | undefined;
};

/** Has the pilot look at the wide screen while the menu is on it. */
export const BoardReading: FC<BoardReadingProps> = ({ head, corners }) => {
  const isShown = useBoardOnScreen((state) => state.board !== null);
  const part = useBoardOnScreen(({ board }) =>
    board?.isCompact === true ? roomOf(board) : null,
  );
  const aspect = useThree(({ size }) => size.width / size.height);

  useEffect(() => {
    if (!isShown || !corners) return;

    head.reading = readingOf(corners, aspect, part);

    return () => {
      head.reading = null;
    };
  }, [head, corners, isShown, part, aspect]);

  return null;
};
