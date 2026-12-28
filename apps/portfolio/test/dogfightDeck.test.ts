import { describe, expect, it } from "vitest";
import { readWish, writeWish } from "../src/deck/protocol";

describe("a wish carried in the dogfight's address", () => {
  it.each([
    { type: "queue" },
    { type: "host" },
    { type: "queue", battle: "bvr" },
    { type: "train", skill: "ace", battle: "bvr" },
    { type: "train", skill: "veteran" },
    { type: "playground", drill: "drones" },
  ] as const)("comes back as it went: $type", (wish) => {
    expect(readWish(writeWish(wish))).toEqual(wish);
  });

  it("carries no invitation's code, and takes no other word", () => {
    expect(writeWish({ type: "join", code: "ABCD" })).toBeNull();
    expect(readWish("join")).toBeNull();
    expect(readWish(null)).toBeNull();
    expect(readWish("bvr-")).toBeNull();
    expect(readWish("bvr-drones")).toBeNull();
  });
});
