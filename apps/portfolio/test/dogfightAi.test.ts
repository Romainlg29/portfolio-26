import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Rules } from "@/dogfight/flight/Rules";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import type { ServerMessage } from "@/dogfight/net/messages";

const FLIGHT = new URL("../src/dogfight/flight/", import.meta.url);
const module = new WebAssembly.Module(
  readFileSync(new URL("rules.wasm", FLIGHT)),
);
const model = readFileSync(new URL("pilot.bin", FLIGHT));
const trained = readFileSync(
  new URL("../../../crates/combat/models/pilot.bin", import.meta.url),
);

const gunsModel = readFileSync(new URL("guns.bin", FLIGHT));
const trainedForGuns = readFileSync(
  new URL("../../../crates/combat/models/guns.bin", import.meta.url),
);

const createRules = () => new Rules(new WebAssembly.Instance(module));

describe("the trained bot", () => {
  it("has in the page the models that the server is built with", () => {
    expect(model.equals(trained)).toBe(true);
    expect(gunsModel.equals(trainedForGuns)).toBe(true);
    expect(createRules().learnGuns(gunsModel)).toBe(true);
  });

  it("takes that model, and nothing else for one", () => {
    const rules = createRules();

    expect(rules.learn(model)).toBe(true);
    expect(rules.learn(model.subarray(0, model.length - 1))).toBe(false);
    expect(rules.learn(new Uint8Array(8))).toBe(false);
  });

  it("is flown against in the page", () => {
    const rules = createRules();
    const heard: ServerMessage[] = [];
    const line = new TrainingLine(rules, {
      onMessage: (message) => heard.push(message),
    });

    rules.learn(model);
    line.send({
      type: "train",
      skill: "ace",
      loadout: { assignment: {}, arePylonsFitted: false },
    });

    expect(heard[0]).toMatchObject({
      type: "matched",
      opponent: { callsign: "Ace" },
    });
  });
});
