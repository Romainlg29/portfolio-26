import type { Airframe } from "@aeronautic/controls";
import { useAirframe } from "@aeronautic/controls/react";
import { useThree } from "@react-three/fiber";
import { type FC, useEffect, useLayoutEffect } from "react";
import type { Mesh, PerspectiveCamera } from "three";
import { useConsole } from "@/consoles";
import { putInReach } from "@/headset/cockpitInReach";
import { usePlace } from "@/stage/useAct";
import { floodCockpit, lightLegends } from "../JetMaterial";
import { usePower } from "../power";
import { ThermalCamera } from "../sensors/thermal/ThermalCamera";
import { useJetSettings } from "../settings";
import { CockpitAim } from "./CockpitAim";
import { CockpitPointer } from "./CockpitPointer";
import { controls } from "./controls";
import { PICTURE } from "./pages/infrared";
import type { CockpitScreen } from "./screens";
import { SensorGlass } from "./SensorGlass";
import { useActiveControl } from "./useActiveControl";
import { useCockpit } from "./useCockpit";
import { useCompass } from "./useCompass";
import { useDrives } from "./useDrives";
import { useInfraredGlass } from "./useInfraredGlass";
import { useLivePage } from "./useLivePage";
import { useScreenPaints } from "./useScreenPaints";
import { useSpringBack } from "./useSpringBack";

type ScreenMeshes = { wideMesh: Mesh; smallMesh: Mesh };

/** As sharp as the quality has it. */
const WIDE_SCREEN_PIXELS = Infinity;
const SMALL_SCREEN_PIXELS = 512;
const DIMMEST = 0.15;
const BRIGHTEST = 1.36;

/** Turns the screens up and down with their knob. */
const useBrightness = (
  materials: readonly { brightness: { value: number } }[],
): void => {
  const share = useCockpit(({ knobs }) => knobs.brightness ?? 1);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    for (const { brightness } of materials) {
      brightness.value = DIMMEST + (BRIGHTEST - DIMMEST) * share;
    }
    invalidate();
  });
};

/** How bright the knob makes the legends at the end of its travel. */
const BRIGHTEST_LEGENDS = 2;

/** Lights the legends and the consoles by their knobs, while there is power. */
const useCockpitLights = (): void => {
  const isPowered = usePower((state) => state.isPowered);
  const legends = useCockpit(({ knobs }) => knobs["console-light"] ?? 0);
  const flood = useCockpit(({ knobs }) => knobs["flood-light"] ?? 0);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    lightLegends(isPowered ? legends * BRIGHTEST_LEGENDS : 0);
    floodCockpit(isPowered ? flood : 0);
    invalidate();
  }, [isPowered, legends, flood, invalidate]);
};

/** Gives the pointer to the cockpit while the visitor is sat in it. */
const useCockpitPointer = (
  rig: Airframe,
  wide: CockpitScreen,
  small: CockpitScreen,
  isSeated: boolean,
): void => {
  const canvas = useThree((state) => state.renderer.domElement);
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const setEvents = useThree((state) => state.setEvents);

  useEffect(() => {
    if (!isSeated) return;

    const screens = [wide, small];
    const pointer = new CockpitPointer(canvas, camera, rig.root, screens);
    const disconnect = pointer.connect();
    const takeAway = putInReach(
      new CockpitAim(canvas, camera, rig.root, screens),
    );

    // Nothing of the desk or the hangar answers through the jet's side
    setEvents({ enabled: false });

    return () => {
      disconnect();
      takeAway();
      setEvents({ enabled: true });
    };
    // The screens are the same for as long as their meshes are
    // oxlint-disable-next-line react/exhaustive-deps
  }, [rig, wide.console, small.console, isSeated, canvas, camera, setEvents]);
};

type Sat = {
  isSeated: boolean;
  /** Whether the screens are in sight, from the seat or from outside */
  isSeen: boolean;
};

/** Everything of the cockpit but the pointer, for whoever sits in it. */
const useInstruments = (
  rig: Airframe,
  { wideMesh, smallMesh }: ScreenMeshes,
  { isSeated, isSeen }: Sat,
) => {
  const wide = useConsole(wideMesh, WIDE_SCREEN_PIXELS, isSeen, SensorGlass);
  const small = useConsole(smallMesh, SMALL_SCREEN_PIXELS, isSeen);

  useScreenPaints(wide.screen, small.screen, isSeen);
  useLivePage(wide.screen, small.screen, isSeated);
  useBrightness([wide.material, small.material]);
  useCockpitLights();
  useDrives(rig);
  useCompass(rig);
  useActiveControl(rig, isSeated);

  return { wide, small };
};

const ParkedInstruments: FC<{ rig: Airframe } & ScreenMeshes> = ({
  rig,
  wideMesh,
  smallMesh,
}) => {
  const isSeated = usePlace() === "cockpit";
  const isCanopyOpen = useJetSettings((state) => state.isCanopyOpen);
  const isSeen = isSeated || isCanopyOpen;
  const { wide, small } = useInstruments(
    rig,
    { wideMesh, smallMesh },
    { isSeated, isSeen },
  );

  useInfraredGlass(wide.material, wide.screen, isSeen);
  useSpringBack();
  useCockpitPointer(
    rig,
    {
      mesh: wideMesh,
      console: wide.screen,
      mark: wide.material.mark.value,
    },
    { mesh: smallMesh, console: small.screen },
    isSeated,
  );

  return <ThermalCamera aspect={PICTURE.width / PICTURE.height} />;
};

const FLYING = { isSeated: true, isSeen: true } as const;

type FlyingProps = {
  /** Gives the pilot's hand what it can reach. Returns how to take it back */
  onReach: (aim: CockpitAim) => () => void;
};

const FlyingInstruments: FC<{ rig: Airframe } & ScreenMeshes & FlyingProps> = ({
  rig,
  onReach,
  ...meshes
}) => {
  const canvas = useThree((state) => state.renderer.domElement);
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const { wide, small } = useInstruments(rig, meshes, FLYING);

  useLayoutEffect(() => {
    // The haze is that of the miles outside
    wide.material.fog = false;
    small.material.fog = false;
  }, [wide.material, small.material]);

  useEffect(
    () =>
      onReach(
        new CockpitAim(canvas, camera, rig.root, [
          {
            mesh: meshes.wideMesh,
            console: wide.screen,
            mark: wide.material.mark.value,
          },
          { mesh: meshes.smallMesh, console: small.screen },
        ]),
      ),
    [
      onReach,
      canvas,
      camera,
      rig,
      meshes.wideMesh,
      meshes.smallMesh,
      wide.screen,
      wide.material,
      small.screen,
    ],
  );

  return null;
};

const meshesOf = ({ root }: Airframe): ScreenMeshes | null => {
  const wideMesh = root.getObjectByName("CKPT_Screen_Main_C");
  const smallMesh = root.getObjectByName("CKPT_Screen_Standby_C");

  return wideMesh && smallMesh
    ? { wideMesh: wideMesh as Mesh, smallMesh: smallMesh as Mesh }
    : null;
};

/**
 * What answers in the cockpit: its two screens and its controls. It is there
 * from the start, so sitting down makes nothing new.
 */
export const Cockpit: FC = () => {
  const rig = useAirframe();
  const meshes = meshesOf(rig);
  const isSeated = usePlace() === "cockpit";
  // The first level has a cockpit to be seen, not one to be sat in for long
  const isWhole = rig.root.getObjectByName(controls[0]!.node) !== undefined;

  return meshes && (isWhole || isSeated) ? (
    <ParkedInstruments rig={rig} {...meshes} />
  ) : null;
};

/** The same cockpit in a jet that flies, for the pilot who sits in it. */
export const FlyingCockpit: FC<FlyingProps> = ({ onReach }) => {
  const rig = useAirframe();
  const meshes = meshesOf(rig);

  return meshes ? (
    <FlyingInstruments rig={rig} onReach={onReach} {...meshes} />
  ) : null;
};
