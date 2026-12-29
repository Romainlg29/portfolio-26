import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board } from "@/deck/board";
import { fightControllers, fightHints } from "@/deck/controllers";
import { pressBoard } from "@/deck/useDeck";
import { isWornPressAsked, shutWornKeys } from "@/deck/wornKeys";
import { sections } from "@/dogfight/board/commandRows";
import { pressKey } from "@/dogfight/board/pressKey";
import { readBoard, toBoard } from "@/dogfight/board/readBoard";
import { openPage } from "@/dogfight/board/useBoard";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import {
  defaultWornBindings,
  isFlyable,
  canShare,
  canSwap,
  share,
  swap,
  takeOff,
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

const lower = { button: "right-lower", way: "tap" } as const;
const upper = { button: "right-upper", way: "tap" } as const;

describe("an action that is put on a button", () => {
  it("is done beside what was there, and nowhere else", () => {
    const put = share(defaultWornBindings, lower, "lock");

    expect(put["right-lower"].tap).toEqual(["nextArm", "lock"]);
    expect(put["right-upper"].tap).toEqual([]);
    // Two are the most
    expect(share(put, lower, "launch")).toBe(put);
  });

  it("changes places with what was there, if that is asked", () => {
    const put = swap(defaultWornBindings, upper, "nextArm");

    expect(put["right-upper"].tap).toEqual(["nextArm"]);
    expect(put["right-lower"].tap).toEqual(["lock"]);
  });

  it("loses nothing where two change places with two", () => {
    const both = share(
      share(defaultWornBindings, lower, "launch"),
      upper,
      "nearestTarget",
    );
    const put = swap(both, upper, "nextArm");

    expect(put["right-upper"].tap).toEqual(["nextArm", "launch"]);
    expect(put["right-lower"].tap).toEqual(["lock", "nearestTarget"]);
  });

  it("has the gun take a whole button, and give its own", () => {
    const put = swap(defaultWornBindings, lower, "fire");

    expect(put["right-lower"]).toEqual({ tap: ["fire"], held: [] });
    expect(put["right-trigger"]).toEqual({
      tap: ["nextArm"],
      held: ["showMissile"],
    });
  });

  it("has the gun share a tap, and what that button was held for move", () => {
    const put = share(defaultWornBindings, lower, "fire");

    expect(put["right-lower"]).toEqual({ tap: ["nextArm", "fire"], held: [] });
    expect(put["right-trigger"]).toEqual({ tap: [], held: ["showMissile"] });
  });
});

describe("whatever is put on the buttons", () => {
  it("never leaves the jet without its gun, whatever is asked", () => {
    const changes = wornPresses.flatMap((press) =>
      wornActionIds.flatMap((action) => [
        (from: WornBindings) => share(from, press, action),
        (from: WornBindings) => swap(from, press, action),
        (from: WornBindings) => takeOff(from, action),
      ]),
    );
    const isWhole = (bindings: WornBindings): boolean =>
      isFlyable(bindings) &&
      wornPresses.every(({ button, way }) => bindings[button][way].length <= 2);

    for (const first of changes) {
      const once = first(defaultWornBindings);

      expect(isWhole(once)).toBe(true);
      expect(changes.every((second) => isWhole(second(once)))).toBe(true);
    }
  });

  it("is where it was put, each time that it can be", () => {
    for (const press of wornPresses) {
      for (const action of wornActionIds) {
        for (const [can, put] of [
          [canShare, share],
          [canSwap, swap],
        ] as const) {
          if (!can(defaultWornBindings, press, action)) continue;

          const { button, way } = press;

          expect(
            put(defaultWornBindings, press, action)[button][way],
          ).toContain(action);
        }
      }
    }
  });
});

describe("the buttons that are kept", () => {
  const keep = (kept: unknown): WornBindings =>
    parseControls(JSON.stringify({ worn: kept })).worn;

  it("are read again, and those that are spoilt are as at first", () => {
    const swapped = share(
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

    expect(keep(older)["left-stick"].tap).toEqual(["pickOnScreen"]);
    expect(keep(older)["left-upper"].tap).toEqual(["nightView"]);
    // Chosen since, it is kept
    expect(
      keep({ "left-stick": older["left-stick"] })["left-stick"].tap,
    ).toEqual(["centerLook"]);
  });

  it("are all as at first if none of them fires", () => {
    expect(keep({ "right-trigger": { tap: "lock", held: null } })).toEqual(
      defaultWornBindings,
    );
  });

  it("stay as they are when the keyboard's are reset", () => {
    useControls
      .getState()
      .swapWorn({ button: "left-upper", way: "held" }, "nightView");
    useControls.getState().bind("fire", "KeyP", 0);
    useControls.getState().reset();
    expect(worn()["left-upper"].held).toEqual(["nightView"]);
    useControls.getState().bind("fire", "KeyP", 0);
    useControls.getState().resetWorn();
    expect(worn()).toEqual(defaultWornBindings);
    expect(useControls.getState().bindings.fire).toEqual(["KeyP"]);
    useControls.getState().reset();
  });
});

describe("the page that changes them", () => {
  const shown = (): readonly string[] =>
    read().groups.flatMap(({ keys }) => keys.map(({ id }) => id));

  it("asks what becomes of a button that does something already", () => {
    openPage("keys");
    press("worn-open");
    press("worn-action-lock");
    expect(isWornPressAsked()).toBe(true);
    press("worn-press-right-lower-tap");
    expect(isWornPressAsked()).toBe(false);
    expect(shown()).toEqual(["worn-share", "worn-swap"]);
    press("worn-share");
    expect(worn()["right-lower"].tap).toEqual(["nextArm", "lock"]);
    expect(read().lines).toEqual([
      "Right A: Gun, radar, heat + Lock, or drop it.",
    ]);

    press("worn-action-nextTarget");
    press("worn-hand-left");
    press("worn-press-left-upper-tap");
    press("worn-swap");
    expect(read().lines).toEqual([
      "Left Y: Next target. Right B, held: Radar.",
    ]);
    press("worn-reset");
    expect(worn()).toEqual(defaultWornBindings);
  });

  it("puts it at once on one that is free, and takes it off", () => {
    openPage("keys");
    press("worn-open");
    press("worn-action-lock");
    press("worn-off");
    expect(worn()["right-upper"].tap).toEqual([]);
    press("worn-action-launch");
    press("worn-press-right-upper-tap");
    expect(worn()["right-upper"].tap).toEqual(["launch"]);
  });

  it("has nothing held for on the gun's button, and says why", () => {
    openPage("keys");
    press("worn-open");
    press("worn-action-lock");
    press("worn-press-right-trigger-held");
    expect(read().lines[0]).toContain("fires the gun");
    expect(isWornPressAsked()).toBe(true);
    expect(worn()).toEqual(defaultWornBindings);
  });
});

describe("what the buttons do", () => {
  it("is told of on the cards, on the menu and in the lessons", () => {
    const { shareWorn, takeOffWorn } = useControls.getState();

    expect(nameControl("chaff", "headset")).toBe("Left grip + trigger, held");
    shareWorn({ button: "right-stick", way: "tap" }, "releaseChaff");
    takeOffWorn("releaseDecoy");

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
  it("have room for each action, each button, and what is asked", () => {
    openPage("keys");
    press("worn-open");
    for (const kind of ["fighting", "flying"]) {
      press(`worn-kind-${kind}`);
      expectToFit(read(), WORN_ROOM);
    }
    for (const action of wornActionIds) {
      for (const { button, way } of wornPresses) {
        press(`worn-action-${action}`);
        press(`worn-hand-${button.split("-")[0]}`);
        expectToFit(read(), WORN_ROOM);
        press(`worn-press-${button}-${way}`);
        expectToFit(read(), WORN_ROOM);
        press("worn-cancel");
        press("worn-cancel");
      }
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
        .shareWorn({ button, way: index < 2 ? "tap" : "held" }, action);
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
    pressBoard("worn-kind-flying");
    pressBoard("worn-action-nightView");
    pressBoard("worn-hand-left");
    pressBoard("worn-press-left-lower-held");
    expect(ids()).toContain("worn-share");
    pressBoard("worn-share");
    expect(worn()["left-lower"].held).toEqual(["toggleLimiter", "nightView"]);
    pressBoard("worn-shut");
    expect(ids()).toContain("controllers-flying");
    pressBoard("controllers-shut");
  });
});
