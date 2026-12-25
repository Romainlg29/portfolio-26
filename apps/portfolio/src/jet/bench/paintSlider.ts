import { MathUtils } from "three";
import type { Painter, Slide } from "@/consoles";
import type { Slider } from "./benchControls";

const TRACK_HEIGHT = 14;
const LABEL_SIZE = 23;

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
    from: box.x + 6,
    to: box.x + box.width - 6,
    moveTo: (share) => goTo(MathUtils.lerp(minimum, maximum, share)),
    step: (direction) => goTo(read() + direction * step),
  };
};

/** Where the afterburner begins, over the track: its line and its name. */
const paintDetent = (
  painter: Painter,
  { label }: { label: string },
  x: number,
  top: number,
): void => {
  painter.stroke([x, top - 6, x, top + TRACK_HEIGHT + 6], "bright", 2);
  painter.text(label, x - 8, top + TRACK_HEIGHT + 14, {
    size: 18,
    shade: "dim",
    align: "right",
    tracking: 1,
  });
};

/** Draws a slider: its name, what it is at, its track and its thumb. */
export const paintSlider = (painter: Painter, slider: Slider): void => {
  const { id, label, box, minimum, detent, read, write, rest } = slider;
  const isActive = painter.isActive(id);
  const slide = slideOf(slider);
  const value = read();
  const top = box.y + 34;
  const at = placeOf(slider, slide, value);
  const from = placeOf(slider, slide, Math.max(minimum, 0));
  const track = {
    x: slide.from,
    y: top,
    width: slide.to - slide.from,
    height: TRACK_HEIGHT,
  };
  const shade = isActive ? "bright" : "body";

  if (isActive) {
    painter.fillBox(box, "faint");
    painter.outline(box, "bright");
  }
  painter.text(label, slide.from, box.y + 16, { size: LABEL_SIZE, shade });
  painter.text(slider.describe(value), slide.to, box.y + 16, {
    size: LABEL_SIZE,
    shade: "bright",
    align: "right",
    isMono: true,
  });
  painter.fillBox(track, "faint");
  painter.fillBox(
    { ...track, x: Math.min(from, at), width: Math.abs(at - from) },
    shade,
  );
  painter.outline(track, isActive ? "bright" : "dim");
  painter.stroke([from, top - 3, from, top + TRACK_HEIGHT + 3], "dim");
  if (detent) {
    paintDetent(painter, detent, placeOf(slider, slide, detent.at), top);
  }
  painter.fillBox(
    { x: at - 5, y: top - 7, width: 10, height: TRACK_HEIGHT + 14 },
    "bright",
  );
  painter.press(id, box, () => write(rest), slide);
};
