import { decodeQR } from "qr/decode.js";

/** So long one picture is looked at. The next one may be better. */
const EFFORT = { timeLimit: 120 } as const;

const canvas = new OffscreenCanvas(1, 1);
const context = canvas.getContext("2d", { willReadFrequently: true })!;

/** What a QR code in the picture says, or null without one. */
const read = (picture: ImageBitmap): string | null => {
  const { width, height } = picture;

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  context.drawImage(picture, 0, 0);
  picture.close();

  try {
    return decodeQR(context.getImageData(0, 0, width, height), EFFORT);
  } catch {
    return null;
  }
};

addEventListener("message", ({ data }: MessageEvent<ImageBitmap>) =>
  postMessage(read(data)),
);
