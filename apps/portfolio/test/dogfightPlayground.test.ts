import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Rules } from "@/dogfight/flight/Rules";
import type { Drill, ServerMessage } from "@/dogfight/net/messages";
import { TrainingLine } from "@/dogfight/net/TrainingLine";

const FLIGHT = new URL("../src/dogfight/flight/", import.meta.url);
const module = new WebAssembly.Module(
  readFileSync(new URL("rules.wasm", FLIGHT)),
);
const STEPS_A_SECOND = 60;

/** Flies straight on in the playground, and keeps all that is said. */
const fly = (drill: Drill, seconds: number): ServerMessage[] => {
  const messages: ServerMessage[] = [];
  const line = new TrainingLine(new Rules(new WebAssembly.Instance(module)), {
    onMessage: (message) => messages.push(message),
  });

  line.send({
    type: "playground",
    drill,
    loadout: { assignment: {}, arePylonsFitted: false },
  });
  line.send({ type: "ready" });
  for (let number = 1; number <= seconds * STEPS_A_SECOND; number += 1) {
    line.send({
      type: "controls",
      number,
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttle: 0.8,
      airbrake: 0,
      isFiring: false,
      isLimiterOff: false,
      switches: 0,
    });
  }

  return messages;
};

const viewsOf = (messages: ServerMessage[]) =>
  messages.filter((message) => message.type === "view");

describe("the dogfight's playground", () => {
  it("says that it is one", () => {
    expect(fly("free", 1)[0]).toMatchObject({
      type: "matched",
      mode: "training",
      isPlayground: true,
    });
  });

  it("has nobody in free flight", () => {
    const views = viewsOf(fly("free", 20));

    expect(views.at(-1)!.phase).toBe("live");
    expect(views.every((view) => view.foe === null)).toBe(true);
  });

  it.each(["drones", "bandit"] as const)(
    "puts a target that never shoots before the pilot: %s",
    (drill) => {
      const views = viewsOf(fly(drill, 20));

      expect(views.some((view) => view.foe !== null)).toBe(true);
      expect(views.every((view) => view.foe?.isFiring !== true)).toBe(true);
      expect(views.every((view) => view.missiles.length === 0)).toBe(true);
    },
  );
});
