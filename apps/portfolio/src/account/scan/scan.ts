import type { Board, BoardKey } from "@/deck/board";
import { isHeadset } from "@/quality/isHeadset";
import { askAccount } from "../accountServer";
import { nameOfDevice } from "../askPasskey";
import { attempt, refresh, useAccount } from "../useAccount";
import { wait } from "../wait";
import { canAskCamera, closeCamera, openCamera } from "./headsetCamera";
import { setScanView } from "./scanView";

const LOOK_AGAIN_MILLISECONDS = 150;
/** The camera is not left on by whoever forgets it. */
const LONGEST_MILLISECONDS = 3 * 60 * 1000;
/** As `offers.rs` draws them. The room may have other codes in it. */
const CODE = /^[A-Z2-9]{20}$/;

/** Only a headset has a use for it: elsewhere there are passkeys. */
export const canScan = (): boolean => isHeadset() && canAskCamera();

const isScanning = (): boolean => useAccount.getState().scan !== null;

export const stopScan = (): void => useAccount.setState({ scan: null });

const play = async (stream: MediaStream): Promise<HTMLVideoElement> => {
  const video = document.createElement("video");

  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();

  return video;
};

const askReader = (
  reader: Worker,
  picture: ImageBitmap,
): Promise<string | null> =>
  new Promise((resolve) => {
    reader.addEventListener(
      "message",
      ({ data }: MessageEvent<string | null>) => resolve(data),
      { once: true },
    );
    reader.addEventListener("error", () => resolve(null), { once: true });
    reader.postMessage(picture, [picture]);
  });

/** Looks until there is one of ours, or null once nobody looks any more. */
const findCode = async (video: HTMLVideoElement): Promise<string | null> => {
  const reader = new Worker(new URL("./readQr.worker.ts", import.meta.url), {
    type: "module",
  });
  const until = performance.now() + LONGEST_MILLISECONDS;

  try {
    while (isScanning() && performance.now() < until) {
      const text = await askReader(reader, await createImageBitmap(video));

      if (text !== null && CODE.test(text)) return text;

      await wait(LOOK_AGAIN_MILLISECONDS);
    }

    return null;
  } finally {
    reader.terminate();
  }
};

/** What the camera sees never leaves the headset: only the code that it reads does. */
const readCode = async (): Promise<string | null> => {
  const stream = await openCamera();

  try {
    if (!isScanning()) return null;

    const video = await play(stream);

    setScanView(video);
    useAccount.setState({ scan: "looking" });

    return await findCode(video);
  } finally {
    setScanView(null);
    closeCamera(stream);
  }
};

/** Signs in by a QR code that the owner's phone shows, with the headset on. */
export const scan = (): void =>
  void attempt(async () => {
    useAccount.setState({ scan: "asking" });

    try {
      const code = await readCode();

      if (code === null || !isScanning()) return null;

      await askAccount("/offer/take", { code, name: nameOfDevice() });
    } finally {
      stopScan();
    }
    await refresh();

    return null;
  });

/** The key that begins it, on either screen. */
export const SCAN_KEY = {
  name: "Scan a QR code",
  picture: "scan",
  note: "With its camera",
} as const satisfies Omit<BoardKey, "id">;

/** What the jet's screen shows meanwhile, or null while nothing is looked for. */
export const scanPage = (): Pick<
  Board,
  "title" | "hero" | "lines" | "groups"
> | null => {
  const state = useAccount.getState().scan;

  if (state === null) return null;

  return state === "asking"
    ? {
        title: "Allow the camera",
        hero: { picture: "scan", text: "One moment" },
        lines: [
          "Say yes to the headset's cameras. If that closes VR, go on scanning on the page, or enter again.",
        ],
        groups: [],
      }
    : {
        title: "Look at the QR code",
        hero: { picture: "camera", text: "Scanning" },
        lines: [
          "On your phone, where you are signed in: Account, Headset, Show a QR code. Hold it at reading distance.",
        ],
        groups: [],
      };
};
