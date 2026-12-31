import { profile } from "@/content/profile";
import type { Size } from "./clipPicture";
import type { ClipText, ShownText, TextFace } from "./clipTexts";

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Where something is painted: its middle, and how large it is. */
export type Box = { x: number; y: number; width: number; height: number };

/** How each face writes. The lengths are shares of its letters' size. */
type Face = {
  font: string;
  /** Of the usual size */
  size: number;
  spacing: number;
  isUpper: boolean;
  /** Whether a dark ground is laid behind it, near an edge of the picture */
  isShaded: boolean;
};

/** How far something has come in: how much of it is there, and from where. */
type Entered = { alpha: number; down: number; scale: number; letters: number };

const WORDS_FONT =
  'system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif';
const DIGITS_FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

const FACES: Readonly<Record<TextFace, Face>> = {
  clean: {
    font: `700 {} ${WORDS_FONT}`,
    size: 1,
    spacing: -0.02,
    isUpper: false,
    isShaded: true,
  },
  loud: {
    font: `italic 900 {} ${WORDS_FONT}`,
    size: 1.12,
    spacing: -0.03,
    isUpper: true,
    isShaded: true,
  },
  outline: {
    font: `900 {} ${WORDS_FONT}`,
    size: 1.05,
    spacing: -0.01,
    isUpper: false,
    isShaded: false,
  },
  plate: {
    font: `700 {} ${WORDS_FONT}`,
    size: 0.86,
    spacing: -0.01,
    isUpper: false,
    isShaded: false,
  },
  hud: {
    font: `600 {} ${DIGITS_FONT}`,
    size: 0.72,
    spacing: 0.08,
    isUpper: true,
    isShaded: true,
  },
};

/** All of them of the clip's shorter side. */
const WORDS_SIZE = 0.078;
const ADDRESS = { size: 0.032, up: 0.062 };
const SHADE_SHARE = 0.46;
/** Behind the address alone. */
const ADDRESS_SHADE = 0.45;
const MOST_WIDTH_SHARE = 0.9;
/** Words this near to an edge have a dark ground there. */
const NEAR_EDGE = 0.36;
/** These of the letters' size. */
const OVER = { size: 0.4, gap: 0.42, spacing: 0.045 };
const LINE_HEIGHT = 1.16;
const RISES = 0.45;
const PLATE = { side: 0.42, height: 1.5, round: 0.3 };
const COMES_SECONDS = 0.35;
const GOES_SECONDS = 0.25;
const LETTERS_A_SECOND = 24;
const DARK_INK = "#0b0d10";

const ADDRESS_WORDS = `${new URL(profile.siteUrl).host}/dogfight`;

/** Goes there quickly, and arrives gently. */
const ease = (share: number): number => 1 - (1 - share) ** 3;

/** The same, but a little too far at first. */
const bounce = (share: number): number =>
  1 + 2.7 * (share - 1) ** 3 + 1.7 * (share - 1) ** 2;

const enter = ({ text, since, left }: ShownText): Entered => {
  const { entrance, words } = text;
  const all = { alpha: 1, down: 0, scale: 1, letters: words.length };

  const goes = Math.min(left / GOES_SECONDS, 1);
  const comes = Math.min(since / COMES_SECONDS, 1);

  switch (entrance) {
    // It is there from the first picture on, which stands for the video
    case "none": {
      return { ...all, alpha: goes };
    }
    case "fade": {
      return { ...all, alpha: Math.min(comes, goes) };
    }
    case "rise": {
      const alpha = Math.min(ease(comes), goes);

      return { ...all, alpha, down: RISES * (1 - ease(comes)) };
    }
    case "pop": {
      const scale = 0.4 + 0.6 * bounce(comes);

      return { ...all, alpha: Math.min(comes * 2, goes, 1), scale };
    }
    case "type": {
      const letters = Math.ceil(since * LETTERS_A_SECOND);

      return { ...all, alpha: goes, letters };
    }
  }
};

/** Has light words be read over a white cloud as well, the most at the edge. */
const shade = (
  context: Context,
  { width, height }: Size,
  share: number,
  isAtTop: boolean,
): void => {
  if (share <= 0) return;

  const deep = Math.min(width, height) * SHADE_SHARE;
  const [inner, edge] = isAtTop ? [deep, 0] : [height - deep, height];
  const gradient = context.createLinearGradient(0, inner, 0, edge);

  gradient.addColorStop(0, "rgb(0 0 0 / 0)");
  gradient.addColorStop(0.5, `rgb(0 0 0 / ${0.22 * share})`);
  gradient.addColorStop(1, `rgb(0 0 0 / ${0.5 * share})`);
  context.fillStyle = gradient;
  context.fillRect(0, Math.min(inner, edge), width, deep);
};

const wordsOf = ({ words, face }: ClipText): string =>
  FACES[face].isUpper ? words.toUpperCase() : words;

/**
 * Has the letters be as large as they are to be, or smaller where they would not go
 * into the picture.
 * @returns How large they are, and how long the words with them
 */
const setFont = (
  context: Context,
  { width, height }: Size,
  text: ClipText,
): { pixels: number; long: number } => {
  const { font, size, spacing } = FACES[text.face];
  const write = (pixels: number): number => {
    context.font = font.replace("{}", `${pixels}px`);
    context.letterSpacing = `${spacing * pixels}px`;

    return context.measureText(wordsOf(text)).width;
  };
  const wanted = Math.min(width, height) * WORDS_SIZE * size * text.size;
  const most = width * MOST_WIDTH_SHARE;
  const long = write(wanted);

  if (long <= most) return { pixels: wanted, long };

  const pixels = (wanted * most) / long;

  return { pixels, long: write(pixels) };
};

/** Where words are in a picture, for a hand to take hold of them. */
export const boxOf = (context: Context, size: Size, text: ClipText): Box => {
  context.save();

  const { pixels, long } = setFont(context, size, text);
  const side = text.face === "plate" ? 2 * PLATE.side : 0.3;

  context.restore();

  return {
    x: text.x * size.width,
    y: text.y * size.height,
    width: long + side * pixels,
    height:
      pixels * (text.face === "plate" ? PLATE.height : LINE_HEIGHT) +
      (text.over === null ? 0 : 2 * pixels * OVER.gap),
  };
};

/** One that glows by its own light, or a dark one that sets it off. */
const setShadow = (
  context: Context,
  { face, color }: ClipText,
  pixels: number,
): void => {
  const isGlowing = face === "hud";
  const dark = `rgb(0 0 0 / ${color === DARK_INK ? 0 : 0.5})`;

  context.shadowColor = isGlowing ? color : dark;
  context.shadowBlur = pixels * (isGlowing ? 0.35 : 0.24);
  if (face === "loud") context.shadowOffsetY = pixels * 0.05;
};

/** The words themselves, round the middle of where they are. */
const paintFace = (
  context: Context,
  text: ClipText,
  shown: string,
  { pixels, long }: { pixels: number; long: number },
): void => {
  const { face, color } = text;
  const isDark = color === DARK_INK;

  context.fillStyle = color;
  if (face === "plate") {
    const width = long + 2 * PLATE.side * pixels;
    const height = PLATE.height * pixels;

    context.beginPath();
    context.roundRect(
      -width / 2,
      -height / 2,
      width,
      height,
      PLATE.round * pixels,
    );
    context.fill();
    context.fillStyle = isDark ? "#fff" : DARK_INK;
  } else if (face === "outline") {
    context.lineJoin = "round";
    context.lineWidth = pixels * 0.2;
    context.strokeStyle = isDark ? "#fff" : DARK_INK;
    context.strokeText(shown, -long / 2, 0);
  } else {
    setShadow(context, text, pixels);
  }
  context.fillText(shown, -long / 2, 0);
};

/** Small and in capitals, over the words. */
const paintOver = (
  context: Context,
  { face, color, over }: ClipText,
  pixels: number,
  alpha: number,
): void => {
  const small = pixels * OVER.size;
  const plate = face === "plate" ? (PLATE.height - 1) / 2 : 0;

  context.globalAlpha = alpha * 0.86;
  context.textAlign = "center";
  context.shadowColor = "rgb(0 0 0 / 0.5)";
  context.shadowBlur = small * 0.5;
  context.fillStyle = color === DARK_INK ? DARK_INK : "#fff";
  context.font = `650 ${small}px ${WORDS_FONT}`;
  context.letterSpacing = `${pixels * OVER.spacing}px`;
  context.fillText(
    (over ?? "").toUpperCase(),
    0,
    -pixels * (0.5 + OVER.gap + plate),
  );
};

const paintText = (context: Context, size: Size, one: ShownText): void => {
  const { text } = one;
  const { alpha, down, scale, letters } = enter(one);

  if (alpha <= 0 || text.words.trim() === "") return;

  context.save();

  const measured = setFont(context, size, text);
  const { pixels } = measured;

  context.globalAlpha = alpha;
  // Written from the left, for letters that come one by one to stay where they are
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.translate(text.x * size.width, text.y * size.height + down * pixels);
  context.scale(scale, scale);
  paintFace(context, text, wordsOf(text).slice(0, letters), measured);
  if (text.over !== null) paintOver(context, text, pixels, alpha);
  context.restore();
};

const shadeOf = (
  shown: readonly ShownText[],
  isThere: (text: ClipText) => boolean,
): number =>
  Math.max(
    0,
    ...shown
      .filter(({ text }) => FACES[text.face].isShaded && isThere(text))
      .map((one) => enter(one).alpha),
  );

/** Writes the words of a clip on its picture. */
export const paintWords = (
  context: Context,
  size: Size,
  shown: readonly ShownText[],
  hasAddress: boolean,
): void => {
  const { width, height } = size;
  const short = Math.min(width, height);
  const below = shadeOf(shown, ({ y }) => y > 1 - NEAR_EDGE);

  context.save();
  shade(
    context,
    size,
    shadeOf(shown, ({ y }) => y < NEAR_EDGE),
    true,
  );
  shade(context, size, Math.max(below, hasAddress ? ADDRESS_SHADE : 0), false);
  for (const one of shown) paintText(context, size, one);
  if (hasAddress) {
    context.textAlign = "center";
    context.shadowColor = "rgb(0 0 0 / 0.45)";
    context.shadowBlur = short * 0.018;
    context.fillStyle = "rgb(255 255 255 / 0.9)";
    context.font = `500 ${short * ADDRESS.size}px ${WORDS_FONT}`;
    context.fillText(ADDRESS_WORDS, width / 2, height - short * ADDRESS.up);
  }
  context.restore();
};
