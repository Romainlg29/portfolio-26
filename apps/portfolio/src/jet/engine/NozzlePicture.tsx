import { useFrame, useThree } from "@react-three/fiber";
import {
  type FC,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Mesh } from "three";
import type { WebGPURenderer } from "three/webgpu";
import type { Paint } from "@/consoles";
import { Console } from "@/consoles/Console";
import { placeScreen, useDesk } from "@/desk";
import { warmUp } from "@/loading";
import { compilePasses } from "@/scene/rehearse";
import { useInstance } from "@aeronautic/core/react";
import {
  engineReadings,
  type EngineSide,
  onEngineReadings,
  toCelsius,
} from "../engines";
import { CameraMaterial } from "./CameraMaterial";
import { NozzleCamera } from "./NozzleCamera";
import type { PlumeView } from "./PlumeView";

const WORDS_WIDTH_PIXELS = 1024;
/** A camera's own pace, and no more is worth its cost. */
const PICTURE_SECONDS = 1 / 30;
/** Two frames of a 60 Hz screen are a hair under it. */
const EARLY_SECONDS = 0.004;
const MARGIN = 34;
const SMALL = { size: 17, isMono: true, tracking: 2 } as const;
const LARGE = { size: 26, isMono: true, tracking: 1, shade: "bright" } as const;

const describe = (side: EngineSide): string => {
  const { throttle, exhaustKelvins } = engineReadings[side];
  const celsius = Math.round(toCelsius(exhaustKelvins) / 5) * 5;

  return `${Math.round(throttle * 100)} %  ${celsius} °C`;
};

/** What is written over the picture. */
const paintWords: Paint = (painter) => {
  const { height, width } = painter;
  const bottom = height - MARGIN;

  painter.context.clearRect(0, 0, width, height);
  painter.text("CAM 2  NOZZLES", MARGIN, MARGIN, SMALL);
  painter.text("LIVE", width - MARGIN, MARGIN, { ...SMALL, align: "right" });
  painter.text(`1  ${describe("left")}`, MARGIN, bottom, LARGE);
  painter.text(`2  ${describe("right")}`, width - MARGIN, bottom, {
    ...LARGE,
    align: "right",
  });

  return 0;
};

/** What takes the picture and what shows it, on a monitor. */
const useCameraOn = (mesh: Mesh, plumes: PlumeView) => {
  const words = useInstance(() => {
    const { widthMeters, heightMeters } = placeScreen(mesh);

    return new Console(WORDS_WIDTH_PIXELS, widthMeters / heightMeters);
  }, [mesh]);
  const camera = useInstance(() => new NozzleCamera(words.aspect), [words]);
  const glass = useInstance(
    () => new CameraMaterial(camera, plumes.strength, words.texture),
    [camera, plumes, words],
  );

  useEffect(() => {
    words.show(paintWords);

    return onEngineReadings(() => words.refresh());
  }, [words]);

  return useMemo(
    () => ({ mesh, plumes, words, camera, glass }),
    [mesh, plumes, words, camera, glass],
  );
};

type CameraParts = ReturnType<typeof useCameraOn>;

/** Makes all it is drawn with ahead. Returns whether it is done. */
const useReadyCamera = ({
  mesh,
  plumes,
  words,
  camera,
  glass,
}: CameraParts): boolean => {
  const get = useThree((state) => state.get);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isWanted = true;

    void warmUp(async () => {
      const { gl, scene, camera: eye } = get();
      const renderer = gl as unknown as WebGPURenderer;
      const screen = new Mesh(mesh.geometry, glass);
      const shown = { scene: screen, camera: eye, target: null };

      words.flush();
      await compilePasses(renderer, [camera.passOf(scene)], { isAll: true });
      await compilePasses(renderer, [camera.passOfPlumes(plumes)], {
        isAll: true,
      });
      await compilePasses(renderer, [shown], { inScene: scene, isAll: true });
      if (isWanted) setIsReady(true);
    });

    return () => {
      isWanted = false;
    };
  }, [mesh, plumes, words, camera, glass, get]);

  return isReady;
};

/** Puts the picture on the monitor while it is asked for. */
const useShownOn = ({ mesh, glass }: CameraParts, isOn: boolean): void => {
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    if (!isOn) return;

    const { material: before } = mesh;

    mesh.material = glass;
    invalidate();

    return () => {
      mesh.material = before;
      invalidate();
    };
  }, [isOn, mesh, glass, invalidate]);
};

/** The camera's picture on the left monitor, taken only while it is shown. */
export const NozzlePicture: FC<{ plumes: PlumeView; isShown: boolean }> = ({
  plumes,
  isShown,
}) => {
  const parts = useCameraOn(useDesk().screens.left, plumes);
  const isOn = useReadyCamera(parts) && isShown;
  const nextSeconds = useRef(0);

  useShownOn(parts, isOn);
  useFrame(({ gl, scene, clock }) => {
    const { mesh, words, camera, glass } = parts;
    const { elapsedTime } = clock;

    if (!isOn || elapsedTime < nextSeconds.current) return;

    nextSeconds.current = elapsedTime + PICTURE_SECONDS - EARLY_SECONDS;
    words.flush();
    camera.aim(engineReadings.reheatShare, elapsedTime);
    // It shows what is being taken, and cannot be in it
    mesh.visible = false;
    camera.take(gl as unknown as WebGPURenderer, scene, plumes);
    mesh.visible = true;
    glass.seconds.value = elapsedTime % 60;
  });

  return null;
};
