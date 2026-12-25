import "@fontsource/b612/latin-400.css";
import "@fontsource/b612-mono/latin-400.css";
import { Canvas, type RootState } from "@react-three/fiber";
import { Component, type FC, lazy, type ReactNode, Suspense } from "react";
import { AgXToneMapping } from "three";
import { useQuality } from "@/quality";
import { useRoute } from "@/router";
import { LoadedScene } from "@/scene/LoadedScene";
import { record } from "@/stats/record";
import { createSteadyClock } from "@/scene/SteadyClock";
import { useInstance } from "@/scene/useInstance";
import { createRenderer } from "./createRenderer";
import { showHangar } from "./loadingScreen";
import { Overlay } from "./Overlay";
import { showView } from "./view";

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

const CAMERA = { near: 0.05, far: 120, fov: 32 };

/** The consoles' frames only come when asked for, and none is ever long. */
const prepare = ({ gl, set }: RootState): void => {
  gl.toneMapping = AgXToneMapping;
  set({ clock: createSteadyClock() });
};

/** A hangar that breaks gives way to the text, which cannot. */
class HangarBoundary extends Component<{ children: ReactNode }> {
  override state = { hasFailed: false };

  static getDerivedStateFromError(): { hasFailed: boolean } {
    return { hasFailed: true };
  }

  override componentDidCatch(error: unknown): void {
    console.error("The hangar broke: showing the text.", error);
    record("hangar-failed", { reason: String(error).slice(0, 200) });
    void showView("text");
  }

  override render(): ReactNode {
    return this.state.hasFailed ? null : this.props.children;
  }
}

/** The hangar, with the links and what each station has laid over it. */
export const HangarView: FC = () => {
  const { antialias, maximumPixelRatio } = useQuality();
  const { station, page } = useRoute();
  const renderer = useInstance(() => createRenderer(antialias), [antialias]);

  return (
    <HangarBoundary>
      <Canvas
        aria-hidden
        gl={renderer as never}
        flat
        // Until the first picture can be drawn at once: `FirstPicture` starts it
        frameloop="never"
        dpr={Math.min(devicePixelRatio, maximumPixelRatio)}
        camera={CAMERA}
        onCreated={prepare}
      >
        <LoadedScene onReady={showHangar} />
      </Canvas>
      <Overlay />
      <Suspense fallback={null}>
        {station === "jet" && <Hardpoints />}
        {page === "aircraft" && <Bench />}
        {station === "cockpit" && <Cockpit />}
      </Suspense>
    </HangarBoundary>
  );
};
