import * as z from "zod/mini";
import { dropToken, readToken } from "@/dogfight/net/token";
import { askAccount } from "./accountServer";
import { keepFile } from "./keepFile";
import { makePasskey, nameOfDevice, showPasskey } from "./askPasskey";
import { surely } from "./surely";
import { attempt, refresh, useAccount } from "./useAccount";

const withCodes = z.object({ recoveryCodes: z.array(z.string()) });

const showCodes = (answer: unknown): void =>
  useAccount.setState({ codes: z.parse(withCodes, answer).recoveryCodes });

/** The owner has them, and nobody sees them again. */
export const keepCodes = (): void =>
  useAccount.setState({ codes: null, word: null });

export const createAccount = (username: string): void =>
  void attempt(async () => {
    const answer = await makePasskey(nameOfDevice(), {
      path: "/create",
      body: { username },
      token: readToken(),
    });

    dropToken();
    showCodes(answer);
    await refresh();

    return null;
  });

export const signIn = (): void =>
  void attempt(async () => {
    await showPasskey("/sign-in");
    await refresh();

    return null;
  });

export const recover = (code: string): void =>
  void attempt(async () => {
    await makePasskey(nameOfDevice(), { path: "/recover", body: { code } });
    await refresh();

    return "You are back, with a new passkey. That code is used up, and every other browser is signed out.";
  });

export const addPasskey = (): void =>
  void attempt(async () => {
    await surely(() => makePasskey(nameOfDevice(), { path: "/passkeys" }));
    await refresh();

    return "The passkey was added.";
  });

export const removePasskey = (id: number): void =>
  void attempt(async () => {
    await surely(() => askAccount(`/passkeys/${id}/remove`));
    await refresh();

    return "The passkey was removed, and every other browser is signed out.";
  });

export const renewCodes = (): void =>
  void attempt(async () => {
    showCodes(await surely(() => askAccount("/recovery-codes")));
    await refresh();

    return null;
  });

export const changeUsername = (username: string): void =>
  void attempt(async () => {
    await surely(() => askAccount("/username", { username }));
    await refresh();

    return "You have a new username.";
  });

export const exportAccount = (): void =>
  void attempt(async () => {
    const all = await surely(() => askAccount("/export"));

    keepFile("account.json", JSON.stringify(all, null, 2));

    return "All that is kept of you is in account.json.";
  });

const leave = (path: string, word: string): void =>
  void attempt(async () => {
    await surely(() => askAccount(path));
    await refresh();

    return word;
  });

export const signOut = (): void => leave("/sign-out", "You are signed out.");

export const signOutEverywhere = (): void =>
  leave("/sign-out-everywhere", "You are signed out in every browser.");

export const deleteAccount = (): void =>
  leave("/delete", "Your account is deleted.");
