import { Canvas, type RootState } from "@react-three/fiber";
import {
  Component,
  type FC,
  type ReactNode,
  Suspense,
  use,
  useCallback,
  useEffect,
  useState,
} from "react";
import { AgXToneMapping } from "three";
import { useQuality } from "@/quality";
import { useInstance } from "@/scene/useInstance";
import type { Dogfight } from "./combat/Dogfight";
import { loadDogfight } from "./combat/loadDogfight";
import { useDogfight } from "./combat/useDogfight";
import { HeadUpDisplay } from "./hud/HeadUpDisplay";
import { Menu } from "./menu/Menu";
import { TouchControls } from "./menu/TouchControls";
import { useHeadDrag } from "./menu/useHeadDrag";
import { amounts } from "./scene/amounts";
import { createDogfightRenderer } from "./scene/createDogfightRenderer";
import { FlightReady } from "./scene/FlightReady";
import { KeepsUp } from "./scene/KeepsUp";
import { OtherJet } from "./scene/OtherJet";
import { PilotJet } from "./scene/PilotJet";
import { FightStats } from "./stats/FightStats";
import { useCockpitSound } from "./sound/useCockpitSound";
import { World } from "./scene/World";

const CAMERA = { near: 0.05, far: 400_000, fov: 58 };
const EXPOSURE = 0.9;

const prepare = ({ gl }: RootState): void => {
  gl.toneMapping = AgXToneMapping;
  gl.toneMappingExposure = EXPOSURE;
};

/** A picture that cannot be drawn says so, and leads back to the site. */
class PictureBoundary extends Component<{ children: ReactNode }> {
  override state = { hasFailed: false };

  static getDerivedStateFromError(): { hasFailed: boolean } {
    return { hasFailed: true };
  }

  override componentDidCatch(error: unknown): void {
    console.warn("The dogfight broke.", error);
  }

  override render(): ReactNode {
    return this.state.hasFailed ? (
      <main className="panel">
        <h1>The jet does not start</h1>
        <p>This browser could not draw the dogfight, or lost its files.</p>
        <a className="key" href="/">
          Back to the hangar
        </a>
      </main>
    ) : (
      this.props.children
    );
  }
}

const Loading: FC = () => (
  <p className="loading" role="status">
    Fuelling the jet
  </p>
);

const fuelling = <Loading />;

/** What minds the picture, once there is one. */
const Minders: FC<{ dogfight: Dogfight; finest: number }> = ({
  dogfight,
  finest,
}) => (
  <>
    <KeepsUp finest={finest} />
    <FightStats dogfight={dogfight} />
  </>
);

const Pilot: FC = () => {
  const dogfight = use(loadDogfight());
  const { antialias, tier } = useQuality();

  useCockpitSound(dogfight.combat);

  const display = useInstance(
    () => new HeadUpDisplay(dogfight.combat),
    [dogfight],
  );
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
  const stage = useDogfight((state) => state.stage);
  const finest = Math.min(devicePixelRatio, amounts[tier].maximumPixelRatio);
  const drag = useHeadDrag(dogfight.combat.head);

  useEffect(() => {
    document.documentElement.dataset.stage = stage;
  }, [stage]);

  return (
    <>
      <div className="picture" {...drag}>
        <Canvas
          aria-hidden
          gl={renderer as never}
          flat
          dpr={finest}
          camera={CAMERA}
          onCreated={prepare}
        >
          <Suspense fallback={null}>
            <World dogfight={dogfight} display={display} />
            <PilotJet combat={dogfight.combat} />
            <OtherJet combat={dogfight.combat} />
            <FlightReady onReady={showPicture} />
            {isReady && <Minders dogfight={dogfight} finest={finest} />}
          </Suspense>
        </Canvas>
        <canvas ref={showDisplay} className="visor" aria-hidden />
      </div>
      {isReady ? (
        <>
          <TouchControls dogfight={dogfight} />
          <Menu dogfight={dogfight} />
        </>
      ) : (
        <Loading />
      )}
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
