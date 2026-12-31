import { profile } from "@/content/profile";
import type { Size } from "./clipPicture";
import type { ShownCaption } from "./clipWords";

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const FONT = 'system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';

/** All of them of the clip's shorter side. */
const WORDS = { size: 0.078, up: 0.155, down: 0.2 };
const OVER = { size: 0.03, gap: 0.03, spacing: 0.0035 };
const ADDRESS = { size: 0.032, up: 0.062 };
const SHADE_SHARE = 0.46;
/** Behind the address alone. */
const ADDRESS_SHADE = 0.45;
const SHADOW_SHARE = 0.018;
/** How far it rises as it comes in. */
const RISE_SHARE = 0.02;
const MOST_WIDTH_SHARE = 0.88;

const ADDRESS_WORDS = `${new URL(profile.siteUrl).host}/dogfight`;

/** Goes there quickly, and arrives gently. */
const ease = (share: number): number => 1 - (1 - share) ** 3;

/** Has light words be read over a white cloud as well, the most at the edge. */
const shade = (
  context: Context,
  { width, height }: Size,
  share: number,
  isAtTop: boolean,
): void => {
  const deep = Math.min(width, height) * SHADE_SHARE;
  const [inner, edge] = isAtTop ? [deep, 0] : [height - deep, height];
  const gradient = context.createLinearGradient(0, inner, 0, edge);

  gradient.addColorStop(0, "rgb(0 0 0 / 0)");
  gradient.addColorStop(0.5, `rgb(0 0 0 / ${0.22 * share})`);
  gradient.addColorStop(1, `rgb(0 0 0 / ${0.5 * share})`);
  context.fillStyle = gradient;
  context.fillRect(0, Math.min(inner, edge), width, deep);
};

/** Makes the letters smaller where they would not go into the picture. */
const fitFont = (
  context: Context,
  words: string,
  pixels: number,
  mostWidth: number,
): number => {
  context.font = `700 ${pixels}px ${FONT}`;

  const { width } = context.measureText(words);
  const fitted = width > mostWidth ? (pixels * mostWidth) / width : pixels;

  context.font = `700 ${fitted}px ${FONT}`;

  return fitted;
};

const paintCaption = (
  context: Context,
  { width, height }: Size,
  { words, over, share }: ShownCaption,
  isAtTop: boolean,
): void => {
  const short = Math.min(width, height);
  const middle = width / 2;
  const come = ease(share);
  const rest = isAtTop ? short * WORDS.down : height - short * WORDS.up;
  const line = rest + short * RISE_SHARE * (1 - come);

  context.globalAlpha = come;
  context.fillStyle = "#fff";
  context.letterSpacing = `${-0.02 * short * WORDS.size}px`;

  const pixels = fitFont(
    context,
    words,
    short * WORDS.size,
    width * MOST_WIDTH_SHARE,
  );

  context.fillText(words, middle, line);
  if (over !== null) {
    context.globalAlpha = come * 0.82;
    context.font = `600 ${short * OVER.size}px ${FONT}`;
    context.letterSpacing = `${short * OVER.spacing}px`;
    context.fillText(
      over.toUpperCase(),
      middle,
      line - pixels * 0.75 - short * OVER.gap,
    );
  }
  context.globalAlpha = 1;
};

/** Whether it says where the game is, and where its other words are. */
export type WordsLook = { hasAddress: boolean; isAtTop: boolean };

/** Writes the words of a clip on its picture. */
export const paintWords = (
  context: Context,
  size: Size,
  caption: ShownCaption | null,
  { hasAddress, isAtTop }: WordsLook,
): void => {
  const { width, height } = size;
  const short = Math.min(width, height);

  if (!caption && !hasAddress) return;

  context.save();
  const written = caption?.share ?? 0;
  const below = hasAddress ? ADDRESS_SHADE : 0;

  if (isAtTop) shade(context, size, written, true);
  shade(context, size, isAtTop ? below : Math.max(written, below), false);
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.shadowColor = "rgb(0 0 0 / 0.45)";
  context.shadowBlur = short * SHADOW_SHARE;
  if (caption) paintCaption(context, size, caption, isAtTop);
  if (hasAddress) {
    context.fillStyle = "rgb(255 255 255 / 0.9)";
    context.font = `500 ${short * ADDRESS.size}px ${FONT}`;
    context.letterSpacing = "0px";
    context.fillText(ADDRESS_WORDS, width / 2, height - short * ADDRESS.up);
  }
  context.restore();
};
