import { PerspectiveCamera, Raycaster, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useJetSide } from "@/camera";
import { StoreBoard } from "@/headset/StoreBoard";
import { BOARD, cellAt, cellsAt, heightOf } from "@/headset/storeCells";
import { StoreMarks } from "@/headset/StoreMarks";
import { hardpoints, useLoadout } from "@/jet/hardpoints";
import { useLabels } from "@/jet/hardpoints/useLabels";
import { navigate } from "@/router";

const ID = "left-wing-1";
const LEFT = new Vector3(-2.9, -0.19, 1.2);
/** Behind the jet's body, for eyes at its left. */
const RIGHT = new Vector3(2.9, -0.19, 1.2);

const place = { pathname: "/" };

const pen = new Proxy(
  {},
  { get: () => () => ({ width: 100 }), set: () => true },
);

const createEyes = () => {
  const camera = new PerspectiveCamera();

  camera.position.set(-8, -0.2, 1.2);
  camera.lookAt(LEFT);
  camera.updateMatrixWorld();

  return camera;
};

const rayTo = (from: Vector3, to: Vector3) =>
  new Raycaster(from, to.clone().sub(from).normalize());

beforeEach(() => {
  vi.stubGlobal("Path2D", vi.fn());
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => pen }),
  });
  vi.stubGlobal("location", place);
  vi.stubGlobal("history", {
    pushState: (_state: null, _title: string, path: string) => {
      place.pathname = path;
    },
  });
  navigate("/jet");
  useLoadout.setState({ assignment: { [ID]: "aam_long_range" } });
  useLabels.setState({
    choosing: null,
    anchors: [
      { id: ID, at: LEFT },
      { id: "right-wing-1", at: RIGHT },
    ],
  });
});

afterEach(() => {
  useLabels.setState({ choosing: null, anchors: [] });
  navigate("/");
  vi.unstubAllGlobals();
});

describe("the hardpoints' markers in a headset", () => {
  it("names what hangs where a hand points, and gives the choice", () => {
    const marks = new StoreMarks();
    const eyes = createEyes();

    marks.faceTo(eyes);

    const met = marks.meet(rayTo(eyes.position, LEFT));

    expect(met?.item.name).toBe("Left wing 1: Long range missile");
    met?.item.press();
    expect(useLabels.getState().choosing).toBe(ID);
  });

  it("leaves out what the jet hides, and all of them once one has left", () => {
    const marks = new StoreMarks();
    const eyes = createEyes();

    marks.faceTo(eyes);
    expect(marks.count).toBe(1);
    expect(marks.meet(rayTo(eyes.position, new Vector3(-3, 3, 1)))).toBeNull();

    useLabels.setState({ anchors: [] });
    marks.faceTo(eyes);
    expect(marks.visible).toBe(false);
  });

  it("goes under the bay, which is marked as one", () => {
    const at = new Vector3(0, -1, -0.8);
    const marks = new StoreMarks();
    const eyes = createEyes();

    useLabels.setState({ anchors: [{ id: "bay", at }] });
    marks.faceTo(eyes);
    marks.meet(rayTo(eyes.position, at))?.item.press();

    expect(useJetSide.getState().side).toBe("bay");
  });
});

describe("the board to choose a store on in a headset", () => {
  it.each(hardpoints.map(({ id }) => id))("has room for all of %s", (id) => {
    const cells = cellsAt(id);

    expect(heightOf(cells)).toBeLessThanOrEqual(BOARD.height);
    for (const cell of cells) {
      expect(cell.x + cell.width).toBeLessThanOrEqual(BOARD.width);
      // Its middle is its own, so none lies over another
      expect(
        cellAt(cells, cell.x + cell.width / 2, cell.y + cell.height / 2),
      ).toBe(cell);
    }
  });

  it("comes as a hardpoint is pressed, hangs a store and is gone", () => {
    const board = new StoreBoard();
    const eyes = createEyes();

    board.faceTo(eyes);
    expect(board.visible).toBe(false);

    useLabels.getState().choose(ID);
    board.faceTo(eyes);
    board.updateMatrixWorld();
    expect(board.visible).toBe(true);

    const cell = cellsAt(ID).find(({ choice }) => choice === null)!;
    const { width, height } = board.geometry.parameters;
    const at = board.localToWorld(
      new Vector3(
        ((cell.x + cell.width / 2) / BOARD.width - 0.5) * width,
        (0.5 - (cell.y + cell.height / 2) / BOARD.height) * height,
        0,
      ),
    );

    board.meet(rayTo(eyes.position, at))?.item.press();
    expect(useLoadout.getState().assignment[ID]).toBeUndefined();
    board.faceTo(eyes);
    expect(board.visible).toBe(false);
  });
});
