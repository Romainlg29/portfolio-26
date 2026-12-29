import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board } from "@/deck/board";
import { fightControllers, fightHints } from "@/deck/controllers";
import { pressBoard } from "@/deck/useDeck";
import { shutWornKeys } from "@/deck/wornKeys";
import { sections } from "@/dogfight/board/commandRows";
import { pressKey } from "@/dogfight/board/pressKey";
import { readBoard, toBoard } from "@/dogfight/board/readBoard";
import { openPage } from "@/dogfight/board/useBoard";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import {
  defaultWornBindings,
  isFlyable,
  putOn,
  wornActionIds,
  type WornBindings,
  wornPresses,
} from "@/dogfight/input/wornBindings";
import { parseControls, useControls } from "@/dogfight/input/useControls";
import { nameControl } from "@/dogfight/school/controlNames";
import { useVr } from "@/dogfight/vr/useVr";
import { useHeadset } from "@/headset/useHeadset";
import { WORN_ROOM } from "@/jet/cockpit/pages/boardLayout";
import { dogfightPage } from "@/jet/cockpit/pages/dogfight";
import { expectToFit } from "./expectToFit";

const dogfight = {} as Dogfight;
const read = (): Board =>
  toBoard(
    readBoard({
      dogfight,
      isCompact: false,
      isSideways: false,
      isWorn: true,
      layout: null,
    }),
  );
const press = (id: string): void => pressKey(dogfight, id);
const worn = (): WornBindings => useControls.getState().worn;

beforeEach(() => {
  vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  // A key of the menu is only there for who wears a headset
  useVr.setState({ isOpen: true });
});
afterEach(() => {
  useControls.getState().resetWorn();
  useVr.setState(useVr.getInitialState());
  useHeadset.setState(useHeadset.getInitialState());
  shutWornKeys();
  vi.unstubAllGlobals();
});

describe("an action that is put on a button", () => {
  it("changes places with what was there", () => {
    const put = putOn(
      defaultWornBindings,
      { button: "right-upper", way: "tap" },
      "nextArm",
    );

    expect(put["right-upper"].tap).toBe("nextArm");
    expect(put["right-lower"].tap).toBe("lock");
  });

  it("has the gun take a whole button, and give its own", () => {
    const put = putOn(
      defaultWornBindings,
      { button: "right-lower", way: "tap" },
      "fire",
    );

    expect(put["right-lower"]).toEqual({ tap: "fire", held: null });
    expect(put["right-trigger"]).toEqual({
      tap: "nextArm",
      held: "showMissile",
    });
  });

  it("never leaves the jet without its gun, whatever is asked", () => {
    for (const first of wornPresses) {
      for (const action of [...wornActionIds, null]) {
        const once = putOn(defaultWornBindings, first, action);

        expect(isFlyable(once)).toBe(true);
        for (const second of wornPresses) {
          for (const other of ["fire", "lock", "launch", null] as const) {
            expect(isFlyable(putOn(once, second, other))).toBe(true);
          }
        }
      }
    }
  });

  it("is where it was put, each time that it can be", () => {
    for (const { button, way } of wornPresses) {
      if (button === "right-trigger") continue;
      for (const action of wornActionIds) {
        if (action === "fire" && way === "held") continue;

        const put = putOn(defaultWornBindings, { button, way }, action);

        expect(put[button][way]).toBe(action);
      }
    }
  });
});

describe("the buttons that are kept", () => {
  const keep = (kept: unknown): WornBindings =>
    parseControls(JSON.stringify({ worn: kept })).worn;

  it("are read again, and those that are spoilt are as at first", () => {
    const swapped = putOn(
      defaultWornBindings,
      { button: "right-upper", way: "tap" },
      "nextArm",
    );

    expect(keep(swapped)).toEqual(swapped);
    expect(keep({ ...swapped, "left-stick": { tap: "explode" } })).toEqual(
      swapped,
    );
    expect(parseControls(null).worn).toEqual(defaultWornBindings);
  });

  it("have the cursor's press where an older page kept them all", () => {
    const older = {
      ...defaultWornBindings,
      "left-stick": { tap: "centerLook", held: "helmetMarks" },
      "left-upper": { tap: "nightView", held: null },
    } as const;

    expect(keep(older)["left-stick"].tap).toBe("pickOnScreen");
    expect(keep(older)["left-upper"].tap).toBe("nightView");
    // Chosen since, it is kept
    expect(keep({ "left-stick": older["left-stick"] })["left-stick"].tap).toBe(
      "centerLook",
    );
  });

  it("are all as at first if none of them fires", () => {
    expect(keep({ "right-trigger": { tap: "lock", held: null } })).toEqual(
      defaultWornBindings,
    );
  });

  it("stay as they are when the keyboard's are reset", () => {
    useControls
      .getState()
      .bindWorn({ button: "left-upper", way: "held" }, "nightView");
    useControls.getState().bind("fire", "KeyP", 0);
    useControls.getState().reset();
    expect(worn()["left-upper"].held).toBe("nightView");
    useControls.getState().bind("fire", "KeyP", 0);
    useControls.getState().resetWorn();
    expect(worn()).toEqual(defaultWornBindings);
    expect(useControls.getState().bindings.fire).toEqual(["KeyP"]);
    useControls.getState().reset();
  });
});

describe("the page that changes them", () => {
  it("puts an action on a button, says so, and goes back to the first", () => {
    openPage("keys");
    press("worn-open");
    press("worn-press-right-lower-tap");
    expect(read().title).toBe("Right A");
    press("worn-put-lock");
    expect(worn()["right-lower"].tap).toBe("lock");
    expect(read().lines).toEqual([
      "Right A: Lock, or drop it. Right B: Gun, radar, heat.",
    ]);
    press("worn-reset");
    expect(worn()).toEqual(defaultWornBindings);
  });

  it("is told of on the cards, on the menu and in the lessons", () => {
    const { bindWorn } = useControls.getState();

    expect(nameControl("chaff", "headset")).toBe("Left grip + trigger, held");
    bindWorn({ button: "right-stick", way: "tap" }, "releaseChaff");
    bindWorn({ button: "left-trigger", way: "tap" }, null);

    expect(nameControl("chaff", "headset")).toBe("Right stick pressed");
    expect(nameControl("flares", "headset")).toBe("no button yet");
    expect(fightHints("right")).toContainEqual({
      name: "Chaff",
      value: "Stick pressed",
    });
    expect(fightControllers("fighting")).toContainEqual({
      name: "Chaff",
      value: "Right stick pressed",
    });
  });
});

describe("the pages of a headset's buttons", () => {
  it("have room for each button, and for each choice", () => {
    for (const { button, way } of wornPresses) {
      openPage("keys");
      press("worn-open");
      press(`worn-hand-${button.split("-")[0]}`);
      expectToFit(read(), WORN_ROOM);
      press(`worn-press-${button}-${way}`);
      expectToFit(read(), WORN_ROOM);
    }
  });

  it("have room for all that the buttons can do", () => {
    // As many of the fight's as there are, all on buttons at once
    for (const [index, action] of (
      ["launch", "nearestTarget", "putOutFire", "openMenu"] as const
    ).entries()) {
      const button = (["left-stick", "left-lower"] as const)[index % 2]!;

      useControls
        .getState()
        .bindWorn({ button, way: index < 2 ? "tap" : "held" }, action);
    }
    for (const section of sections) {
      openPage("keys");
      press(`section-${section}`);
      expectToFit(read(), WORN_ROOM);
    }
  });

  it("are in the hangar too, and change the same buttons", () => {
    const ids = (): readonly string[] =>
      dogfightPage.tiles().map(({ id }) => id);

    useHeadset.setState({ isOpen: true });
    pressBoard("tab-keys");
    pressBoard("worn-open");
    pressBoard("worn-hand-left");
    pressBoard("worn-press-left-lower-held");
    expect(ids()).toContain("worn-put-nightView");
    pressBoard("worn-put-nightView");
    expect(worn()["left-lower"].held).toBe("nightView");
    pressBoard("worn-shut");
    expect(ids()).toContain("controllers-flying");
    pressBoard("controllers-shut");
  });
});
