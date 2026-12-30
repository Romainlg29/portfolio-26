import { describe, expect, it } from "vitest";
import { NO_DAMAGE } from "@/dogfight/combat/parts";
import { type Tear, Tears } from "@/dogfight/combat/Tears";
import type { View } from "@/dogfight/net/messages";

const UNHURT = [1, 1, 1, 1, 1];

const listen = () => {
  const tears = new Tears();
  const heard: Tear[] = [];
  const stop = tears.onTear((tear) => heard.push(tear));
  const tell = (airframe: readonly number[], fight = 1) => {
    const you = { airframe, damage: NO_DAMAGE } as unknown as View["you"];

    tears.watch({ fight, you });
  };

  return { tell, heard, stop };
};

describe("what breaks off the visitor's jet", () => {
  it("is told of once, with its side", () => {
    const { tell, heard } = listen();

    tell(UNHURT);
    tell([1, 0.6, 1, 1, 1]);
    tell([1, 0.6, 1, 1, 1]);

    expect(heard).toEqual([{ piece: "rightTip", aside: 1 }]);
  });

  it("is the whole wing where all of it goes at once", () => {
    const { tell, heard } = listen();

    tell(UNHURT);
    tell([0, 1, 1, 1, 1]);

    expect(heard).toEqual([{ piece: "leftWing", aside: -1 }]);
  });

  it("is nothing new at the first word of a fight, nor once it is mended", () => {
    const { tell, heard } = listen();

    tell([0.6, 1, 1, 1, 1]);
    tell(UNHURT);
    tell([0.6, 1, 1, 1, 1], 2);

    expect(heard).toEqual([]);
  });

  it("is told to nobody who has stopped to listen", () => {
    const { tell, heard, stop } = listen();

    tell(UNHURT);
    stop();
    tell([0, 0, 1, 1, 1]);

    expect(heard).toEqual([]);
  });
});
