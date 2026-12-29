import { Button } from "glisse";
import { type FC, useCallback, useEffect, useState } from "react";
import { AccessKeys } from "@/access/AccessKeys";
import "@/access/access.css";
import { Beacons } from "@/access/Beacons";
import { Outlines } from "@/access/Outlines";
import { useFirstCue } from "@/access/useFirstCue";
import { useJetTurns } from "@/access/useJetTurns";
import { type JetSide, useJetSide } from "@/camera";
import { profile } from "@/content";
import { DogfightKey } from "@/deck/DogfightKey";
import { EnterVrKey } from "@/headset/EnterVrKey";
import { onProgress } from "@/loading";
import { navigate, parentPath, type Route, useRoute } from "@/router";
import { SoundKey } from "@/sound/SoundKey";
import { StageNote } from "@/stage/StageNote";
import { FullscreenIconKey, HomeScreenHint } from "./FullscreenKey";
import { Icon } from "./Icon";
import { MirrorStrips } from "./mirror/MirrorStrips";
import { showView } from "./view";

/** Says what is still coming once the hangar is up: the finer jet. */
const Streaming: FC = () => {
  const [percent, setPercent] = useState(100);

  useEffect(
    () => onProgress(({ share }) => setPercent(Math.floor(share * 100))),
    [],
  );

  return percent < 100 ? (
    <p className="streaming" role="status">
      Loading the detailed jet, {percent} %
    </p>
  ) : null;
};

const useTitle = ({ title, path }: Route): void => {
  useEffect(() => {
    document.title = path === "/" ? profile.name : `${title} · ${profile.name}`;
  }, [title, path]);
};

/** Goes up a level from a view with no console of its own to answer Escape. */
const useWayBack = (route: Route): void => {
  useEffect(() => {
    if (route.path === "/" || route.station === "console") return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") navigate(parentPath(route));
    };

    addEventListener("keydown", onKeyDown);

    return () => removeEventListener("keydown", onKeyDown);
  }, [route]);
};

const SIDES: Readonly<Record<JetSide, string>> = {
  front: "from the front",
  bay: "at its weapon bay",
  rear: "from the rear",
  flames: "abeam of its exhausts",
  nozzles: "at its nozzles",
};

/** Says where the visitor is, each time they come somewhere. */
const Place: FC<{ route: Route }> = ({ route: { station, title } }) => {
  const side = useJetSide((state) => state.side);

  return (
    <p className="spoken" role="status">
      {station === "jet" ? `${title}, ${SIDES[side]}` : title}
    </p>
  );
};

const TEXT_ICON = <Icon name="text" />;

/** What can always be reached by hand: the text from the desk, the sound and the screen. */
const Corner: FC<{ isAtDesk: boolean; onReadText: () => void }> = ({
  isAtDesk,
  onReadText,
}) => (
  <div className="corner">
    {isAtDesk && (
      <Button
        icon={TEXT_ICON}
        title="Text version"
        aria-label="Text version"
        onClick={onReadText}
      />
    )}
    <EnterVrKey />
    <DogfightKey />
    <SoundKey />
    <FullscreenIconKey />
  </div>
);

/**
 * What is laid over the hangar: the outlines of what is pointed at, the
 * buttons for who has no pointer, the way back, and what is loading.
 */
export const Overlay: FC = () => {
  const route = useRoute();
  const readText = useCallback(() => void showView("text"), []);

  useTitle(route);
  useWayBack(route);
  useJetTurns(route.station === "jet");
  useFirstCue();

  return (
    <div className="overlay">
      <MirrorStrips />
      <Outlines />
      <Beacons />
      <AccessKeys onReadText={readText} />
      <Place route={route} />
      <StageNote />
      <Streaming />
      <HomeScreenHint className="screen-hint" />
      <Corner isAtDesk={route.station === "desk"} onReadText={readText} />
    </div>
  );
};
