import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect } from "react";
import type { Mesh, Texture } from "three";
import { placeScreen } from "@/desk";
import { useQuality } from "@/quality";
import { useInstance } from "@aeronautic/core/react";
import { Console } from "./Console";
import { ScreenMaterial } from "./ScreenMaterial";

type GlassOf<Material> = new (page: Texture, aspect: number) => Material;

/** Waits for the consoles' typeface, then draws what was drawn without it. */
const useTypeface = (screen: Console): void => {
  useEffect(() => {
    void Promise.all([
      document.fonts.load("16px B612"),
      document.fonts.load("16px 'B612 Mono'"),
    ]).then(() => screen.refresh());
  }, [screen]);
};

/**
 * Puts a console on a mesh of the scene: a monitor's, or one of the cockpit's.
 * It is drawn only in a frame where something on it changed.
 * @param largestWidthPixels Less than the quality's, for a small screen
 * @param isSeen Whether it is in sight: out of it, it is drawn once and waits
 * @param Glass What shows it, for a screen that shows more than its page
 */
export const useConsole = <Material extends ScreenMaterial = ScreenMaterial>(
  mesh: Mesh,
  largestWidthPixels = Infinity,
  isSeen = true,
  Glass: GlassOf<Material> = ScreenMaterial as unknown as GlassOf<Material>,
) => {
  const invalidate = useThree((state) => state.invalidate);
  const quality = useQuality();
  const widthPixels = Math.min(quality.consoleWidthPixels, largestWidthPixels);
  const screen = useInstance(() => {
    const { widthMeters, heightMeters } = placeScreen(mesh);

    return new Console(widthPixels, widthMeters / heightMeters);
  }, [mesh, widthPixels]);
  const material = useInstance(
    () => new Glass(screen.texture, screen.aspect),
    [screen, Glass],
  );

  useLayoutEffect(() => {
    const { material: before } = mesh;

    mesh.material = material;
    screen.onChange = () => invalidate();

    return () => {
      mesh.material = before;
    };
  }, [mesh, material, screen, invalidate]);

  useTypeface(screen);
  useFrame(() => {
    if (isSeen || screen.drawCount === 0) screen.flush();
  });

  return { screen, material };
};
