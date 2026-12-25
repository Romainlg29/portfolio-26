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
import { useInstance } from "@aeronautic/core/react";
import type { Combat } from "./combat/Combat";
import type { Dogfight } from "./combat/Dogfight";
import { loadDogfight } from "./combat/loadDogfight";
import { useDogfight } from "./combat/useDogfight";
import {
  describeError,
  openAgain,
  recordFailure,
  recordRetry,
  takeFirstReason,
} from "./failure";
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

type Failure = { hasFailed: boolean; reasons: readonly string[] };

/** A picture that cannot be drawn says so and why, and leads back to the site. */
class PictureBoundary extends Component<{ children: ReactNode }, Failure> {
  override state: Failure = { hasFailed: false, reasons: [] };

  protected _firstReason: string | null = null;

  static getDerivedStateFromError(): Partial<Failure> {
    return { hasFailed: true };
  }

  override componentDidMount(): void {
    this._firstReason ??= takeFirstReason();
    if (this._firstReason !== null) recordRetry(this._firstReason);
  }

  override componentDidCatch(error: unknown): void {
    console.warn("The dogfight broke.", error);
    void this._giveUp(error);
  }

  override render(): ReactNode {
    const { hasFailed, reasons } = this.state;

    if (!hasFailed) return this.props.children;
    // It is black until the page is there again
    if (reasons.length === 0) return null;

    return (
      <main className="panel">
        <h1>The jet does not start</h1>
        <p>This browser could not draw the dogfight, or lost its files.</p>
        <a className="key" href="/">
          Back to the hangar
        </a>
        {reasons.map((reason) => (
          <p key={reason} className="reason">
            {reason}
          </p>
        ))}
      </main>
    );
  }

  protected async _giveUp(error: unknown): Promise<void> {
    if (await openAgain(error)) return;

    const last = describeError(error);
    const first = this._firstReason ?? takeFirstReason();
    const reasons = first === null || first === last ? [last] : [first, last];

    recordFailure(reasons);
    this.setState({ reasons });
  }
}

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
const Jets: FC<{ combat: Combat; theatre: Theatre }> = ({
  combat,
  theatre,
}) => (
  <>
    <PilotJet combat={combat} theatre={theatre} />
    <OutsideJet combat={combat} theatre={theatre} who="foe" />
    <OutsideJet combat={combat} theatre={theatre} who="own" />
    <LooseWings theatre={theatre} />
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
          <Suspense fallback={null}>
            <World
              dogfight={dogfight}
              theatre={theatre}
              display={display}
              onReady={showPicture}
            />
            <Jets combat={dogfight.combat} theatre={theatre} />
            {isReady && (
              <Minders dogfight={dogfight} display={display} finest={finest} />
            )}
          </Suspense>
        </Canvas>
        <canvas ref={showDisplay} className="visor" aria-hidden />
      </div>
      {isReady ? (
        <>
          <TouchControls dogfight={dogfight} />
          <MouseHint />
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
