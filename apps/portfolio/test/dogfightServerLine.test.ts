import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ServerLine } from "@/dogfight/net/ServerLine";
import { dropToken, keepToken } from "@/dogfight/net/token";
import { beginSchoolDays } from "./flySchool";

beginSchoolDays();

/** A line that opens and shuts when it is told to. */
class Socket extends EventTarget {
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static readonly all: Socket[] = [];
  readonly said: string[] = [];
  readyState = 0;

  constructor() {
    super();
    Socket.all.push(this);
  }

  open(): void {
    this.readyState = Socket.OPEN;
    this.dispatchEvent(new Event("open"));
  }

  send(text: string): void {
    this.said.push(text);
  }

  close(): void {
    this.readyState = Socket.CLOSED;
    this.dispatchEvent(new Event("close"));
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  Socket.all.length = 0;
});
afterEach(() => vi.useRealTimers());

it("is opened anew for whoever the browser is by then", () => {
  keepToken("before");

  const line = new ServerLine("ws://server", { onMessage: () => {} });

  Socket.all[0]!.open();
  dropToken();
  line.renew();
  vi.advanceTimersByTime(1000);
  Socket.all[1]!.open();

  expect(Socket.all.map(({ said }) => JSON.parse(said[0]!) as unknown)).toEqual(
    [
      { type: "hello", token: "before" },
      { type: "hello", token: null },
    ],
  );
  expect(Socket.all).toHaveLength(2);
  line.close();
});
