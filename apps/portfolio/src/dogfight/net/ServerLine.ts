import type { Line, LineListener } from "./Line";
import { type PilotMessage, readMessage } from "./messages";

const TOKEN_KEY = "dogfight-token";
/** The server lets a line go that says nothing for 90 s. */
const SAY_HERE_MILLISECONDS = 30_000;
const FIRST_RETRY_MILLISECONDS = 500;
const LONGEST_RETRY_MILLISECONDS = 8000;

/** Who the pilot is to the server, as an earlier visit was told. */
export const readToken = (): string | null => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

/** Keeps who the pilot is, for a visit to come, if the browser lets it. */
const keepToken = (token: string): void => {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // The rating then lasts as long as the page
  }
};

/** The line to the combat server. When it is cut it opens again by itself. */
export class ServerLine implements Line {
  protected readonly _address: string;
  protected readonly _listener: LineListener;
  protected readonly _here: ReturnType<typeof setInterval>;
  protected _socket: WebSocket | null = null;
  protected _token = readToken();
  protected _retryMilliseconds = FIRST_RETRY_MILLISECONDS;
  protected _retry: ReturnType<typeof setTimeout> | undefined;
  protected _isWanted = true;

  constructor(address: string, listener: LineListener) {
    this._address = address;
    this._listener = listener;
    this._here = setInterval(
      () => this.send({ type: "here" }),
      SAY_HERE_MILLISECONDS,
    );
    this._open();
  }

  send(message: PilotMessage): void {
    if (this._socket?.readyState === WebSocket.OPEN) {
      this._socket.send(JSON.stringify(message));
    }
  }

  close(): void {
    this._isWanted = false;
    clearInterval(this._here);
    clearTimeout(this._retry);
    this._socket?.close();
  }

  protected _open(): void {
    const socket = new WebSocket(this._address);

    this._socket = socket;
    socket.addEventListener("open", () =>
      this.send({ type: "hello", token: this._token }),
    );
    socket.addEventListener("message", ({ data }) => this._hear(String(data)));
    socket.addEventListener("close", () => this._reopen());
  }

  protected _hear(text: string): void {
    const message = readMessage(text);

    if (!message) return;

    if (message.type === "welcome") {
      this._retryMilliseconds = FIRST_RETRY_MILLISECONDS;
      if (message.token !== null) {
        this._token = message.token;
        keepToken(message.token);
      }
    }
    // Coming back would throw out in turn whoever has taken over
    if (message.type === "refused" && message.reason === "takenOver") {
      this._isWanted = false;
    }

    this._listener.onMessage(message);
    if (message.type === "welcome") this._listener.onOpen?.(true);
  }

  protected _reopen(): void {
    this._listener.onOpen?.(false);
    if (!this._isWanted) return;

    this._retry = setTimeout(() => this._open(), this._retryMilliseconds);
    this._retryMilliseconds = Math.min(
      this._retryMilliseconds * 2,
      LONGEST_RETRY_MILLISECONDS,
    );
  }
}
