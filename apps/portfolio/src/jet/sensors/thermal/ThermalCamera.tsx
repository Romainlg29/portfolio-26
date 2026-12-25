import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { WebGPURenderer } from "three/webgpu";
import { loadDesk } from "@/desk";
import { loadCables, loadHangar } from "@/hangar";
import { warmUp } from "@/loading";
import { useQuality } from "@/quality";
import { compilePasses } from "@/scene/rehearse";
import { ThermalView } from "./ThermalView";
import { useThermal } from "./useThermal";

/** Makes the view once there is time to, with all it is drawn with. */
const prepareView = async (
  renderer: WebGPURenderer,
  aspect: number,
): Promise<ThermalView> => {
  const [{ room }, { body, screens }, cables] = await Promise.all([
    loadHangar(),
    loadDesk(),
    loadCables(),
  ]);
  const view = new ThermalView(
    [room, body, screens.left, screens.right, cables],
    aspect,
  );

  await compilePasses(renderer, [view.pass], { isAll: true });

  return view;
};

/**
 * Gets the infrared's picture ready, after all the rest. A device short of
 * power has none, and its screen a drawn one.
 * @param aspect Of the place it has on the screen
 */
export const ThermalCamera: FC<{ aspect: number }> = ({ aspect }) => {
  const get = useThree((state) => state.get);
  const { tier } = useQuality();

  useEffect(() => {
    if (tier === "low") return;

    let isWanted = true;

    void warmUp(async () => {
      if (!isWanted) return;

      const renderer = get().gl as unknown as WebGPURenderer;
      const view = await prepareView(renderer, aspect);

      if (isWanted) useThermal.setState({ view });
      else view.dispose();
    });

    return () => {
      isWanted = false;
      useThermal.getState().view?.dispose();
      useThermal.setState({ view: null });
    };
  }, [tier, aspect, get]);

  return null;
};
