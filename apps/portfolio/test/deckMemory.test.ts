import { beforeEach, expect, it, vi } from "vitest";
import { hasRunOut, noteBothKept } from "../src/deck/memoryGuard";

let page: EventTarget;

beforeEach(() => {
  const kept = new Map<string, string>();

  page = new EventTarget();
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, word: string) => kept.set(key, word),
    removeItem: (key: string) => kept.delete(key),
  });
});

it("knows a page that was closed for its memory, for the rest of the visit", () => {
  expect(hasRunOut()).toBe(false);
  noteBothKept();
  expect(hasRunOut()).toBe(true);
  expect(hasRunOut()).toBe(true);
});

it("takes no page for one that was left or that closed the fight", () => {
  const forget = noteBothKept();

  page.dispatchEvent(new Event("pagehide"));
  expect(hasRunOut()).toBe(false);

  page.dispatchEvent(new Event("pageshow"));
  forget();
  expect(hasRunOut()).toBe(false);
});
