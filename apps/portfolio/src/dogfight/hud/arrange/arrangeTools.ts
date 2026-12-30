import type { GlassGroup, GlassKey } from "@/headset/glassKeys";
import type { ShapeName } from "@/shell/shapes";
import { type ArrangeKey, keysOf, SUBJECT_NAMES } from "./arrangeKeys";
import { arrangementOf, placeNow } from "./changeDisplay";
import { isItem, stopArranging, type Subject } from "./useArranging";

/** How each key is drawn. Its name is said beside the hand. */
const ICONS: Readonly<Record<string, ShapeName>> = {
  "spread-1": "less",
  spread1: "greater",
  "text-1": "less",
  text1: "greater",
  "down-1": "up",
  down1: "down",
  "aimDegrees-1": "up",
  aimDegrees1: "down",
  smaller: "less",
  bigger: "greater",
  stay: "pin",
  putAway: "close",
  putBack: "putBack",
};

const DONE: GlassKey = {
  id: "done",
  name: "Done",
  words: "Done",
  isMain: true,
  press: stopArranging,
};

const percent = (share: number): string => `${Math.round(share * 100)}%`;

const iconOf = ({ id, name }: ArrangeKey): ShapeName => {
  // It shows what it is now, as the pin does
  if (id === "hide") return name === "Hide" ? "show" : "hide";

  return ICONS[id] ?? "more";
};

const drawn = (key: ArrangeKey): GlassKey => ({
  ...key,
  icon: iconOf(key),
  isOn: key.id === "stay" && key.name === "Follow my head",
});

/** Two keys with what they turn down and up between them. */
const stepper = (
  keys: readonly ArrangeKey[],
  ids: readonly [string, string],
  label: string,
  value?: string,
): GlassGroup => {
  const [less, more] = ids.map((id) => keys.find((key) => key.id === id));

  if (!less || !more) return [];

  return [drawn(less), { label, value }, drawn(more)];
};

const others = (
  keys: readonly ArrangeKey[],
  ids: readonly string[],
): GlassGroup =>
  keys.filter(({ id }) => ids.includes(id)).map((key) => drawn(key));

/** What there is to do with all of the display, on the bar that is always there. */
export const wholeTools = (): readonly GlassGroup[] => {
  const keys = keysOf("all");
  const { spread, text } = arrangementOf();

  return [
    stepper(keys, ["spread-1", "spread1"], "Width", percent(spread)),
    stepper(keys, ["text-1", "text1"], "Text", percent(text)),
    stepper(keys, ["down-1", "down1"], "Height"),
    [...others(keys, ["putBack"]), DONE],
  ];
};

/** And with what is chosen, on a bar under it. */
export const toolsOf = (subject: Subject): readonly GlassGroup[] => {
  if (subject === "all") return [];

  const keys = keysOf(subject);
  const name = SUBJECT_NAMES[subject];

  if (subject === "circle") {
    const { aimDegrees } = arrangementOf();

    return [
      stepper(
        keys,
        ["aimDegrees-1", "aimDegrees1"],
        name,
        `${Math.round(-aimDegrees)}°`,
      ),
    ];
  }

  const rest = others(keys, ["stay", "hide", "putAway", "putBack"]);

  return isItem(subject)
    ? [
        stepper(
          keys,
          ["smaller", "bigger"],
          name,
          percent(placeNow(subject).size),
        ),
        rest,
      ]
    : [[{ label: name }, ...rest]];
};
