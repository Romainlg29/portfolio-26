import { useDogfight } from "../combat/useDogfight";
import { readToken } from "./token";

/** Who asks the server: whoever is signed in, or else the pilot of this browser. */
export type Caller = { type: "account" } | { type: "browser"; token: string };

/** What a request says of who asks. The browser has the cookie of an account to itself. */
export const callAs = (
  caller: Caller,
): Pick<RequestInit, "credentials"> & { headers: Record<string, string> } =>
  caller.type === "account"
    ? { credentials: "include", headers: {} }
    : { headers: { Authorization: `Bearer ${caller.token}` } };

/** Who the pilot is to the server, or null while it has not said. */
export const readCaller = (): Caller | null => {
  if (useDogfight.getState().account === "signedIn") return { type: "account" };

  const token = readToken();

  return token === null ? null : { type: "browser", token };
};
