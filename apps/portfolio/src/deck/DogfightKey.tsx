import type { FC } from "react";
import { type StationName, useRoute } from "@/router";
import { Icon } from "@/shell/Icon";
import { openDogfight, useDeck, waitsForServer } from "./useDeck";

/** Where the jet is set up, and where it leaves from. */
const STATIONS: ReadonlySet<StationName> = new Set(["jet", "doors", "cockpit"]);

/**
 * The way to the dogfight: beside the jet, at the doors, in its seat, and from anywhere
 * while somebody is looked for.
 */
export const DogfightKey: FC = () => {
  const { station } = useRoute();
  const seconds = useDeck((state) => state.status?.queueSeconds ?? null);
  const code = useDeck((state) => state.status?.inviteCode ?? null);
  const isHeld = useDeck(waitsForServer);
  const isWaiting = isHeld || seconds !== null || code !== null;

  if (!STATIONS.has(station) && !isWaiting) return null;

  return (
    <button type="button" className="corner-key" onClick={openDogfight}>
      <Icon name="dogfight" />
      <span>
        Dogfight
        {seconds !== null && ` · searching ${seconds} s`}
        {isHeld && " · waiting for the server"}
        {code !== null && ` · code ${code}`}
      </span>
    </button>
  );
};
