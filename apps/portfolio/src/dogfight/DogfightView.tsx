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
import { useInstance } from "@aeronautic/core/react";
import type { Dogfight } from "./combat/Dogfight";
import { loadDogfight } from "./combat/loadDogfight";
import { useDogfight } from "./combat/useDogfight";
import { Rests } from "./embed/Rests";
import { useEmbed } from "./embed/useEmbed";
import { useHangarLink } from "./embed/useHangarLink";
import { PictureBoundary } from "./PictureBoundary";
import { HeadUpDisplay } from "./hud/HeadUpDisplay";
import { Menu } from "./menu/Menu";
import { MouseHint } from "./menu/MouseHint";
import { TouchControls } from "./menu/TouchControls";
import { useHeadLook } from "./menu/useHeadLook";
import { amounts } from "./scene/amounts";
import { createDogfightRenderer } from "./scene/createDogfightRenderer";
import { Theatre } from "./replay/Theatre";
import { KeepsUp } from "./scene/KeepsUp";
import { LooseWings } from "./scene/LooseWings";
import { OutsideJet } from "./scene/OutsideJet";
import { PilotJet } from "./scene/PilotJet";
import { SeatCursor } from "./seat/SeatCursor";
import { SeatMinder } from "./seat/SeatMinder";
import { FightStats } from "./stats/FightStats";
import { useCockpitSound } from "./sound/useCockpitSound";
import { World } from "./scene/World";
import { Headset } from "./vr/Headset";

const CAMERA = { near: 0.05, far: 400_000, fov: 58 };
const EXPOSURE = 0.9;

const prepare = ({ renderer, camera }: RootState): void => {
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  // The theatre places it, and passes of their own draw from it at once
  camera.removeFromParent();
};

const Loading: FC = () => (
  <p className="loading" role="status">
    Fuelling the jet
  </p>
);

const fuelling = <Loading />;

/** Whoever has come through the hangar's doors is no longer blinded. */
const arrive = (): void => {
  const { dataset } = document.documentElement;

  if (dataset.arriving !== undefined) dataset.arriving = "seen";
};

/** What minds the picture, once there is one. */
const Minders: FC<{
  dogfight: Dogfight;
  display: HeadUpDisplay;
  finest: number;
}> = ({ dogfight, display, finest }) => {
  useEffect(arrive, []);

  return (
    <>
      <SeatMinder dogfight={dogfight} />
      <KeepsUp finest={finest} />
      <FightStats dogfight={dogfight} />
      <Headset dogfight={dogfight} display={display} />
    </>
  );
};

/** Says on the page how far the fight is, for the styles. */
const useStageMark = (): void => {
  const stage = useDogfight((state) => state.stage);

  useEffect(() => {
    document.documentElement.dataset.stage = stage;
  }, [stage]);
};

/** The two jets, and what breaks off them. */
const Jets: FC<{ dogfight: Dogfight; theatre: Theatre }> = ({
  dogfight,
  theatre,
}) => (
  <>
    <PilotJet dogfight={dogfight} theatre={theatre} />
    <OutsideJet combat={dogfight.combat} theatre={theatre} who="foe" />
    <OutsideJet combat={dogfight.combat} theatre={theatre} who="own" />
    <LooseWings theatre={theatre} />
  </>
);

/** What is laid over the picture: in the hangar's frame, the menu comes first. */
const Laid: FC<{ dogfight: Dogfight; isReady: boolean }> = ({
  dogfight,
  isReady,
}) => {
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
      {(isReady || !isFlight) && <Menu dogfight={dogfight} />}
      {!isReady && <Loading />}
    </>
  );
};

const Pilot: FC = () => {
  const dogfight = use(loadDogfight());
  const { antialias, tier } = useQuality();

  useCockpitSound(dogfight.combat);

  const display = useInstance(
    () => new HeadUpDisplay(dogfight.combat),
    [dogfight],
  );
  const theatre = useInstance(() => new Theatre(dogfight), [dogfight]);
  const renderer = useInstance(
    () => createDogfightRenderer(antialias),
    [antialias],
  );
  const showDisplay = useCallback(
    (canvas: HTMLCanvasElement | null) => display.show(canvas),
    [display],
  );
  const [isReady, setIsReady] = useState(false);
  const showPicture = useCallback(() => setIsReady(true), []);
  const finest = Math.min(devicePixelRatio, amounts[tier].maximumPixelRatio);
  const look = useHeadLook(dogfight);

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
            <World
              dogfight={dogfight}
              theatre={theatre}
              display={display}
              onReady={showPicture}
            />
            <Jets dogfight={dogfight} theatre={theatre} />
            {isReady && (
              <Minders dogfight={dogfight} display={display} finest={finest} />
            )}
          </Suspense>
        </Canvas>
        <canvas ref={showDisplay} className="visor" aria-hidden />
      </div>
      <Laid dogfight={dogfight} isReady={isReady} />
    </>
  );
};

/** The dogfight: a page of its own, so the hangar's memory is free for it. */
export const DogfightView: FC = () => (
  <PictureBoundary>
    <Suspense fallback={fuelling}>
      <Pilot />
    </Suspense>
  </PictureBoundary>
);
