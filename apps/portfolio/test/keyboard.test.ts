import { Mesh, PlaneGeometry, Texture } from "three";
import { describe, expect, it } from "vitest";
import { KeyboardRig } from "@/desk/KeyboardRig";
import { codeOfNode, keyOfCode } from "@/desk/keys";
import { KeySprings } from "@/desk/KeySprings";

const FRAME_SECONDS = 1 / 60;

const settle = (springs: KeySprings): number => {
  let frames = 0;

  while (springs.step(FRAME_SECONDS)) frames += 1;

  return frames;
};

describe("the keys' names", () => {
  it("reads the event's code off a node, and off no other", () => {
    expect(codeOfNode("KEY_KeyA")).toBe("KeyA");
    expect(codeOfNode("KEYBOARD_Root")).toBeNull();
  });

  it("types what the visitor's layout has on a key", () => {
    expect(keyOfCode("KeyQ")).toBe("q");
    expect(keyOfCode("KeyQ", "azerty")).toBe("a");
    expect(keyOfCode("Digit7")).toBe("7");
    expect(keyOfCode("NumpadEnter")).toBe("Enter");
    expect(keyOfCode("ArrowUp")).toBe("ArrowUp");
  });
});

describe("the legends of another layout", () => {
  it("take the place of the first on the card, whatever their size", () => {
    const glowMap = new Texture();
    const mesh = new Mesh(new PlaneGeometry(), { glowMap } as never);
    const rig = new KeyboardRig([
      { code: "KeyQ", mesh, travelMeters: 0.004, legendOffset: [0, 0] },
    ]);
    const larger = new Texture({ width: 1248, height: 1040 });
    const versions: number[] = [];

    glowMap.addEventListener("dispose", () => versions.push(glowMap.version));
    rig.print(larger);

    // The card's own goes first: one of another size does not fit in it
    expect(versions).toEqual([0]);
    expect(glowMap.version).toBe(1);
    expect(glowMap.image).toBe(larger.image);
  });
});

describe("KeySprings", () => {
  it("sinks a held key to its stop, and no other", () => {
    const springs = new KeySprings(3);

    springs.press(1);

    expect(settle(springs)).toBeLessThan(40);
    expect([...springs.depths]).toEqual([0, 1, 0]);
  });

  it("springs back past its rest, then comes to it", () => {
    const springs = new KeySprings(1);
    let highest = 1;

    springs.press(0);
    settle(springs);
    springs.release(0);
    while (springs.step(FRAME_SECONDS)) {
      highest = Math.min(highest, springs.depths[0]!);
    }

    expect(highest).toBeLessThan(0);
    expect(springs.depths[0]).toBe(0);
  });

  it("asks for no frame while nothing moves", () => {
    expect(new KeySprings(104).step(FRAME_SECONDS)).toBe(false);
  });

  it("stays in bounds after a long frame", () => {
    const springs = new KeySprings(1);

    springs.press(0);
    springs.step(0.25);

    expect(springs.depths[0]).toBeCloseTo(1, 1);
  });
});
