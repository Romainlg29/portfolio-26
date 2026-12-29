import { Canvas, type RootState } from "@react-three/fiber";
import {
  type FC,
  Suspense,
  use,
  useCallback,
  useEffect,
  useState,
} from "react";
import { AgXToneMapping } from "three";
import { useQuality } from "@/quality";
import { liftLoading } from "@/shell/loadingScreen";
import { useInstance } from "@aeronautic/core/react";
import type { Dogfight } from "./combat/Dogfight";
import { loadDogfight } from "./combat/loadDogfight";
import { useDogfight } from "./combat/useDogfight";
import { useFlightReplay } from "./replay/useFlightReplay";
import { Rests } from "./embed/Rests";
import { useEmbed } from "./embed/useEmbed";
import { useHangarLink } from "./embed/useHangarLink";
import { PictureBoundary } from "./PictureBoundary";
import { useVisor } from "./hud/useVisor";
import { HeadUpDisplay } from "./hud/HeadUpDisplay";
import { Menu } from "./menu/Menu";
import { MouseHint } from "./menu/MouseHint";
import { TouchControls } from "./menu/TouchControls";
import { useArrangeHands } from "./menu/useArrangeHands";
import { useHeadLook } from "./menu/useHeadLook";
import { amountsOf } from "./scene/amounts";
import { createDogfightRenderer } from "./scene/createDogfightRenderer";
import { Theatre } from "./replay/Theatre";
import { ClipCapture } from "./scene/ClipCapture";
import { FarJets } from "./scene/FarJets";
import { FlightPaths } from "./scene/FlightPaths";
import { GhostJet } from "./scene/GhostJet";
import { HeatGlints } from "./scene/HeatGlints";
import { KeepsUp } from "./scene/KeepsUp";
import { LooseParts } from "./scene/LooseParts";
import { NearVolumesScope } from "./scene/NearVolumesScope";
import { OutsideJet } from "./scene/OutsideJet";
import { PilotJet } from "./scene/PilotJet";
import { SeatCursor } from "./seat/SeatCursor";
import { SeatMinder } from "./seat/SeatMinder";
import { FightStats } from "./stats/FightStats";
import { useCockpitSound } from "./sound/useCockpitSound";
import { World } from "./scene/World";
import { Headset } from "./vr/Headset";

const CAMERA = { near: 0.05, far: 400_000, fov: 58 };

const prepare = ({ renderer, camera }: RootState): void => {
  renderer.toneMapping = AgXToneMapping;
  // The theatre places it, and passes of their own draw from it at once
  camera.removeFromParent();
};

/** What minds the picture, once there is one. */
const Minders: FC<{
  dogfight: Dogfight;
  theatre: Theatre;
  display: HeadUpDisplay;
  finest: number;
}> = ({ dogfight, theatre, display, finest }) => (
  <>
    <SeatMinder dogfight={dogfight} />
    <ClipCapture dogfight={dogfight} theatre={theatre} />
    <KeepsUp finest={finest} />
    <FightStats dogfight={dogfight} />
    <Headset dogfight={dogfight} display={display} />
  </>
);

/** Says on the page how far the fight is, for the styles. */
const useStageMark = (): void => {
  const stage = useDogfight((state) => state.stage);

  useEffect(() => {
    document.documentElement.dataset.stage = stage;
  }, [stage]);
};

/** Whose pieces are as fine as the jets that are drawn in full. */
const FINE = ["own", "foe"] as const;

/** All jets, and what breaks off them. */
const Jets: FC<{
  dogfight: Dogfight;
  theatre: Theatre;
  display: HeadUpDisplay;
}> = ({ dogfight, theatre, display }) => {
  useVisor();

  const { finestJetLevel } = useQuality();
  const isFightOfMany = useDogfight(({ players }) => players.length > 2);
  const isFilmOfMany = useFlightReplay(
    ({ flight }) => flight !== null && flight.jets.length > 2,
  );

  return (
    <>
      <PilotJet dogfight={dogfight} theatre={theatre} display={display} />
      <OutsideJet theatre={theatre} who="nearest" />
      <OutsideJet theatre={theatre} who="own" />
      <HeatGlints theatre={theatre} />
      <FlightPaths film={dogfight.film} />
      <LooseParts theatre={theatre} whose={FINE} level={finestJetLevel} />
      {(isFightOfMany || isFilmOfMany) && (
        <Suspense fallback={null}>
          <FarJets theatre={theatre} />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <GhostJet dogfight={dogfight} theatre={theatre} />
      </Suspense>
    </>
  );
};

/** What is laid over the picture: the menu itself is on a screen in it. */
const Laid: FC<{
  dogfight: Dogfight;
  display: HeadUpDisplay;
  isReady: boolean;
}> = ({ dogfight, display, isReady }) => {
  const isFlight = useEmbed((state) => state.view === "flight");

  return (
    <>
      {isReady && isFlight && (
        <>
          <TouchControls dogfight={dogfight} />
          <SeatCursor />
          <MouseHint />
        </>
      )}
      <Menu dogfight={dogfight} arranger={display.arranger} />
    </>
  );
};

/** Whether there is a picture yet, and how to say so: the loading screen then goes. */
const useFirstPicture = (): [isReady: boolean, showPicture: () => void] => {
  const [isReady, setIsReady] = useState(false);
  const showPicture = useCallback(() => {
    setIsReady(true);
    liftLoading();
  }, []);

  return [isReady, showPicture];
};

const Pilot: FC = () => {
  const dogfight = use(loadDogfight());
  const { antialias, tier } = useQuality();

  const display = useInstance(
    () => new HeadUpDisplay(dogfight.combat, dogfight.boot, dogfight.school),
    [dogfight],
  );
  const theatre = useInstance(() => new Theatre(dogfight), [dogfight]);

  useCockpitSound(dogfight, theatre);

  const renderer = useInstance(
    () => createDogfightRenderer(antialias),
    [antialias],
  );
  const showDisplay = useCallback(
    (canvas: HTMLCanvasElement | null) => display.show(canvas),
    [display],
  );
  const [isReady, showPicture] = useFirstPicture();
  const finest = Math.min(devicePixelRatio, amountsOf(tier).maximumPixelRatio);
  const look = useArrangeHands(display.arranger, useHeadLook(dogfight));

  useStageMark();
  useHangarLink(dogfight, isReady);

  return (
    <>
      <div className="picture" {...look}>
        <Canvas
          aria-hidden
          renderer={renderer}
          dpr={finest}
          camera={CAMERA}
          onCreated={prepare}
        >
          <Rests />
          <Suspense fallback={null}>
            <NearVolumesScope>
              <World
                dogfight={dogfight}
                theatre={theatre}
                display={display}
                onReady={showPicture}
              />
              <Jets dogfight={dogfight} theatre={theatre} display={display} />
            </NearVolumesScope>
            {isReady && (
              <Minders
                dogfight={dogfight}
                theatre={theatre}
                display={display}
                finest={finest}
              />
            )}
          </Suspense>
        </Canvas>
        <canvas ref={showDisplay} className="visor" aria-hidden />
      </div>
      <Laid dogfight={dogfight} display={display} isReady={isReady} />
    </>
  );
};

/** The dogfight: a page of its own, so the hangar's memory is free for it. */
export const DogfightView: FC = () => (
  <PictureBoundary>
    <Suspense fallback={null}>
      <Pilot />
    </Suspense>
  </PictureBoundary>
);
