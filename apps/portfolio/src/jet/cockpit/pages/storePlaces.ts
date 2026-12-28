import type { Painter } from "@/consoles";
import {
  describeAt,
  type HardpointId,
  hardpointOf,
  hardpoints,
  type LoadId,
  loadOf,
  useLoadout,
} from "../../hardpoints";
import type { Box, Tile } from "../tile";
import { useCockpit } from "../useCockpit";
import { jet } from "./pictures/marks";
import { paintStores } from "./pictures/loads";

/** The jet from above, nose up. Its nose and its tail are out of the picture. */
const PLAN: Box = { x: 20, y: 46, width: 312, height: 152 };
const JET = { x: 176, y: 116, length: 340 } as const;
/** Wider than it is, for two places to have room under each wing. */
const STRETCH = 1.3;
const PLACE = { width: 40, height: 66 } as const;

/** Each place's left and top, where it is on the jet. */
const PLACES: Readonly<Record<HardpointId, readonly [number, number]>> = {
  "left-wing-2": [22, 130],
  "left-wing-1": [66, 104],
  "bay-3": [112, 52],
  "bay-2": [156, 52],
  "bay-1": [200, 52],
  "bay-6": [112, 122],
  "bay-5": [156, 122],
  "bay-4": [200, 122],
  "right-wing-1": [246, 104],
  "right-wing-2": [290, 130],
};

export const kindsOf = (load: LoadId) => {
  const { kind, count } = loadOf(load);

  return Array.from({ length: count }, () => kind);
};

const drawPlace =
  (load: LoadId | undefined): NonNullable<Tile["draw"]> =>
  (painter, { box, isOn }, isActive) => {
    const inner = { x: box.x + 3, y: box.y + 3, width: box.width - 6 };

    if (load === undefined) {
      painter.text("+", box.x + box.width / 2, box.y + box.height / 2, {
        size: 20,
        shade: isActive || isOn ? "bright" : "dim",
        align: "center",
      });

      return;
    }
    paintStores(
      painter,
      kindsOf(load),
      { ...inner, height: box.height - 6 },
      isActive || isOn ? "bright" : "body",
    );
  };

/** Every place on the jet, with what hangs there. */
export const placeTiles = (): readonly Tile[] =>
  hardpoints.map(({ id, name }) => {
    const { assignment } = useLoadout.getState();
    const { hardpoint } = useCockpit.getState();
    const [x, y] = PLACES[id];
    const isChosen = id === hardpoint;

    return {
      id,
      spoken: `${name}, ${describeAt(assignment, id)}${isChosen ? ", chosen" : ""}`,
      box: { x, y, ...PLACE },
      text: hardpointOf(id).name,
      value: null,
      isOn: isChosen,
      look: "card",
      draw: drawPlace(assignment[id]),
      activate: () => useCockpit.setState({ hardpoint: isChosen ? null : id }),
    };
  });

export const paintPlan = (painter: Painter): void => {
  const { context } = painter;

  painter.scrolled(PLAN, 0, () => {
    context.translate(JET.x, JET.y);
    context.scale(STRETCH, 1);
    jet(painter, {
      x: 0,
      y: 0,
      length: JET.length,
      degrees: 0,
      shade: "line",
    });
  });
};
