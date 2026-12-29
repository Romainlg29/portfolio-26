import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useDogfight, type Wish } from "@/dogfight/combat/useDogfight";
import { askWhenAble } from "@/dogfight/embed/askWhenAble";
import { useEmbed } from "@/dogfight/embed/useEmbed";
import type { FlownFlight } from "@/dogfight/flights/flight";
import { readHeader } from "@/dogfight/flights/readHeader";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import {
  askAttempt,
  takeAttempt,
  useAttempt,
} from "@/dogfight/school/useAttempt";
import { createRules } from "./flySchool";

const ATTEMPT = { id: "a1", seed: 2 ** 41 + 5 };
const LESSON: Wish = { type: "lesson", lesson: "gates" };

vi.mock("@/dogfight/serverAddress", () => ({
  serverAddress: () => "wss://combat.test/v1/play",
}));

const answer = vi.fn<typeof fetch>();
const ask = vi.fn<(wish: Wish) => void>();
const dogfight = {
  ask,
  boot: { leave: (then: () => void) => then() },
} as unknown as Dogfight;

beforeEach(() => {
  vi.useFakeTimers();
  answer.mockReset();
  ask.mockReset();
  vi.stubGlobal("fetch", answer);
  vi.stubGlobal("localStorage", { getItem: () => "secret" });
  useAttempt.setState({ next: null });
  useDogfight.setState(useDogfight.getInitialState());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("what a lesson begins with", () => {
  it("comes from the server, and each is handed over once", async () => {
    answer.mockImplementation(() => Promise.resolve(Response.json(ATTEMPT)));
    await askAttempt();

    expect(answer.mock.calls[0]![0]).toBe("https://combat.test/v1/attempts");
    expect(takeAttempt()).toEqual(ATTEMPT);
    expect(useAttempt.getState().next).toBeNull();
    // The next one is asked for at once
    await vi.waitFor(() => expect(useAttempt.getState().next).toEqual(ATTEMPT));
  });

  it("is waited for, and the lesson begins as soon as it is there", () => {
    askWhenAble(dogfight, LESSON);
    expect(ask).not.toHaveBeenCalled();
    expect(useEmbed.getState().held).toEqual(LESSON);

    useAttempt.setState({ next: ATTEMPT });
    expect(ask).toHaveBeenCalledExactlyOnceWith(LESSON);
    expect(useEmbed.getState().held).toBeNull();
  });

  it("is not waited for for long", () => {
    askWhenAble(dogfight, LESSON);
    vi.advanceTimersByTime(4000);
    useAttempt.setState({ next: ATTEMPT });
    expect(ask).toHaveBeenCalledExactlyOnceWith(LESSON);
  });

  it("is of no matter to a fight against a bot", () => {
    askWhenAble(dogfight, { type: "train", skill: "ace" } as Wish);
    expect(ask).toHaveBeenCalledOnce();
  });

  it("goes into the recording, and is kept beside it", () => {
    const kept: FlownFlight[] = [];
    const line = new TrainingLine(
      createRules(),
      { onMessage: () => {} },
      (flight) => kept.push(flight),
      () => ATTEMPT,
    );

    line.send({ type: "lesson", lesson: "gates" });
    line.send({ type: "ready" });
    for (let number = 0; number < 900; number += 1) {
      line.send({
        type: "controls",
        number,
        pitch: 0,
        roll: 0,
        yaw: 0,
        throttle: 1,
        airbrake: 0,
        isFiring: false,
        isLimiterOff: false,
        switches: 0,
      });
    }
    line.send({ type: "leave" });

    const text = new TextDecoder().decode(kept[0]!.file);

    expect(kept[0]!.attempt).toBe(ATTEMPT.id);
    expect(readHeader(kept[0]!.file)).not.toBeNull();
    expect(text).toContain(`"seed":"${ATTEMPT.seed}"`);
  });
});
