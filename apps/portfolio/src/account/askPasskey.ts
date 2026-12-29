import * as z from "zod/mini";
import { askAccount, Refused } from "./accountServer";

const asked = z.object({ ticket: z.string(), publicKey: z.looseObject({}) });

/** Whether this browser can keep passkeys, and speaks of them as the server does. */
export const canPasskeys = (): boolean =>
  typeof PublicKeyCredential === "function" &&
  "parseCreationOptionsFromJSON" in PublicKeyCredential &&
  "toJSON" in PublicKeyCredential.prototype;

/** The browser says the same of whoever gives up, takes too long or has none. */
const reasonOf = (error: unknown): string => {
  const { name } = error as DOMException;

  return name === "InvalidStateError" ? "alreadyThere" : "notShown";
};

const written = async (asking: Promise<Credential | null>): Promise<object> => {
  let credential: Credential | null;

  try {
    credential = await asking;
  } catch (error) {
    throw new Refused(reasonOf(error));
  }

  if (!(credential instanceof PublicKeyCredential)) {
    throw new Refused("notShown");
  }

  return credential.toJSON() as object;
};

type Asking = {
  /** The address, without `/begin` and `/finish` */
  path: string;
  /** What the question is asked with */
  body?: object;
  token?: string | null;
};

/** Has the visitor's device make a new passkey, and returns what the server says to it. */
export const makePasskey = async (
  name: string,
  { path, body, token = null }: Asking,
): Promise<unknown> => {
  if (!canPasskeys()) throw new Refused("noPasskeys");

  const { ticket, publicKey } = z.parse(
    asked,
    await askAccount(`${path}/begin`, body),
  );
  const credential = await written(
    navigator.credentials.create({
      publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(
        publicKey as unknown as PublicKeyCredentialCreationOptionsJSON,
      ),
    }),
  );

  return askAccount(`${path}/finish`, { ticket, credential, name }, token);
};

/** Has the visitor show a passkey. */
export const showPasskey = async (path: string): Promise<unknown> => {
  if (!canPasskeys()) throw new Refused("noPasskeys");

  const { ticket, publicKey } = z.parse(
    asked,
    await askAccount(`${path}/begin`),
  );
  const credential = await written(
    navigator.credentials.get({
      publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(
        publicKey as unknown as PublicKeyCredentialRequestOptionsJSON,
      ),
    }),
  );

  return askAccount(`${path}/finish`, { ticket, credential });
};

const DEVICES = [
  { name: "iPhone", test: /iPhone/ },
  { name: "iPad", test: /iPad/ },
  { name: "Quest", test: /OculusBrowser|Quest/ },
  { name: "Android", test: /Android/ },
  { name: "Mac", test: /Macintosh/ },
  { name: "Windows", test: /Windows/ },
  { name: "Linux", test: /Linux/ },
] as const;

/** What the owner will know a passkey by that is made here. */
export const nameOfDevice = (userAgent = navigator.userAgent): string =>
  DEVICES.find(({ test }) => test.test(userAgent))?.name ?? "Passkey";
