import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Overview } from "@/account/accountServer";
import { useAccount } from "@/account/useAccount";
import { hearOnBoard } from "@/dogfight/board/hearOnBoard";
import { pressKey } from "@/dogfight/board/pressKey";
import { readBoard, toBoard } from "@/dogfight/board/readBoard";
import {
  type AccountField,
  openPage,
  useBoard,
} from "@/dogfight/board/useBoard";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import {
  COMPACT_ROOM,
  FLYING_ROOM,
  SIDEWAYS_ROOM,
  WORN_ROOM,
} from "@/jet/cockpit/pages/boardLayout";
import { expectToFit } from "./expectToFit";

const CODE = "ABCDE-FGHJK-MNPQR-STUVW";
const LONGEST = "Wwwwwwwwwwwwwwwwwwww";
const TROUBLE =
  "The two devices have to be on the same Wi-Fi. A VPN or iCloud Private Relay gets in the way.";

const OWNER: Overview = {
  username: LONGEST,
  createdAt: 0,
  passkeys: [{ id: 1, name: "iPhone", addedAt: 0, usedAt: 0 }],
  recoveryCodes: 10,
  sessions: 3,
};
const dogfight = {} as Dogfight;

const read = (shape: "wide" | "upright" | "sideways" | "worn") =>
  toBoard(
    readBoard({
      dogfight,
      isCompact: shape === "upright" || shape === "sideways",
      isSideways: shape === "sideways",
      isWorn: shape === "worn",
      layout: null,
    }),
  );

const idsOn = (shape: Parameters<typeof read>[0]): readonly string[] => {
  const { tabs, groups } = read(shape);

  return [...groups.flatMap(({ keys }) => keys), ...tabs].map(({ id }) => id);
};

const expectToFitAnywhere = (): void => {
  expectToFit(read("wide"), FLYING_ROOM);
  expectToFit(read("upright"), COMPACT_ROOM);
  expectToFit(read("sideways"), SIDEWAYS_ROOM);
  expectToFit(read("worn"), WORN_ROOM);
};

const type = (field: AccountField): void => useBoard.setState({ field });

beforeEach(() => {
  vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("document", { fullscreenEnabled: true });
  vi.stubGlobal("window", { parent: { document } });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("AudioContext", vi.fn());
  vi.stubGlobal(
    "PublicKeyCredential",
    class {
      static parseCreationOptionsFromJSON(): void {}
      toJSON(): void {}
    },
  );
  useDogfight.setState(useDogfight.getInitialState());
  useAccount.setState(useAccount.getInitialState());
  openPage("account");
});
afterEach(() => vi.unstubAllGlobals());

describe("the way to the account", () => {
  it("is on the first page, whatever the server has said by then", () => {
    openPage("fight");

    for (const account of ["none", "signedOut", "signedIn"] as const) {
      useDogfight.setState({ account });
      expect(idsOn("upright")).toContain("tab-account");
      expect(idsOn("worn")).toContain("tab-account");
    }
    expectToFitAnywhere();
  });
});

describe("the account on the cockpit's screen", () => {
  it.each(["none", "unreachable", "signedOut", null] as const)(
    "fits, and has the web page to fall back on, while it is %s",
    (status) => {
      useAccount.setState({ status, word: { text: TROUBLE, isTrouble: true } });

      expectToFitAnywhere();
      expect(idsOn("wide")).toContain("account-page");
      expect(idsOn("worn")).not.toContain("account-page");
    },
  );

  it("offers a passkey only where the browser can show one", () => {
    useAccount.setState({ status: "signedOut" });
    expect(idsOn("wide")).toContain("sign-in");
    expect(idsOn("worn")).toEqual(["show-code"]);

    vi.stubGlobal("PublicKeyCredential", null);
    expect(idsOn("wide")).toEqual(["show-code", "account-page"]);
  });

  it("fits for its owner, a guest, and both kinds of code", () => {
    useAccount.setState({ status: "signedIn", overview: OWNER });
    expectToFitAnywhere();
    expect(idsOn("worn")).toEqual(["sign-out"]);

    pressKey(dogfight, "let-in-headset");
    expect(idsOn("wide")).toContain("show-offer");
    expectToFitAnywhere();
    pressKey(dogfight, "back");
    expect(idsOn("wide")).toContain("let-in-headset");

    useAccount.setState({ guest: { code: "ABCDEFGH", name: "Quest" } });
    expectToFitAnywhere();
    useAccount.setState({ link: "ABCDEFGH" });
    expectToFitAnywhere();
    expect(read("wide").hero?.text).toBe("ABCD-EFGH");
    useAccount.setState({ codes: Array.from({ length: 10 }, () => CODE) });
    expectToFitAnywhere();
  });

  it.each(["create", "recover", "rename", "letIn"] as const)(
    "has room to type for %s",
    (field) => {
      const isOwner = field === "rename" || field === "letIn";

      useAccount.setState(
        isOwner
          ? { status: "signedIn", overview: OWNER }
          : { status: "signedOut" },
      );
      type(field);
      expect(read("wide").listens).toBe("letters");
      expectToFitAnywhere();
      useBoard.setState({ code: LONGEST });
      expectToFitAnywhere();
      useAccount.setState({ word: { text: TROUBLE, isTrouble: true } });
      expectToFitAnywhere();
    },
  );
});

describe("typing for the account", () => {
  beforeEach(() => useAccount.setState({ status: "signedOut" }));

  it("takes only what a name is made of, and no more than it has", () => {
    type("create");
    for (const text of ["K", "é", "e", "!", "-", "7"]) {
      hearOnBoard(dogfight, { code: "", text });
    }
    pressKey(dogfight, "letter-_");
    expect(useBoard.getState().code).toBe("Ke-7_");

    hearOnBoard(dogfight, { code: "Backspace", text: "Backspace" });
    expect(useBoard.getState().code).toBe("Ke-7");

    hearOnBoard(dogfight, { code: "Paste", text: "x".repeat(50) });
    expect(useBoard.getState().code).toHaveLength(20);
  });

  it("reads a recovery code however it is pasted", () => {
    type("recover");
    hearOnBoard(dogfight, { code: "Paste", text: ` ${CODE.toLowerCase()}\n` });

    expect(read("wide").title).toBe(CODE);
  });

  it("asks nothing of whoever is somebody else by now", () => {
    type("rename");

    expect(read("wide").listens).toBeNull();
  });
});
