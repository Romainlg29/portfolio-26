import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { useDeck } from "./useDeck";

/** Draws no hangar while the fight covers all of it. */
export const DeckRests: FC = () => {
  const isCovered = useDeck((state) => state.view === "flight");
  const setFrameloop = useThree((state) => state.setFrameloop);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    if (!isCovered) return;

    setFrameloop("never");

    return () => {
      setFrameloop("demand");
      invalidate();
    };
  }, [isCovered, setFrameloop, invalidate]);

  return null;
};
