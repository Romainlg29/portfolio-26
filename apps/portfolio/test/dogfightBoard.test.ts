import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readStep } from "@/deck/fightSteps";
import { wishOn } from "@/deck/stepKeys";
import { CHAPTER_IDS, LESSON_IDS } from "@/deck/lessons";
import { goToStep, type Step, stepOn, useStep } from "@/deck/useStep";
import type { Board } from "@/deck/board";
import { hearOnBoard } from "@/dogfight/board/hearOnBoard";
import { pressKey } from "@/dogfight/board/pressKey";
import { readBoard, toBoard } from "@/dogfight/board/readBoard";
import { readingOf } from "@/dogfight/board/readingOf";
import { type BoardPage, openPage, useBoard } from "@/dogfight/board/useBoard";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useDogfight, type Wish } from "@/dogfight/combat/useDogfight";
import { FightTally } from "@/dogfight/stats/FightTally";
import { sections } from "@/dogfight/board/commandRows";
import { commands } from "@/dogfight/input/bindings";
import { useControls } from "@/dogfight/input/useControls";
import { useNotices } from "@/dogfight/notices/useNotices";
import {
  COMPACT_ROOM,
  FLYING_ROOM,
  SIDEWAYS_ROOM,
  WORN_ROOM,
} from "@/jet/cockpit/pages/boardLayout";
import { DAY } from "./day";
import { expectToFit } from "./expectToFit";

const LOBBY_PAGES: readonly BoardPage[] = [
  "fight",
  "daily",
  "join",
  "rooms",
  "openRoom",
  "flights",
  "pilots",
  "keys",
  "setup",
  "credits",
];
const asked: Wish[] = [];
const dogfight = {
  ask: (wish: Wish) => asked.push(wish),
  goOn: vi.fn<() => void>(),
  combat: { downed: 2, tally: new FightTally() },
  flights: { last: { key: "last", serverId: null } },
  rules: { daily: () => DAY },
  school: { run: { id: "gates" }, instructor: { isFlying: false } },
} as unknown as Dogfight;

const read = (isCompact: boolean): Board =>
  toBoard(
    readBoard({
      dogfight,
      isCompact,
      isSideways: false,
      isWorn: false,
      layout: null,
    }),
  );

const expectToFitAnywhere = (): void => {
  expectToFit(read(false), FLYING_ROOM);
  expectToFit(read(true), COMPACT_ROOM);
  expectToFit(read(true), SIDEWAYS_ROOM);
};

beforeEach(() => {
  vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("document", { fullscreenEnabled: true });
  vi.stubGlobal("window", { parent: { document } });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("AudioContext", vi.fn());
  asked.length = 0;
  useDogfight.setState(useDogfight.getInitialState());
  useBoard.setState(useBoard.getInitialState());
  goToStep("home");
  useControls.getState().reset();
});
afterEach(() => vi.unstubAllGlobals());

describe("the dogfight's menu on a screen of the jet", () => {
  it.each(LOBBY_PAGES)("has room for all of its %s page", (page) => {
    const flight = {
      opponent: "Somebody",
      endedAt: 0,
      seconds: 90,
      score: "won",
    };
    const flights = Array.from({ length: 20 }, (_item, key) => ({
      ...flight,
      key: `${key}`,
    }));
    const standings = Array.from({ length: 10 }, (_item, index) => ({
      callsign: `Pilot ${index}`,
      wins: 10,
      losses: 3,
      rating: 1500,
    }));

    useDogfight.setState({ isOnline: true, refusal: "unclear" });
    openPage(page);
    useBoard.setState({
      list: { flights, isPartial: true },
      standings,
      fastest: standings.map(({ callsign }, index) => ({
        place: index + 1,
        callsign,
        seconds: 100 + index,
      })),
    } as never);
    expectToFitAnywhere();
  });

  it("has room for what is said while one flies, and after", () => {
    useDogfight.setState({ stage: "fight", mode: "training" });
    openPage("fight");
    expect(read(false).title).toBe("Paused");
    expectToFitAnywhere();
  });

  it("offers another fight and the recording once one is over", () => {
    useDogfight.setState({
      mode: "training",
      stage: "debrief",
      result: { score: "won", ending: "shotDown", rating: null } as never,
      lastWish: { type: "train", skill: "ace" },
    });
    expect(
      read(false).groups.flatMap(({ keys }) => keys.map(({ id }) => id)),
    ).toEqual(["again", "watch-flown", "back"]);
    expectToFitAnywhere();
  });
});

describe("the best pilots on the menu", () => {
  const standing = { wins: 4, draws: 0, losses: 2, rating: 1600 };

  it("have the visitor among them, or after them", () => {
    const readOwn = () =>
      read(false).pilots.filter(({ isOwn }) => isOwn === true);

    useDogfight.setState({
      pilot: { ...standing, callsign: "Iron Merlin 85", deviation: 50 },
    });
    openPage("pilots");
    useBoard.setState({ standings: [{ ...standing, callsign: "Other" }] });
    expect(readOwn()).toMatchObject([{ place: null, name: "Iron Merlin 85" }]);

    useBoard.setState({
      standings: [{ ...standing, callsign: "Iron Merlin 85" }],
    });
    expect(readOwn()).toMatchObject([{ place: 1 }]);
    expect(read(false).pilots).toHaveLength(1);
  });

  it("leave a word where there are none", () => {
    openPage("pilots");
    useBoard.setState({ standings: [] });
    expect(read(false).hero).not.toBeNull();
    expectToFitAnywhere();
  });
});

describe("the set-up on the menu", () => {
  it.each(["on", "blocked", "needsHomeScreen", "failed"] as const)(
    "has room for its settings while notices are %s",
    (status) => {
      useNotices.setState({ status });
      useDogfight.setState({
        pilot: { callsign: "Cobalt Tempest 35" } as never,
      });
      openPage("setup");
      expectToFitAnywhere();
      useNotices.setState(useNotices.getInitialState());
    },
  );

  it("shows how fast the mouse is, and leads to the maps' notices", () => {
    const levelOf = (id: string) =>
      read(false)
        .groups.flatMap(({ keys }) => keys)
        .find((key) => key.id === id)?.level;

    openPage("setup");

    const before = levelOf("faster")!;

    pressKey(dogfight, "faster");
    expect(levelOf("faster")).toBeGreaterThan(before);

    pressKey(dogfight, "credits");
    expect(read(false).lines.join(" ")).toMatch(/Copernicus.*IGN/);
    pressKey(dogfight, "back");
    expect(read(false).title).toBe("Setup");
  });
});

describe("a key of the dogfight's menu", () => {
  it("does what its keys say, and nothing for one that is gone", () => {
    pressKey(dogfight, "ask-ace");
    expect(asked).toEqual([]);

    pressKey(dogfight, "step-sky-ace");
    pressKey(dogfight, "ask-ace");
    pressKey(dogfight, "go-on");
    expect(asked).toEqual([{ type: "train", skill: "ace" }]);
    expect(dogfight.goOn).not.toHaveBeenCalled();

    pressKey(dogfight, "tab-keys");
    expect(read(false).title).toContain("control");
    pressKey(dogfight, "back");
    expect(read(false).tabs.map(({ id }) => id)).toContain("tab-keys");
  });

  it("moves on by a step at once, and not while one flies", () => {
    pressKey(dogfight, "step-ace");
    expect(useStep.getState().step).toBe("ace");
    pressKey(dogfight, "step-sky-bvr-ace");
    pressKey(dogfight, "ask-night-bvr-ace");
    expect(asked).toEqual([
      { type: "train", skill: "ace", battle: "bvr", sky: "night" },
    ]);
    expect(useStep.getState().step).toBe("home");

    useDogfight.setState({ stage: "fight" });
    pressKey(dogfight, "step-ace");
    expect(useStep.getState().step).toBe("home");
  });
});

describe("the questions on the way to a fight", () => {
  /** Every way there is through them, to what is asked for at its end. */
  const wishesFrom = (step: Step): readonly string[] => {
    const { back, keys } = readStep(step);

    if (step !== "home") expect(back && stepOn(back.id), step).not.toBeNull();

    return keys.flatMap(({ id }) => {
      const next = stepOn(id);

      if (next !== null) return wishesFrom(next);
      // A chapter that is not open yet, or a paint
      if (/^(locked|wear)-/.test(id)) return [];

      return [
        ["join", "rooms", "daily"].includes(id)
          ? id
          : JSON.stringify(wishOn(id)),
      ];
    });
  };

  it("lead to every fight there is, and to each only once", () => {
    const wishes = wishesFrom("home");

    // Three battles against five and three drills, each under four skies, three ranked
    // ones, a friend's code, the rooms, the challenge of today, and the five lessons that are open at first.
    expect(new Set(wishes).size).toBe(87);
    // The next lesson has a key of its own as well
    expect(wishes).toHaveLength(89);
    expect(wishes).not.toContain("null");
  });

  it.each(["home", "people", "bots", "drills", "queue", "ace"] as const)(
    "have room for %s, on any screen",
    (step) => {
      goToStep(step);
      expectToFitAnywhere();
    },
  );

  it("have room for every page of the school, on any screen", () => {
    const steps: readonly Step[] = [
      "school",
      ...CHAPTER_IDS.map((id) => `chapter-${id}` as const),
      ...LESSON_IDS.map((id) => `lesson-${id}` as const),
    ];

    for (const step of steps) {
      goToStep(step);
      expectToFitAnywhere();
    }
  });

  it("give way to what is waited for", () => {
    useDogfight.setState({ inviteCode: "ABCDEF" });
    expect(read(false).hero?.text).toBe("A B C D E F");
    expectToFitAnywhere();

    useDogfight.setState({ inviteCode: null, queue: { seconds: 75 } as never });
    expect(read(false).hero?.text).toBe("1:15");
    expectToFitAnywhere();
  });
});

describe("the menu in a headset", () => {
  const readWorn = (): Board =>
    toBoard(
      readBoard({
        dogfight,
        isCompact: false,
        isSideways: false,
        isWorn: true,
        layout: null,
      }),
    );

  it.each([...LOBBY_PAGES, "pause"] as const)("has room for %s", (page) => {
    useDogfight.setState({
      isOnline: true,
      stage: page === "pause" ? "fight" : "lobby",
      mode: "training",
    });
    openPage(page);
    expectToFit(readWorn(), WORN_ROOM);
  });

  it.each([
    [{ type: "lesson", lesson: "gates" }, ["show-me", "ghost"]],
    [{ type: "train", skill: "rookie" }, ["coach"]],
    [{ type: "queue" }, []],
  ] as const)("has room for what helps in %o", (lastWish, helps) => {
    const mode = lastWish.type === "queue" ? "ranked" : "training";

    useDogfight.setState({ stage: "fight", mode, lastWish });

    const shown = readWorn().groups.find(({ label }) => label === "School");

    expect(shown?.keys.map(({ id }) => id) ?? []).toEqual(helps);
    expectToFit(readWorn(), WORN_ROOM);
    expectToFitAnywhere();
  });

  it("leads out of it, and to all that the page has", () => {
    expect(readWorn().back?.id).toBe("leave-vr");
    expect(readWorn().tabs.map(({ id }) => id)).toEqual(
      ["account", "flights", "pilots", "keys", "setup"].map(
        (page) => `tab-${page}`,
      ),
    );
  });
});

describe("a friend's code on the menu", () => {
  const type = (code: string, text = "") =>
    hearOnBoard(dogfight, { code, text });

  it("is typed, corrected and sent", () => {
    useDogfight.setState({ isOnline: true });
    openPage("join");
    // Neither 0 nor O is ever in one
    for (const text of ["a", "b", "0", "o", "2"]) type("Key", text);
    type("Backspace");
    expect(useBoard.getState().code).toBe("AB");

    type("Enter");
    expect(asked).toEqual([]);

    type("Paste", " qrs-tuv ");
    type("Enter");
    expect(asked).toEqual([{ type: "join", code: "QRSTUV" }]);
  });

  it("is not listened for on another page", () => {
    type("KeyA", "a");
    expect(useBoard.getState().code).toBe("");
  });
});

describe("the controls on the menu", () => {
  it.each(sections)("have room for the %s ones, on any screen", (section) => {
    openPage("keys");
    pressKey(dogfight, `section-${section}`);
    useBoard.setState({ note: "All controls are as at first." });
    expect(read(false).groups[0]?.keys.length).toBeGreaterThan(3);
    expectToFitAnywhere();
  });

  it("are in one section each, and go back to how they were", () => {
    const ids = sections.flatMap((section) => {
      openPage("keys");
      pressKey(dogfight, `section-${section}`);

      return read(false).groups.flatMap(({ keys }) => keys.map(({ id }) => id));
    });

    expect(ids.toSorted()).toEqual(
      commands.map((command) => `command-${command}`).toSorted(),
    );
    useControls.getState().bind("fire", "KeyP", 0);
    pressKey(dogfight, "reset-keys");
    expect(useControls.getState().bindings.fire).toEqual(["Space"]);
  });
});

describe("a command on the menu", () => {
  it("is put on the next key that is pressed, or left as it was", () => {
    openPage("keys");
    pressKey(dogfight, "command-pitchUp");
    pressKey(dogfight, "binding-0");
    expect(read(false).listens).toBe("anything");

    const before = useControls.getState().bindings.pitchUp;

    hearOnBoard(dogfight, { code: "Escape", text: "" });
    expect(useControls.getState().bindings.pitchUp).toEqual(before);

    pressKey(dogfight, "binding-0");
    hearOnBoard(dogfight, { code: "KeyU", text: "u" });
    expect(useControls.getState().bindings.pitchUp[0]).toBe("KeyU");
    expect(read(false).listens).toBeNull();
  });

  it("can be on a combination, and share it with another", () => {
    const wait = (command: string): void => {
      pressKey(dogfight, "all-keys");
      pressKey(dogfight, `command-${command}`);
      pressKey(dogfight, "binding-0");
    };
    const holdAltAndPressX = (): void => {
      hearOnBoard(dogfight, { code: "AltLeft", text: "Alt" });
      expect(read(false).lines).toContain("Alt + …");
      hearOnBoard(dogfight, { code: "KeyX", text: "x" });
    };

    openPage("keys");
    wait("pitchUp");
    holdAltAndPressX();
    wait("pitchDown");
    holdAltAndPressX();

    const { pitchUp, pitchDown } = useControls.getState().bindings;

    expect([pitchUp[0], pitchDown[0]]).toEqual(["Alt+KeyX", "Alt+KeyX"]);
    expect(read(false).lines).toContain("Alt + X does Nose up too.");
    openPage("keys");
    pressKey(dogfight, "command-pitchUp");
    expect(read(false).lines).toContain("Shared with Nose down.");
  });

  it("can be on a modifier alone, once that is let go of", () => {
    openPage("keys");
    pressKey(dogfight, "command-pitchUp");
    pressKey(dogfight, "binding-0");
    hearOnBoard(dogfight, { code: "AltLeft", text: "Alt" });
    hearOnBoard(dogfight, { code: "AltLeft", text: "", isLift: true });

    expect(useControls.getState().bindings.pitchUp[0]).toBe("AltLeft");
  });
});

describe("how the pilot looks at the menu", () => {
  /** A screen half a metre before the eye, and a little under it. */
  const screen = [
    [-0.25, 0.7],
    [0.25, 0.7],
    [0.25, 0.54],
    [-0.25, 0.54],
  ].map(([x, y]) => new Vector3(x, y, -0.6));

  it("is down at it, and nearer on a narrow picture that shows a part", () => {
    const wide = readingOf(screen, 16 / 9, null);
    const phone = readingOf(screen, 390 / 844, COMPACT_ROOM);

    expect(wide.yawRadians).toBe(0);
    expect(Number.isFinite(wide.pitchRadians)).toBe(true);
    expect(wide.zoom).toBeGreaterThan(1);
    expect(phone.zoom).toBeGreaterThan(wide.zoom);
  });
});
