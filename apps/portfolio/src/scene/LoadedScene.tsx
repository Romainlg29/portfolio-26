import { type FC, useEffect, useState } from "react";
import type { OnReady } from "./FirstPicture";
import { loadScene } from "./loadScene";
import { Scene } from "./Scene";

/** Throws a failed load to the boundary round the canvas. */
const fail = (error: unknown) => (): never => {
  throw error;
};

/** The scene, made in one go once all of the first picture is loaded. */
export const LoadedScene: FC<{ onReady: OnReady }> = ({ onReady }) => {
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    void loadScene().then(
      () => setIsLoaded(true),
      (error: unknown) => setIsLoaded(fail(error)),
    );
  }, []);

  return isLoaded ? <Scene onReady={onReady} /> : null;
};
