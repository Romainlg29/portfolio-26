import type { Painter } from "@/consoles";
import {
  describeAt,
  type HardpointId,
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
const PLAN: Box = { x: 20, y: 46, width: 680, height: 152 };
const JET = { x: 360, y: 112, length: 350 } as const;
/** Wider than it is, for two places to have room under each wing. */
const STRETCH = 2.5;
const PLACE = { width: 62, height: 71 } as const;

/** Each place's left and top, where it is on the jet. */
const PLACES: Readonly<Record<HardpointId, readonly [number, number]>> = {
  "left-wing-2": [96, 126],
  "left-wing-1": [172, 114],
  "bay-3": [261, 49],
  "bay-2": [329, 49],
  "bay-1": [397, 49],
  "bay-6": [261, 126],
  "bay-5": [329, 126],
  "bay-4": [397, 126],
  "right-wing-1": [486, 114],
  "right-wing-2": [562, 126],
};
const EMPTY: Box = { x: 20, y: 48, width: 100, height: 27 };

export const kindsOf = (load: LoadId) => {
  const { kind, count } = loadOf(load);

  return Array.from({ length: count }, () => kind);
};

const drawPlace =
  (load: LoadId | undefined): NonNullable<Tile["draw"]> =>
  (painter, { box }, isActive) => {
    const inner = { x: box.x + 3, y: box.y + 3, width: box.width - 6 };

    if (load === undefined) {
      painter.text("+", box.x + box.width / 2, box.y + box.height / 2, {
        size: 20,
        shade: isActive ? "bright" : "dim",
        align: "center",
      });

      return;
    }
    paintStores(
      painter,
      kindsOf(load),
      { ...inner, height: box.height - 6 },
      isActive ? "bright" : "body",
    );
  };

/** Every place on the jet, with what hangs there. */
export const placeTiles = (): readonly Tile[] => {
  const { assignment, load } = useLoadout.getState();

  return [
    ...hardpoints.map(({ id, name }): Tile => {
      const [x, y] = PLACES[id];

      return {
        id,
        spoken: `${name}, ${describeAt(assignment, id)}: change`,
        box: { x, y, ...PLACE },
        text: name,
        value: null,
        isOn: false,
        look: "card",
        draw: drawPlace(assignment[id]),
        activate: () => useCockpit.setState({ hardpoint: id }),
      };
    }),
    {
      id: "empty-all",
      spoken: "Take everything off the jet",
      box: EMPTY,
      text: "EMPTY ALL",
      value: null,
      isOn: false,
      activate: () => load("empty"),
    },
  ];
};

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
