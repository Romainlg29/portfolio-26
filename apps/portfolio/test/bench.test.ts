import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Painter } from "@/consoles/Painter";
import { CONSOLE_WIDTH, shareAlong } from "@/consoles/regions";
import { layout } from "@/consoles/theme";
import {
  groups,
  groupTabs,
  type Slider,
  ways,
} from "@/jet/bench/benchControls";
import { BenchKeys } from "@/jet/bench/BenchKeys";
import { paintBench } from "@/jet/bench/paintBench";
import { slideOf } from "@/jet/bench/paintSlider";
import { outlineOf } from "@/jet/bench/planSurfaces";
import { showGroup } from "@/jet/bench/useBench";
import { atMostEvery } from "@/jet/bench/watchBench";
import {
  isReheatLit,
  MAXIMUM_THROTTLE,
  onEngineReadings,
  turnEngines,
  useEngines,
} from "@/jet/engines";
import { hardpointOf } from "@/jet/hardpoints";
import { isBehindBody } from "@/jet/hardpoints/behindBody";
import { act, PARKED, runPower, startEverything, usePower } from "@/jet/power";
import { flight, useJetSettings } from "@/jet/settings";

// The models' decoder starts its workers as it is imported
vi.hoisted(() => vi.stubGlobal("Worker", vi.fn()));

const HEIGHT = 480;

/**
 * Paints the bench on a canvas that draws nothing. Returns what it holds.
 * @param words Is given all that is written on it
 */
const paint = (words: string[] = []): Painter => {
  const context = new Proxy(
    {
      canvas: { width: CONSOLE_WIDTH },
      fillText: (value: string) => void words.push(value),
    },
    {
      get: (target, name) =>
        name in target
          ? target[name as keyof typeof target]
          : () => ({ width: 10 }),
      set: () => true,
    },
  );
  const painter = new Painter(context as unknown as CanvasRenderingContext2D);

  painter.begin(HEIGHT, { activeId: null, query: "" });
  paintBench(null)(painter, 0);

  return painter;
};

const sliderNamed = (id: string): Slider =>
  groups.flatMap(({ sliders }) => sliders).find((slider) => slider.id === id)!;

describe.each(groups)("the bench's $name", ({ id, controls, sliders }) => {
  beforeEach(() => showGroup(id));

  it("answers wherever it is drawn, off the tabs, the prompt and each other", () => {
    const body = paint().regions.filter(
      (region) => !region.id.startsWith("tab:"),
    );

    expect(body.map((region) => region.id).toSorted()).toEqual(
      [...groupTabs(), ...controls(), ...sliders, ...ways]
        .map((control) => control.id)
        .toSorted(),
    );
    for (const [index, region] of body.entries()) {
      expect(region.x).toBeGreaterThanOrEqual(0);
      expect(region.x + region.width).toBeLessThanOrEqual(CONSOLE_WIDTH);
      expect(region.y).toBeGreaterThanOrEqual(layout.bodyY);
      expect(region.y + region.height).toBeLessThanOrEqual(
        HEIGHT - layout.footer,
      );
      for (const other of body.slice(index + 1)) {
        const isApart =
          region.x + region.width <= other.x ||
          other.x + other.width <= region.x ||
          region.y + region.height <= other.y ||
          other.y + other.height <= region.y;

        expect(isApart, `${region.id} and ${other.id}`).toBe(true);
      }
    }
  });
});

describe("the bench's page for screen readers", () => {
  it("has a button or a slider for everything on every group's screen", () => {
    const page = renderToStaticMarkup(createElement(BenchKeys));

    for (const { controls, sliders } of groups) {
      for (const { spoken } of controls()) expect(page).toContain(spoken);
      for (const { label } of sliders) {
        expect(page).toContain(`aria-label="${label}"`);
      }
    }
    for (const { spoken } of ways) expect(page).toContain(spoken);
  });

  it("is told of an afterburner that goes out, and does not call it lit", () => {
    const words = () =>
      groups.find(({ id }) => id === "engines")!.controls()[0]!.spoken;
    const settle = (throttle: number): void => {
      flight.set({ throttle });
      for (let i = 0; i < 20 * 60; i += 1) turnEngines(1 / 60);
    };
    let isToldOut = false;

    showGroup("engines");

    const stop = onEngineReadings(() => (isToldOut = !isReheatLit()));

    useEngines.getState().start();
    settle(MAXIMUM_THROTTLE);
    expect(words()).toContain("afterburner lit");
    expect(isToldOut).toBe(false);

    settle(0);
    expect(words()).toMatch(/running$/);
    expect(isToldOut).toBe(true);
    stop();
  });
});

describe("the bench's last line", () => {
  const isWritten = (message: string): boolean => {
    const words: string[] = [];

    usePower.setState({ message });
    paint(words);

    return words.includes(message);
  };

  const park = (): void => {
    usePower.setState({ ...PARKED, automatic: null, message: "" });
    useEngines.setState({
      phase: "off",
      phases: { left: "off", right: "off" },
    });
    showGroup("start-up");
  };

  beforeEach(park);
  afterEach(park);

  it("tells why a switch did nothing", () => {
    act("left-on");

    const { message } = usePower.getState();

    expect(message).toContain("Engine 1: ");
    expect(isWritten(message)).toBe(true);
  });

  it("leaves a procedure's end to the ticks", () => {
    startEverything();
    for (let i = 0; i < 120 * 60 && usePower.getState().automatic; i += 1) {
      turnEngines(1 / 60);
      runPower(1 / 60);
    }

    const { message } = usePower.getState();

    expect(message).toMatch(/complete/);
    expect(isWritten(message)).toBe(false);
  });
});

describe("the bench's sliders", () => {
  afterEach(() => {
    useEngines.setState({
      phase: "off",
      phases: { left: "off", right: "off" },
    });
    flight.set({ throttle: 0, pitch: 0 });
  });

  it("take a drag from one end to the other, and no further", () => {
    const throttle = slideOf(sliderNamed("throttle"));
    const dragTo = (x: number) =>
      throttle.moveTo(shareAlong(throttle, x / CONSOLE_WIDTH));

    dragTo(CONSOLE_WIDTH + 300);
    expect(flight.values.throttle).toBe(1.1);
    dragTo(-300);
    expect(flight.values.throttle).toBe(0);
  });

  it("stop at the reheat detent on their way by the keys", () => {
    const throttle = slideOf(sliderNamed("throttle"));
    const passed: number[] = [];

    for (let i = 0; i < 30; i += 1) {
      throttle.step(1);
      passed.push(flight.values.throttle);
    }

    expect(passed).toContain(1);
    expect(passed.at(-1)).toBe(1.1);
  });

  it("take the controls from the check that is moving them", () => {
    useJetSettings.getState().checkControls(true);
    slideOf(sliderNamed("pitch")).step(-1);

    expect(useJetSettings.getState().isCheckingControls).toBe(false);
    expect(flight.values.pitch).toBe(-0.1);
  });
});

describe("atMostEvery", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("lets few calls through, and never loses the last", () => {
    const call = vi.fn();
    const { ask } = atMostEvery(40, call);

    for (let i = 0; i < 10; i += 1) {
      ask();
      vi.advanceTimersByTime(8);
    }
    expect(call).toHaveBeenCalledTimes(3);

    ask();
    vi.advanceTimersByTime(40);
    expect(call).toHaveBeenCalledTimes(4);
    vi.advanceTimersByTime(400);
    expect(call).toHaveBeenCalledTimes(4);
  });
});

describe("outlineOf", () => {
  it("goes round the places, and leaves out those inside", () => {
    const corners = [
      [0, 0],
      [4, 0],
      [4, 2],
      [0, 2],
    ] as const;

    expect(outlineOf([[1, 1], ...corners, [3, 1], [2, 0]])).toEqual(corners);
  });
});

describe("isBehindBody", () => {
  const fromTheLeft = new Vector3(-7.19, -0.98, -15.71);
  const at = (id: "left-wing-1" | "right-wing-1" | "bay-1") =>
    new Vector3(...hardpointOf(id).at);

  it("hides the far wing, and neither the near one nor the bay", () => {
    expect(isBehindBody(fromTheLeft, at("right-wing-1"))).toBe(true);
    expect(isBehindBody(fromTheLeft, at("left-wing-1"))).toBe(false);
    expect(isBehindBody(fromTheLeft, at("bay-1"))).toBe(false);
  });
});
