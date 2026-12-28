import {
  Box3,
  Object3D,
  PerspectiveCamera,
  Vector3,
  WebGPUCoordinateSystem,
} from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useLook } from "@/camera/look";
import { hold, isCovered, letGo, press, turnTo } from "@/jet/cockpit/actions";
import { controlNamed, controls, guardOver } from "@/jet/cockpit/controls";
import { describeControl, poseOf } from "@/jet/cockpit/controlPose";
import { wideScreenTiles } from "@/jet/cockpit/paintWideScreen";
import { boxOnScreen, pickNear, pickUnder } from "@/jet/cockpit/pickControl";
import { isOn, PAGES, showPage, useCockpit } from "@/jet/cockpit/useCockpit";
import { useLoadout } from "@/jet/hardpoints";
import { useWeightOnWheels } from "@/jet/sensors";
import { flight, useJetSettings } from "@/jet/settings";

const first = useCockpit.getState();

beforeEach(() => {
  useCockpit.setState(first, true);
});

describe("the guarded switches", () => {
  it("arm only once the guard is up, and are safe again when it falls", () => {
    expect(isCovered("master-arm")).toBe(true);
    press("arm-guard");
    expect(isCovered("master-arm")).toBe(false);
    press("master-arm");
    expect(isOn("master-arm")).toBe(true);
    press("arm-guard");
    expect(isOn("master-arm")).toBe(false);
  });

  it("lift their own guard for the keyboard, which has no other way", () => {
    press("fuel-dump");
    expect(isOn(guardOver("fuel-dump")!)).toBe(true);
    expect(isOn("fuel-dump")).toBe(true);
  });
});

describe("the controls", () => {
  it("each say something or move something when pressed", () => {
    vi.useFakeTimers();
    for (const { id, kind } of controls) {
      // These move the flight, and only when they are dragged or held
      if (["stick", "throttle", "pedal"].includes(kind)) continue;

      const before = { ...useCockpit.getState() };

      press(id);
      expect(useCockpit.getState(), id).not.toEqual(before);
    }
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it("open the canopy by its handle, which stays with it", () => {
    const limits = { min: 0, max: 60 };
    const wasOpen = useJetSettings.getState().isCanopyOpen;

    press("canopy");
    expect(useJetSettings.getState().isCanopyOpen).toBe(!wasOpen);
    expect(poseOf(controlNamed("canopy"), limits)).toBe(wasOpen ? 0 : 60);
  });

  it("have the gear's lever stand where the wheels are", () => {
    const limits = { min: 0, max: 40 };
    const gear = controlNamed("gear");

    expect(poseOf(gear, limits)).toBe(0);
    expect(describeControl(gear)).toBe("Down");
    useWeightOnWheels.setState({ isOnWheels: false });
    expect(poseOf(gear, limits)).toBe(40);
    expect(describeControl(gear)).toBe("Up");
    useWeightOnWheels.setState({ isOnWheels: true });
  });

  it("keep the stick and the throttle within their stops", () => {
    hold({ roll: 4, pitch: -3 });
    expect(flight.values.roll).toBe(1);
    expect(flight.values.pitch).toBe(-1);
    turnTo(controlNamed("throttle"), 1.7);
    expect(flight.values.throttle).toBe(1.1);
    letGo();
    expect(useCockpit.getState().isLetGo).toBe(true);
  });
});

describe("the wide screen", () => {
  it.each(PAGES)("has tiles on %s that do not lie over each other", (page) => {
    showPage(page);

    const tiles = wideScreenTiles(null);

    for (const [index, { id, box }] of tiles.entries()) {
      expect(box.x, id).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, id).toBeLessThanOrEqual(720);
      expect(box.y + box.height, id).toBeLessThanOrEqual(222);

      for (const other of tiles.slice(index + 1)) {
        const isApart =
          box.x + box.width <= other.box.x ||
          other.box.x + other.box.width <= box.x ||
          box.y + box.height <= other.box.y ||
          other.box.y + other.box.height <= box.y;

        expect(isApart, `${id} and ${other.id}`).toBe(true);
      }
    }
    expect(new Set(tiles.map(({ id }) => id)).size).toBe(tiles.length);
  });

  it("leads from its first page to each other one, and back", () => {
    const tileOf = (id: string) =>
      wideScreenTiles(null).find((tile) => tile.id === id);

    for (const page of PAGES.filter((known) => known !== "home")) {
      showPage("home");
      // Those of one kind are beside each other, behind one card
      (tileOf(`page-${page}`) ?? tileOf("page-tactical"))!.activate();
      if (useCockpit.getState().page !== page) {
        tileOf(`page-${page}`)!.activate();
      }
      expect(useCockpit.getState()).toMatchObject({ page, isReading: true });

      (tileOf("page-home") ?? tileOf("leave-menu"))!.activate();
      expect(useCockpit.getState()).toMatchObject({
        page: "home",
        isReading: false,
      });
    }
  });

  it("is not leaned in to where a switch has opened a page", () => {
    showPage("home");
    showPage("radar");
    expect(useCockpit.getState().isReading).toBe(false);
  });

  it("hangs a store on the hardpoint chosen", () => {
    showPage("stores");
    wideScreenTiles(null)
      .find(({ id }) => id === "left-wing-2")!
      .activate();
    wideScreenTiles(null)
      .find(({ id }) => id === "store-fuel_tank")!
      .activate();

    expect(useLoadout.getState().assignment["left-wing-2"]).toBe("fuel_tank");
    // The jet is shown again
    expect(useCockpit.getState().hardpoint).toBeNull();
  });
});

describe("a page of two steps", () => {
  it("goes back by a step before it goes back to the first page", () => {
    const press = (name: string) =>
      wideScreenTiles(null)
        .find(({ id }) => id === name)!
        .activate();

    for (const [page, choice, step] of [
      ["stores", "bay-1", "store-none"],
      ["checklist", "by-hand", "where"],
    ] as const) {
      showPage(page);
      press(choice);
      expect(wideScreenTiles(null).map(({ id }) => id)).toContain(step);
      press("step-back");
      expect(useCockpit.getState().page).toBe(page);
      expect(wideScreenTiles(null).map(({ id }) => id)).toContain(choice);
      press("page-home");
      expect(useCockpit.getState().page).toBe("home");
    }
  });
});

describe("picking a control", () => {
  const camera = new PerspectiveCamera(60, 1, 0.05, 10);

  camera.updateMatrixWorld();

  it("measures a box of the scene in the window", () => {
    const node = new Object3D();

    node.position.set(0, 0, -2);
    node.updateMatrixWorld();

    const box = new Box3(new Vector3(-0.1, -0.1, 0), new Vector3(0.1, 0.1, 0));
    const seen = boxOnScreen(box, node, camera, {
      width: 500,
      height: 500,
    })!;

    expect((seen.left + seen.right) / 2).toBeCloseTo(250);
    expect(seen.right - seen.left).toBeCloseTo(seen.bottom - seen.top);

    node.position.set(0, 0, 2);
    node.updateMatrixWorld();
    expect(
      boxOnScreen(box, node, camera, {
        width: 500,
        height: 500,
      }),
    ).toBeNull();
  });

  it("takes the button on the stick rather than the stick", () => {
    const pickables = [
      { id: "stick", box: { left: 0, top: 0, right: 100, bottom: 200 } },
      { id: "trigger", box: { left: 40, top: 40, right: 50, bottom: 50 } },
    ];

    expect(pickUnder(pickables, 45, 45)).toBe("trigger");
    expect(pickUnder(pickables, 80, 45)).toBe("stick");
    expect(pickUnder(pickables, 180, 45)).toBeNull();
  });

  it("tells two guards apart whose boxes lie over each other", () => {
    const pickables = [
      { id: "left", box: { left: 0, top: 0, right: 50, bottom: 70 } },
      { id: "right", box: { left: 24, top: 10, right: 73, bottom: 80 } },
    ];

    expect(pickUnder(pickables, 25, 35)).toBe("left");
    expect(pickUnder(pickables, 48, 45)).toBe("right");
  });

  it("gives a finger the nearest of two small switches", () => {
    const pickables = [
      { id: "left", box: { left: 100, top: 100, right: 108, bottom: 108 } },
      { id: "right", box: { left: 126, top: 100, right: 134, bottom: 108 } },
    ];

    expect(pickNear(pickables, 114, 110, 44)).toBe("left");
    expect(pickNear(pickables, 119, 110, 44)).toBe("right");
    expect(pickNear(pickables, 119, 200, 44)).toBeNull();
  });
});

describe("the pilot's head", () => {
  it("turns no further than a neck does", () => {
    useLook.getState().turnBy(9, -9);

    const { yawRadians, pitchRadians } = useLook.getState();

    expect(yawRadians).toBeLessThan(Math.PI / 2);
    expect(pitchRadians).toBeGreaterThan(-Math.PI / 2);
    useLook.getState().lookAhead();
    expect(useLook.getState().yawRadians).toBe(0);
  });
});

describe("a control beside the pilot's shoulder", () => {
  it("covers nothing beside the shoulder, whichever way depth is counted", () => {
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    const node = new Object3D();
    const size = { width: 500, height: 500 };
    const box = new Box3(new Vector3(0.4, -0.1, -1), new Vector3(0.5, 0.1, 1));

    camera.coordinateSystem = WebGPUCoordinateSystem;
    Object.assign(camera, { _reversedDepth: true });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    expect(boxOnScreen(box, node, camera, size)).toBeNull();
  });
});
