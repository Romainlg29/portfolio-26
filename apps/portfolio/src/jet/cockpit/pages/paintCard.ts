import type { Painter } from "@/consoles";
import type { BoardKey, PictureName } from "@/deck/board";
import { MOST_STARS } from "@/deck/lessons";
import type { Box, Tile } from "../tile";
import { paintPicture } from "./pictures/paintPicture";

type Card = {
  picture: PictureName;
  note: BoardKey["note"];
  level: BoardKey["level"];
  stars?: BoardKey["stars"];
  /** How much larger it is written than on a page */
  scale: number;
};

const NAME_SIZE = 18;
const NOTE_SIZE = 12.5;
const MARGIN = 8;
/** Wider than this for its height, and its picture goes beside its name. */
const WIDE_SHARE = 2.6;
const FOOT = { name: 24, whole: 38 } as const;
/** Lower than this, a picture says less than words do. */
const LEAST_PICTURE = 28;
const BAR = { share: 0.7, height: 5 } as const;
const STAR_RADIUS = 6;
/** A note that would be smaller than this is left out. */
const LEAST_NOTE = 6.4;

type Words = { x: number; y: number; width: number; align: "left" | "center" };

const paintWords = (
  painter: Painter,
  { text }: Tile,
  { note, level, scale }: Card,
  { x, y, width, align }: Words,
): void => {
  const fit = (words: string, size: number): number =>
    Math.min(size, (size * width) / painter.measure(words, { size }));
  const noteSize = note === undefined ? 0 : fit(note, NOTE_SIZE * scale);
  const hasNote = note !== undefined && noteSize >= LEAST_NOTE;
  const isRaised = hasNote || level !== undefined;

  painter.text(text, x, isRaised ? y - 9 * scale : y, {
    size: fit(text, NAME_SIZE * scale),
    shade: "bright",
    align,
  });
  if (level !== undefined) {
    const bar = {
      x: align === "center" ? x - (width * BAR.share) / 2 : x,
      y: y + 7 * scale,
      width: width * BAR.share,
      height: BAR.height * scale,
    };

    painter.fillBox(bar, "line");
    painter.fillBox({ ...bar, width: bar.width * level }, "bright");
  }
  if (hasNote) {
    painter.text(note, x, y + 9 * scale, {
      size: noteSize,
      shade: "body",
      align,
    });
  }
};

const inset = ({ x, y, width, height }: Box, by: number): Box => ({
  x: x + by,
  y: y + by,
  width: width - by * 2,
  height: height - by * 2,
});

/** Under a picture: its name, and more if that leaves the picture its room. */
const footOf = ({ note, level, scale }: Card, height: number): number => {
  const hasMore = note !== undefined || level !== undefined;

  return hasMore && height - FOOT.whole * scale >= LEAST_PICTURE
    ? FOOT.whole * scale
    : FOOT.name * scale;
};

/** In the top right corner, those that are missing dark. */
const paintStars = (
  painter: Painter,
  stars: number,
  { x, y, width }: Box,
  scale: number,
): void => {
  const radius = STAR_RADIUS * scale;

  for (let i = 0; i < MOST_STARS; i += 1) {
    painter.star(
      {
        x: x + width - (MOST_STARS - i - 0.5) * radius * 2.2,
        y: y + radius * 1.3,
      },
      radius,
      i < stars ? "bright" : "line",
    );
  }
};

/** A key as a picture with its name under it, or beside it on a flat one. */
export const paintCard =
  (card: Card): NonNullable<Tile["draw"]> =>
  (painter, tile) => {
    const { picture, scale } = card;
    const box = inset(tile.box, MARGIN * 0.75);

    if (card.stars !== undefined) paintStars(painter, card.stars, box, scale);

    if (box.width > box.height * WIDE_SHARE) {
      const hasMore = card.note !== undefined || card.level !== undefined;
      const room = box.height / (hasMore ? FOOT.whole : FOOT.name);
      const width = Math.min(box.height * 1.6, box.width * 0.36);

      paintPicture(painter, picture, { ...box, width });
      paintWords(
        painter,
        tile,
        { ...card, scale: Math.min(scale, room) },
        {
          x: box.x + width + MARGIN * 1.5,
          y: box.y + box.height / 2,
          width: box.width - width - MARGIN * 1.5,
          align: "left",
        },
      );

      return;
    }

    const foot = footOf(card, box.height);
    const words =
      foot > FOOT.name * scale
        ? card
        : { ...card, note: undefined, level: undefined };

    paintPicture(painter, picture, { ...box, height: box.height - foot });
    paintWords(painter, tile, words, {
      x: box.x + box.width / 2,
      y: box.y + box.height - foot / 2 + 2,
      width: box.width,
      align: "center",
    });
  };
