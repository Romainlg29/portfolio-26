import type { Painter } from "@/consoles";
import type { Tile } from "../tile";

const MARGIN = 8;
const GAP = 4;
const CAP = { most: 20, share: 0.66, padding: 6, text: 0.58 } as const;
const NAME_SIZE = 13;
/** Of the width, for the name. What is left is for its keys. */
const NAME_SHARE = 0.5;
const NONE = "None";

const sizeFor = (
  painter: Painter,
  text: string,
  size: number,
  width: number,
): number => Math.min(size, (size * width) / painter.measure(text, { size }));

/** Keys as they are on a keyboard, from the right end of the box. */
const paintKeys = (
  painter: Painter,
  caps: readonly string[],
  { x, y, width, height }: Tile["box"],
): void => {
  const tall = Math.min(height * CAP.share, CAP.most);
  const natural = { size: tall * CAP.text, isMono: true } as const;
  const widths = caps.map((cap) =>
    Math.max(painter.measure(cap, natural) + CAP.padding * 2, tall),
  );
  const whole = widths.reduce((sum, wide) => sum + wide + GAP, -GAP);
  const scale = Math.min(width / whole, 1);
  const middle = y + height / 2;
  let left = x + width - whole * scale;

  for (const [index, cap] of caps.entries()) {
    const wide = widths[index]! * scale;
    const box = { x: left, y: middle - tall / 2, width: wide, height: tall };

    painter.fillBox(box, "line");
    // The front edge of a key that stands up
    painter.fillBox({ ...box, y: box.y + tall - 2, height: 2 }, "dim");
    painter.text(cap, left + wide / 2, middle - 0.5, {
      size: natural.size * scale,
      isMono: true,
      shade: "bright",
      align: "center",
    });
    left += wide + GAP * scale;
  }
};

/** A command by its name, with the keys that it is on. */
export const paintCaps =
  (caps: readonly string[]): NonNullable<Tile["draw"]> =>
  (painter, { box, text }, isActive) => {
    const inner = box.width - MARGIN * 2;
    const room = inner * NAME_SHARE - GAP;
    const size = Math.min(NAME_SIZE, box.height * 0.6);

    painter.text(text, box.x + MARGIN, box.y + box.height / 2, {
      size: sizeFor(painter, text, size, room),
      shade: isActive ? "bright" : "body",
    });
    if (caps.length === 0) {
      painter.text(NONE, box.x + box.width - MARGIN, box.y + box.height / 2, {
        size: size * 0.9,
        shade: "dim",
        align: "right",
      });

      return;
    }
    paintKeys(painter, caps, {
      ...box,
      x: box.x + MARGIN + inner * NAME_SHARE,
      width: inner * (1 - NAME_SHARE),
    });
  };
