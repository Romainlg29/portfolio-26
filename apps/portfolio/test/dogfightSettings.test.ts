import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLook } from "@/deck/useLook";
import { useControls } from "@/dogfight/input/useControls";
import type { Welcome } from "@/dogfight/net/messages";
import { useAids } from "@/dogfight/school/useAids";
import { SettingsSync } from "@/dogfight/settings/SettingsSync";
import { beginSchoolDays } from "./flySchool";

const ADDRESS = "wss://combat.example/v1/play";
/** Longer than a dial has to be at rest. */
const A_WHILE = 3000;

/** The account's settings, as the server keeps them. */
const server = new Map<string, unknown>();
const answer = vi.fn<typeof fetch>((_address, request) => {
  if (request?.method !== "POST") {
    return Promise.resolve(Response.json(Object.fromEntries(server)));
  }
  for (const [part, value] of Object.entries(
    JSON.parse(String(request.body)) as object,
  )) {
    server.set(part, value);
  }

  return Promise.resolve(new Response(null, { status: 204 }));
});
const sent = (): readonly string[] =>
  answer.mock.calls.flatMap(([, request]) =>
    request?.method === "POST"
      ? Object.keys(JSON.parse(String(request.body)) as object)
      : [],
  );

const welcome = (
  account: Welcome["account"],
  id: number | undefined = 7,
): Welcome => ({ account, pilot: { id } }) as Welcome;

let sync: SettingsSync;

beginSchoolDays();
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("addEventListener", vi.fn<() => void>());
  vi.stubGlobal("fetch", answer);
  answer.mockClear();
  server.clear();
  sync = new SettingsSync(ADDRESS);
});
afterEach(() => {
  sync.dispose();
  vi.useRealTimers();
});

describe("the settings of an account", () => {
  it("come from the first browser that is signed in", async () => {
    useAids.setState({ ghost: "off" });
    await sync.meet(welcome("signedIn"));

    expect(server.get("aids")).toEqual({
      ghost: "off",
      isCoached: true,
      planeVoice: "plane-9",
      instructorVoice: "instructor-1",
    });
  });

  it("are taken over by every other", async () => {
    useAids.setState({ ghost: "off" });
    server.set("aids", { ghost: "instructor", isCoached: false });
    server.set("look", { paint: "ocean", visor: "amber" });
    await sync.meet(welcome("signedIn"));

    expect(useAids.getState().ghost).toBe("instructor");
    expect(useLook.getState().visor).toBe("amber");
    expect(sent()).toEqual([]);
  });

  it("follow what is changed, once it has come to rest", async () => {
    await sync.meet(welcome("signedIn"));
    answer.mockClear();
    useControls.setState({ mouseSpeed: 1.1 });
    useControls.setState({ mouseSpeed: 1.2 });
    await vi.advanceTimersByTimeAsync(A_WHILE);

    expect(sent()).toEqual(["controls"]);
    expect(server.get("controls")).toMatchObject({ mouseSpeed: 1.2 });
  });

  it("keep what was changed off the net, and only that", async () => {
    useAids.setState({ ghost: "off" });
    server.set("look", { paint: "ocean", visor: "amber" });
    await sync.meet(welcome("signedIn"));
    answer.mockRejectedValueOnce(new Error("Off the net"));
    useAids.setState({ ghost: "best" });
    await vi.advanceTimersByTimeAsync(A_WHILE);
    sync.dispose();

    // Meanwhile, in another browser
    server.set("aids", { ghost: "instructor", isCoached: true });
    server.set("look", { paint: "gold", visor: "rose" });
    sync = new SettingsSync(ADDRESS);
    await sync.meet(welcome("signedIn"));

    expect(server.get("aids")).toMatchObject({ ghost: "best" });
    expect(useLook.getState()).toMatchObject({ paint: "gold", visor: "rose" });
  });
});

describe("settings that are not the account's", () => {
  it("are not mixed up with those of somebody else", async () => {
    useAids.setState({ ghost: "off" });
    await sync.meet(welcome("signedIn"));
    useAids.setState({ ghost: "best" });
    server.set("aids", { ghost: "instructor", isCoached: true });
    await sync.meet(welcome("signedIn", 8));

    expect(useAids.getState().ghost).toBe("instructor");
  });

  it("stay in the browser of whoever is signed out", async () => {
    await sync.meet(welcome("signedIn"));
    await sync.meet(welcome("signedOut"));
    answer.mockClear();
    useAids.setState({ ghost: "off" });
    await vi.advanceTimersByTimeAsync(A_WHILE);

    expect(answer).not.toHaveBeenCalled();
    expect(localStorage.getItem("account-settings")).toBeNull();
    expect(useAids.getState().ghost).toBe("off");
  });

  it("do no harm when they are nonsense", async () => {
    server.set("controls", { mouseSpeed: "fast", bindings: { fire: [1] } });
    await sync.meet(welcome("signedIn"));

    expect(useControls.getState().mouseSpeed).toBe(1);
  });
});
