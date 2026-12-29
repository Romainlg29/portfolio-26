import { Button } from "glisse";
import type { FC } from "react";
import { type StationName, useRoute } from "@/router";
import { Icon } from "@/shell/Icon";
import { openDogfight, useDeck, waitsForServer } from "./useDeck";

const DOGFIGHT_ICON = <Icon name="dogfight" />;

/** Where the jet is set up, and where it leaves from. */
const STATIONS: ReadonlySet<StationName> = new Set(["jet", "doors", "cockpit"]);

/**
 * The way to the dogfight: beside the jet, at the doors, in its seat, and from anywhere
 * while somebody is looked for. It has words only then: what is waited for, and the code
 * to give a friend.
 */
export const DogfightKey: FC = () => {
  const { station } = useRoute();
  const seconds = useDeck((state) => state.status?.queueSeconds ?? null);
  const code = useDeck((state) => state.status?.inviteCode ?? null);
  const isHeld = useDeck(waitsForServer);
  const waitsFor = [
    seconds !== null && `Searching ${seconds} s`,
    isHeld && "Waiting for the server",
    code !== null && `Code ${code}`,
  ]
    .filter(Boolean)
    .join(" · ");

  if (!STATIONS.has(station) && !waitsFor) return null;

  return (
    <Button
      icon={DOGFIGHT_ICON}
      title="Dogfight"
      aria-label={waitsFor ? `Dogfight, ${waitsFor}` : "Dogfight"}
      onClick={openDogfight}
    >
      {waitsFor || null}
    </Button>
  );
};
