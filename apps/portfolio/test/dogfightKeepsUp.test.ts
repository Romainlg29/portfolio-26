import { describe, expect, it } from "vitest";
import { leaderboardAddress } from "@/dogfight/net/fetchLeaderboard";
import { PictureScale } from "@/dogfight/scene/PictureScale";
import { FightTally } from "@/dogfight/stats/FightTally";

/** Draws for some seconds on a device that needs so long for each scale. */
const draw = (
  picture: PictureScale,
  seconds: number,
  timeOf: (scale: number) => number,
): void => {
  for (let passed = 0; passed < seconds * 1000;) {
    const milliseconds = timeOf(picture.scale);

    picture.add(milliseconds);
    passed += milliseconds;
  }
};

const pixelsTake =
  (milliseconds: number) =>
  (scale: number): number =>
    Math.max(milliseconds * scale * scale, 1000 / 60);

describe("how finely the fight is drawn", () => {
  it("stays as fine as it can be where the frames keep up", () => {
    const picture = new PictureScale();

    draw(picture, 120, pixelsTake(12));
    expect(picture.scale).toBe(1);
  });

  it("gets coarser until the frames keep up", () => {
    const picture = new PictureScale();

    draw(picture, 12, pixelsTake(30));
    expect(picture.scale).toBe(0.72);
  });

  it("is no coarser than need be when it was only a hard moment", () => {
    const picture = new PictureScale();

    draw(picture, 12, pixelsTake(30));
    draw(picture, 120, pixelsTake(10));
    expect(picture.scale).toBe(1);
  });

  it("stays sharp where fewer pixels make nothing faster", () => {
    const picture = new PictureScale();

    draw(picture, 30, () => 1000 / 30);
    expect(picture.scale).toBe(1);
  });

  it("tries a finer picture less and less often", () => {
    const picture = new PictureScale();
    let changes = 0;

    for (let i = 0; i < 60 * 60 * 5; i += 1) {
      changes += Number(picture.add(pixelsTake(30)(picture.scale)));
    }

    expect(changes).toBeLessThan(14);
  });

  it("takes no notice of a page that was not shown", () => {
    const picture = new PictureScale();

    for (let i = 0; i < 1000; i += 1) picture.add(i % 9 === 0 ? 5000 : 16);
    expect(picture.scale).toBe(1);
  });
});

describe("what a fight came to", () => {
  it("tells the visitor's own from the other's", () => {
    const tally = new FightTally();

    tally.take(
      { type: "launched", by: "one", missile: 1, weapon: "shortRange" },
      "one",
    );
    tally.take(
      { type: "launched", by: "two", missile: 2, weapon: "longRange" },
      "one",
    );
    tally.take(
      { type: "hit", on: "two", weapon: "shortRange", damage: 60 },
      "one",
    );
    tally.take({ type: "hit", on: "one", weapon: "gun", damage: 6 }, "one");
    tally.take({ type: "decoyReleased", by: "one" }, "one");

    expect(tally.read()).toEqual({
      gun_hits: 0,
      long_range_launched: 0,
      long_range_hits: 0,
      short_range_launched: 1,
      short_range_hits: 1,
      flares: 1,
      hits_taken: 1,
    });
  });
});

it("finds the leaderboard beside where one plays", () => {
  expect(leaderboardAddress("wss://example.com/combat/v1/play")).toBe(
    "https://example.com/combat/v1/leaderboard?limit=10",
  );
});
