import type { FC } from "react";
import { useRoute } from "@/router";
import { openDogfight, useDeck } from "./useDeck";

/**
 * The way to the dogfight: at the doors, in the jet's seat, and from anywhere
 * while somebody is looked for.
 */
export const DogfightKey: FC = () => {
  const { station } = useRoute();
  const seconds = useDeck((state) => state.status?.queueSeconds ?? null);
  const code = useDeck((state) => state.status?.inviteCode ?? null);
  const isWaiting = seconds !== null || code !== null;

  if (station !== "doors" && station !== "cockpit" && !isWaiting) return null;

  return (
    <button type="button" className="corner-key" onClick={openDogfight}>
      Dogfight
      {seconds !== null && ` · searching ${seconds} s`}
      {code !== null && ` · code ${code}`}
    </button>
  );
};
