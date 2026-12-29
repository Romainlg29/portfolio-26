import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDaily } from "@/deck/useDaily";
import { keepRecord, starsOf, useRecords } from "@/deck/useRecords";
import type { ListedFlight } from "@/dogfight/flights/flight";
import { Progress } from "@/dogfight/school/Progress";
import { type LessonResult, useSchool } from "@/dogfight/school/useSchool";
import { beginSchoolDays } from "./flySchool";

const ADDRESS = "wss://combat.example/v1/play";
const FILE = new Uint8Array([1, 2, 3]);
const BEST = { points: 3000, stars: 3 };
const PASSED: LessonResult = {
  lesson: "gates",
  isPassed: true,
  isAssisted: false,
  points: 3000,
  stars: 3,
  marks: [],
  isBest: true,
  promotion: null,
  server: null,
};

let attempt: string | null = "first";
const answer = vi.fn<typeof fetch>();
const asked = (): readonly string[] =>
  answer.mock.calls.map(
    ([address, request]) =>
      `${request?.method ?? "GET"} ${String(address).split("/v1").at(-1)}`,
  );
const reached = (lessons: object = {}, daily: object | null = null) =>
  Response.json({ lessons, daily });

const createProgress = (serverAddress: string | null = ADDRESS): Progress =>
  new Progress({
    flights: {
      last: { localId: "one" } as ListedFlight,
      readKept: (id) => Promise.resolve(id === "one" ? FILE : null),
      readAttempt: () => Promise.resolve(attempt),
    },
    serverAddress,
    readCaller: () => ({ type: "browser", token: "token" }),
  });

/** As the school leaves it once a lesson is over. */
const passGates = (): void => {
  keepRecord("gates", BEST);
  useSchool.setState({ result: PASSED, day: null });
};

beginSchoolDays();
beforeEach(() => {
  attempt = "first";
  answer.mockReset();
  vi.stubGlobal("fetch", answer);
});
afterEach(() => useSchool.setState({ result: null, day: null }));

describe("how far a pilot got", () => {
  it("is what the server says, whatever the browser had", async () => {
    keepRecord("cobra", BEST);
    answer.mockResolvedValueOnce(
      reached(
        { gates: { points: 1200, stars: 1 }, acrobatics: BEST },
        { day: 100, seconds: 61.5, streak: 4 },
      ),
    );
    await createProgress().meet();

    expect([...useRecords.getState().records.keys()]).toEqual(["gates"]);
    expect(useDaily.getState().last?.streak).toBe(4);
    expect(localStorage.getItem("dogfight-school")).toBe(
      '{"gates":{"points":1200,"stars":1}}',
    );
  });

  it("stays as it is while the server cannot say", async () => {
    keepRecord("cobra", BEST);
    answer.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await createProgress().meet();
    answer.mockRejectedValueOnce(new Error("Off the net"));
    await createProgress().meet();

    expect(starsOf("cobra")).toBe(3);
  });

  it("is the browser's own on a site without a server", async () => {
    passGates();
    await createProgress(null).send();
    await createProgress(null).meet();

    expect(answer).not.toHaveBeenCalled();
    expect(starsOf("gates")).toBe(3);
    expect(useSchool.getState().result?.server).toBeNull();
  });
});

describe("a lesson that was passed", () => {
  it("is flown again by the server, whose stars count", async () => {
    passGates();
    answer
      .mockResolvedValueOnce(Response.json({ score: BEST, best: BEST }))
      .mockResolvedValueOnce(reached({ gates: BEST }));

    const words: unknown[] = [];
    const stop = useSchool.subscribe(({ result }) =>
      words.push(result?.server),
    );

    await createProgress().send();
    stop();

    expect(words).toEqual(["asking", "kept"]);
    expect(asked()).toEqual([
      "POST /school/gates?attempt=first",
      "GET /school",
    ]);
    expect(answer.mock.calls[0]![1]?.body).toEqual(FILE);
    expect(starsOf("gates")).toBe(3);
  });

  it("brings nothing where the server does not see it passed", async () => {
    passGates();
    answer
      .mockResolvedValueOnce(new Response(null, { status: 422 }))
      .mockResolvedValueOnce(reached());
    await createProgress().send();

    expect(useSchool.getState().result?.server).toBe("refused");
    expect(starsOf("gates")).toBe(0);
  });

  it("is sent once the server is there again", async () => {
    passGates();
    answer.mockRejectedValue(new Error("Off the net"));
    await createProgress().send();
    expect(useSchool.getState().result?.server).toBe("later");
    expect(starsOf("gates")).toBe(3);

    // Still away: nothing is forgotten
    await createProgress().meet();
    answer.mockReset();
    answer
      .mockResolvedValueOnce(Response.json({ score: BEST, best: BEST }))
      .mockResolvedValueOnce(reached({ gates: BEST }))
      .mockResolvedValueOnce(reached({ gates: BEST }));
    await createProgress().meet();
    await createProgress().meet();

    expect(asked()).toEqual([
      "POST /school/gates?attempt=first",
      "GET /school",
      "GET /school",
    ]);
  });
});

describe("a lesson that the server has no part in", () => {
  it("does not count if it was not begun with the server", async () => {
    attempt = null;
    passGates();
    answer.mockResolvedValueOnce(reached());
    await createProgress().send();

    expect(useSchool.getState().result?.server).toBe("uncounted");
    expect(asked()).toEqual(["GET /school"]);
    expect(starsOf("gates")).toBe(0);
  });

  it("is not sent if the instructor flew some of it", async () => {
    useSchool.setState({ result: { ...PASSED, isAssisted: true, stars: 0 } });
    await createProgress().send();

    expect(answer).not.toHaveBeenCalled();
  });
});
