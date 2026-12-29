import { readFileSync } from "node:fs";
import { Quaternion, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { Combat } from "@/dogfight/combat/Combat";
import { Rules } from "@/dogfight/flight/Rules";
import { PilotInput } from "@/dogfight/input/PilotInput";
import {
  type PilotMessage,
  readMessage,
  type ServerMessage,
} from "@/dogfight/net/messages";
import { TrainingLine } from "@/dogfight/net/TrainingLine";

const FLIGHT = new URL("../src/dogfight/flight/", import.meta.url);
const module = new WebAssembly.Module(
  readFileSync(new URL("rules.wasm", FLIGHT)),
);
const STEPS_A_SECOND = 60;

const newRules = () => new Rules(new WebAssembly.Instance(module));

type View = Extract<ServerMessage, { type: "view" }>;

/** A training fight that flies straight on, and what was last said of it. */
const training = () => {
  let view: View | null = null;
  let number = 0;
  const line = new TrainingLine(newRules(), {
    onMessage: (message) => {
      if (message.type === "view") view = message;
    },
  });

  line.send({
    type: "train",
    skill: "rookie",
    loadout: { assignment: {}, arePylonsFitted: false },
  });
  line.send({ type: "ready" });

  return {
    line,
    /** Flies on for so long, and returns the latest view. */
    fly: (seconds: number): View => {
      for (let step = 0; step < seconds * STEPS_A_SECOND; step += 1) {
        number += 1;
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

      return view!;
    },
  };
};

const towardsFoe = ({ you, foe }: View): [number, number, number] =>
  new Vector3()
    .fromArray(foe!.position)
    .sub(new Vector3().fromArray(you.position))
    .normalize()
    .toArray();

describe("the dogfight's helmet lock", () => {
  it("takes what a pilot looks at in training, and drops it by the same press", () => {
    const { line, fly } = training();
    const before = fly(5);

    expect(before.you.helmetRadians).toBeCloseTo((8 * Math.PI) / 180, 3);

    line.send({ type: "lock", look: towardsFoe(before) });
    const after = fly(0.1);

    expect(after.you.lockOn).toMatchObject({ by: "helmet" });
    expect(after.sensors.selectedTrackId).not.toBeNull();

    line.send({ type: "lock" });

    expect(fly(0.1).you.lockOn?.by).not.toBe("helmet");
  });

  it("takes nothing where the pilot looks away", () => {
    const { line, fly } = training();

    fly(5);
    line.send({ type: "lock", look: [0, 1, 0] });

    expect(fly(0.1).you.lockOn?.by).not.toBe("helmet");
  });

  it("sends where the head points in the world", () => {
    const sent: PilotMessage[] = [];
    const combat = new Combat(
      newRules(),
      { send: (message) => sent.push(message), close: vi.fn() },
      new PilotInput([]),
    );
    const quarter = Math.PI / 2;

    // The jet faces west, and its pilot looks up
    combat.own.attitude.setFromAxisAngle(new Vector3(0, 1, 0), quarter);
    combat.head.attitude.setFromAxisAngle(new Vector3(1, 0, 0), quarter / 2);
    combat.act("lock");

    const look = new Vector3(0, 0, -1)
      .applyQuaternion(new Quaternion().copy(combat.head.attitude))
      .applyQuaternion(combat.own.attitude);

    expect(sent).toEqual([{ type: "lock", look: look.toArray() }]);
    expect(look.x).toBeCloseTo(-Math.SQRT1_2);
    expect(look.y).toBeCloseTo(Math.SQRT1_2);

    // The circle is put lower on the visor, and the lock goes by it
    combat.head.aimDownRadians = quarter / 2;
    combat.act("lock");
    expect(sent[1]).toMatchObject({
      look: [expect.closeTo(-1), expect.closeTo(0), expect.closeTo(0)],
    });
  });

  it("reads a view from a server that has no helmet lock", () => {
    const { fly } = training();
    const view = fly(5);
    const { lockOn, launchRefusal, helmetRadians, ...you } = view.you;
    const read = readMessage(JSON.stringify({ ...view, you })) as View;

    expect(read.you).toMatchObject({
      lockOn: null,
      launchRefusal: null,
      helmetRadians: 0,
    });
  });
});
