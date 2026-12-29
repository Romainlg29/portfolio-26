import "@fontsource/b612/latin-400.css";
import "@fontsource/b612-mono/latin-400.css";
import type { RootState } from "@react-three/fiber";
import { type FC, lazy, Suspense } from "react";
import { AgXToneMapping } from "three";
import { useQuality } from "@/quality";
import { useRoute } from "@/router";
import { firstRatioOf } from "@/scene/KeepsSharp";
import type { OnReady } from "@/scene/FirstPicture";
import { LoadedScene } from "@/scene/LoadedScene";
import { steadyFrames } from "@/scene/steadyFrames";
import { useInstance } from "@aeronautic/core/react";
import { DogfightDeck } from "@/deck/DogfightDeck";
import { welcomeBack } from "@/deck/hangarLight";
import { record } from "@/stats/record";
import { createRenderer, isWebGL } from "./createRenderer";
import { leaveRenderer } from "./fallback";
import { HangarBoundary } from "./HangarBoundary";
import { HangarCanvas } from "./HangarCanvas";
import { isBlank, judgePicture } from "./isBlank";
import { showHangar } from "./loadingScreen";
import { noteShown } from "./retry";
import { Overlay } from "./Overlay";

const Hardpoints = lazy(async () => {
  const { HardpointPanel } = await import("@/jet/panel");

  return { default: HardpointPanel };
});

const Bench = lazy(async () => {
  const { BenchKeys } = await import("@/jet/panel");

  return { default: BenchKeys };
});

const Cockpit = lazy(async () => {
  const { CockpitPanel } = await import("@/jet/panel");

  return { default: CockpitPanel };
});

/** The consoles' frames only come when asked for, and none is ever long. */
const prepare = (state: RootState): void => {
  state.renderer.toneMapping = AgXToneMapping;
  // Passes of their own draw from it too, and would have it a frame late
  state.camera.removeFromParent();
  steadyFrames(state);
};

/** Lifts the loading screen, unless there is only black under it. */
const showFirstPicture: OnReady = (renderer, isLast) => {
  const isBlack = isBlank(renderer.domElement as HTMLCanvasElement);
  const verdict = judgePicture({ isBlack, isLast, isWebGL: isWebGL(renderer) });

  if (verdict === "again") return false;
  if (verdict === "broken") {
    leaveRenderer("The first picture is black", isWebGL(renderer));

    return true;
  }
  if (isBlack) record("first-picture-black");
  welcomeBack();
  noteShown();
  showHangar();

  return true;
};

/** The hangar, with the links and what each station has laid over it. */
export const HangarView: FC = () => {
  const { antialias, maximumPixelRatio } = useQuality();
  const { station, page } = useRoute();
  const renderer = useInstance(() => createRenderer(antialias), [antialias]);

  return (
    <HangarBoundary>
      <HangarCanvas
        createRenderer={renderer}
        pixelRatio={firstRatioOf(maximumPixelRatio)}
        onCreated={prepare}
      >
        <LoadedScene onReady={showFirstPicture} />
      </HangarCanvas>
      <Overlay />
      <DogfightDeck />
      <Suspense fallback={null}>
        {station === "jet" && <Hardpoints />}
        {page === "aircraft" && <Bench />}
        {station === "cockpit" && <Cockpit />}
      </Suspense>
    </HangarBoundary>
  );
};
