import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PLACES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];

type Message = {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { message: string };
};

type Asked = {
  resolve: (result: Record<string, unknown>) => void;
  reject: (error: Error) => void;
};

/** A page of a browser, spoken to by Chrome's own protocol. */
export class Page {
  /** What the page or its browser complained of */
  readonly complaints: string[] = [];

  protected readonly _socket: WebSocket;
  protected readonly _asked = new Map<number, Asked>();
  protected _count = 0;

  constructor(socket: WebSocket) {
    this._socket = socket;
    socket.addEventListener("message", ({ data }) =>
      this._read(JSON.parse(String(data)) as Message),
    );
  }

  static async open(address: string): Promise<Page> {
    const socket = new WebSocket(address);

    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });

    return new Page(socket);
  }

  send(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>> {
    this._count += 1;

    const id = this._count;

    this._socket.send(JSON.stringify({ id, method, params }));

    return new Promise((resolve, reject) => {
      this._asked.set(id, { resolve, reject });
    });
  }

  /** What an expression is worth in the page, once it is settled. */
  async evaluate<Value>(expression: string): Promise<Value> {
    const { result, exceptionDetails } = (await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })) as { result: { value: Value }; exceptionDetails?: { text: string } };

    if (exceptionDetails) throw new Error(exceptionDetails.text);

    return result.value;
  }

  protected _read({ id, method, params, result, error }: Message): void {
    if (method === "Log.entryAdded") {
      const { text } = (params as { entry: { text: string } }).entry;

      this.complaints.push(text);
    }
    if (method === "Runtime.consoleAPICalled" && params?.type === "error") {
      const said = params.args as { value?: unknown; description?: string }[];

      this.complaints.push(
        said.map(({ value, description }) => description ?? value).join(" "),
      );
    }
    if (id === undefined) return;

    const asked = this._asked.get(id);

    this._asked.delete(id);
    if (error) asked?.reject(new Error(error.message));
    else asked?.resolve(result ?? {});
  }
}

/** The address Chrome listens on, which it writes when it starts. */
const readAddress = (browser: ChildProcess): Promise<string> =>
  new Promise((resolve, reject) => {
    let written = "";

    browser.stderr!.on("data", (chunk: Buffer) => {
      written += chunk.toString();

      const address = /ws:\/\/([\w.:[\]-]+)\//.exec(written)?.[1];

      if (address !== undefined) resolve(address);
    });
    browser.once("error", reject);
    browser.once("exit", () => reject(new Error(`Chrome stopped: ${written}`)));
  });

/**
 * Runs some work with a page of a hidden Chrome, new to everything.
 * `CHROME` says where it is, and `CHROME_FLAGS` what else to start it with.
 */
export const withPage = async (
  size: { width: number; height: number },
  work: (page: Page) => Promise<void>,
): Promise<void> => {
  const path = process.env.CHROME ?? PLACES.find((place) => existsSync(place));

  if (path === undefined) {
    throw new Error("No Chrome found: give its path in CHROME");
  }

  const profile = mkdtempSync(join(tmpdir(), "portfolio-check-"));
  const browser = spawn(
    path,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      "--no-first-run",
      // The hangar has sound, and who runs this has ears
      "--mute-audio",
      "--enable-unsafe-webgpu",
      `--user-data-dir=${profile}`,
      `--window-size=${size.width},${size.height}`,
      ...(process.env.CHROME_FLAGS?.split(" ") ?? []),
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );

  const stopped = new Promise((resolve) => {
    browser.once("exit", resolve);
  });

  try {
    const host = await readAddress(browser);
    const pages = (await (await fetch(`http://${host}/json`)).json()) as {
      type: string;
      webSocketDebuggerUrl: string;
    }[];
    const { webSocketDebuggerUrl: address } = pages.find(
      ({ type }) => type === "page",
    )!;

    await work(await Page.open(address));
  } finally {
    browser.kill();
    await stopped;
    // Its other processes may still be writing there
    rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 9,
      retryDelay: 200,
    });
  }
};
