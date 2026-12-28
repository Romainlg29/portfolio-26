import { ArrayCamera, type PerspectiveCamera } from "three";

/** What every Quest keeps up: 90 leaves too little time for two pictures. */
const FRAMES_A_SECOND = 72;
/** Of the finest picture's width and height. */
export const PICTURE_SHARE = 0.85;

/** One camera for each eye, as a headset has: shaders are made for that many. */
export const createEyes = (camera: PerspectiveCamera): ArrayCamera => {
  const eyes = new ArrayCamera([camera.clone(), camera.clone()]);

  eyes.layers.mask = camera.layers.mask;

  return eyes;
};

/** Asks for the pace that is wanted, if this headset lets itself be asked. */
export const setPace = async (session: XRSession): Promise<void> => {
  if (session.supportedFrameRates?.includes(FRAMES_A_SECOND) !== true) return;

  try {
    await session.updateTargetFrameRate(FRAMES_A_SECOND);
  } catch {
    // It then keeps its own
  }
};
