import { MathUtils } from "three";
import type { Painter, Slide } from "@/consoles";
import type { Slider } from "./benchControls";
import { INSET, percent, TEXT } from "./benchLayout";
import { paintActive } from "./paintControl";

const TRACK_HEIGHT = 10;

/** Where a value is on a track, in the screen's units. */
const placeOf = (
  { minimum, maximum }: Slider,
  { from, to }: Pick<Slide, "from" | "to">,
  value: number,
): number =>
  MathUtils.mapLinear(
    MathUtils.clamp(value, minimum, maximum),
    minimum,
    maximum,
    from,
    to,
  );

/** What a drag or a key does to a slider: by its steps, and never past its ends. */
export const slideOf = (slider: Slider): Slide => {
  const { box, minimum, maximum, step, read, write } = slider;
  const goTo = (value: number): void => {
    // A hundredth is finer than it shows, and leaves no 0.30000000000000004
    const rounded = Math.round(value * 100) / 100;

    write(MathUtils.clamp(rounded, minimum, maximum));
  };

  return {
    from: box.x + INSET,
    to: box.x + box.width - INSET,
    moveTo: (share) => goTo(MathUtils.lerp(minimum, maximum, share)),
    step: (direction) => goTo(read() + direction * step),
  };
};

/** Where something begins: a line over the track, and its name, lit past it. */
const paintDetent = (
  painter: Painter,
  { label, isPast }: { label: string; isPast: boolean },
  x: number,
  top: number,
): void => {
  painter.stroke([x, top - 5, x, top + TRACK_HEIGHT + 5], "body", 2);
  painter.text(label, x, top + TRACK_HEIGHT + 19, {
    size: TEXT.small,
    shade: isPast ? "bright" : "dim",
    align: "right",
  });
};

/** Draws a slider: its name, what it is at, its track and its thumb. */
export const paintSlider = (painter: Painter, slider: Slider): void => {
  const { id, label, box, minimum, detent, read, write, rest } = slider;
  const isActive = painter.isActive(id);
  const slide = slideOf(slider);
  const value = read();
  const top = box.y + 38;
  const at = placeOf(slider, slide, value);
  const from = placeOf(slider, slide, Math.max(minimum, 0));
  const track = {
    x: slide.from,
    y: top,
    width: slide.to - slide.from,
    height: TRACK_HEIGHT,
  };
  const words = {
    size: TEXT.body,
    shade: isActive ? "bright" : "body",
  } as const;

  if (isActive) paintActive(painter, box);
  painter.text(label, slide.from, box.y + 18, words);
  painter.text(percent(value), slide.to, box.y + 18, {
    ...words,
    align: "right",
    isMono: true,
  });
  painter.fillBox(track, isActive ? "dim" : "line");
  painter.fillBox(
    { ...track, x: Math.min(from, at), width: Math.abs(at - from) },
    "body",
  );
  if (detent) {
    paintDetent(
      painter,
      { label: detent.label, isPast: value > detent.at },
      placeOf(slider, slide, detent.at),
      top,
    );
  }
  painter.fillBox(
    { x: at - 5, y: top - 8, width: 10, height: TRACK_HEIGHT + 16 },
    "bright",
  );
  painter.press(id, box, () => write(rest), slide);
};
