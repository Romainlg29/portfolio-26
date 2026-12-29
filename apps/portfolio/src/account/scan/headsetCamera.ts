import { Refused } from "../accountServer";
import { wait } from "../wait";

/** What a small code needs to be read at an arm's length. */
const PICTURE = {
  width: { ideal: 1280 },
  height: { ideal: 960 },
} as const;
/** The cameras may be named only a while after they are allowed. */
const TRIES_MILLISECONDS = [0, 400, 1200, 1500] as const;

const looksAtWearer = (label: string): boolean =>
  /front|user|face|avatar|virtual/i.test(label);
const looksOut = (label: string): boolean =>
  /back|rear|environment/i.test(label);

/** Of the names that a browser gives its cameras, one that sees the room. */
export const pickCamera = <Named extends { label: string }>(
  cameras: readonly Named[],
): Named | null =>
  cameras.find(({ label }) => looksOut(label)) ??
  cameras.find(({ label }) => label !== "" && !looksAtWearer(label)) ??
  null;

const reasonOf = (error: unknown): string => {
  const { name } = error as DOMException;

  if (name === "NotAllowedError") return "cameraBlocked";

  return name === "NotReadableError" ? "cameraBusy" : "noCamera";
};

const ask = async (video: MediaTrackConstraints): Promise<MediaStream> => {
  try {
    return await navigator.mediaDevices.getUserMedia({ video });
  } catch (error) {
    throw new Refused(reasonOf(error));
  }
};

const stop = (stream: MediaStream): void => {
  for (const track of stream.getTracks()) track.stop();
};

const findCamera = async (): Promise<MediaDeviceInfo | null> => {
  for (const milliseconds of TRIES_MILLISECONDS) {
    await wait(milliseconds);

    const devices = await navigator.mediaDevices.enumerateDevices();
    const camera = pickCamera(
      devices.filter(({ kind }) => kind === "videoinput"),
    );

    if (camera) return camera;
  }

  return null;
};

/** Whether there may be a camera: only asking for it tells. */
export const canAskCamera = (): boolean =>
  typeof navigator.mediaDevices?.getUserMedia === "function";

/**
 * Asks for a camera that sees the room. A Quest gives a page, beside those, the
 * picture of its wearer's avatar, and that one alone to a page that was not
 * allowed the others: it is no use here.
 */
export const openCamera = async (): Promise<MediaStream> => {
  const first = await ask({ ...PICTURE, facingMode: { ideal: "environment" } });
  const camera = await findCamera();
  const isIt = first
    .getVideoTracks()
    .some((track) => track.label === camera?.label);

  if (isIt) return first;

  stop(first);
  if (!camera) throw new Refused("noCamera");

  return ask({ ...PICTURE, deviceId: { exact: camera.deviceId } });
};

export const closeCamera = stop;
