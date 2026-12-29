import { encodeQR } from "qr";
import { decodeQR } from "qr/decode.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Refused } from "@/account/accountServer";
import { openCamera, pickCamera } from "@/account/scan/headsetCamera";
import { canScan } from "@/account/scan/scan";
import { useAccount } from "@/account/useAccount";
import type { Board } from "@/deck/board";
import { pressWornAccount, readWornAccount } from "@/deck/wornAccount";
import { describeReason } from "@/account/reasons";
import { WORN_ROOM } from "@/jet/cockpit/pages/boardLayout";
import { expectToFit } from "./expectToFit";

const CODE = "ABCDEFGHJKMNPQRSTUVW";
const AVATAR = { label: "camera 0, facing front", deviceId: "avatar" };
const LEFT = { label: "camera 1, facing back", deviceId: "left" };
const RIGHT = { label: "camera 2, facing back", deviceId: "right" };

type Camera = typeof AVATAR;

/** A headset's cameras: which it lists, and which it gives to who asks for any. */
const wear = (listed: readonly Camera[], given: Camera | Error) => {
  const stopped = vi.fn<(label: string) => void>();
  const streamOf = ({ label }: Camera) => {
    const tracks = [{ label, stop: () => stopped(label) }];

    return { getTracks: () => tracks, getVideoTracks: () => tracks };
  };
  const getUserMedia = vi.fn(
    ({ video }: { video: { deviceId?: { exact: string } } }) => {
      if (given instanceof Error) return Promise.reject(given);

      const named = listed.find(
        ({ deviceId }) => deviceId === video.deviceId?.exact,
      );

      return Promise.resolve(streamOf(named ?? given));
    },
  );

  vi.stubGlobal("navigator", {
    xr: {},
    userAgent: "Quest 3 OculusBrowser/41",
    mediaDevices: {
      getUserMedia,
      enumerateDevices: () =>
        Promise.resolve(listed.map((one) => ({ ...one, kind: "videoinput" }))),
    },
  });

  return { stopped };
};

const refusalOf = async (): Promise<string> => {
  const asking = openCamera().catch((error: unknown) => error);

  await vi.runAllTimersAsync();

  return ((await asking) as Refused).reason;
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  useAccount.setState(useAccount.getInitialState());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the camera of a headset", () => {
  it("is one that sees the room, however a browser names it", () => {
    expect(pickCamera([AVATAR, LEFT, RIGHT])).toBe(LEFT);
    expect(pickCamera([AVATAR, { label: "camera 2 1" }])?.label).toBe(
      "camera 2 1",
    );
    expect(pickCamera([AVATAR])).toBeNull();
    // Not named before one is allowed
    expect(pickCamera([{ label: "" }])).toBeNull();
  });

  it("is asked for by its name, if the avatar's is given first", async () => {
    const { stopped } = wear([AVATAR, LEFT, RIGHT], AVATAR);
    const asking = openCamera();

    await vi.runAllTimersAsync();
    expect((await asking).getVideoTracks()[0]?.label).toBe(LEFT.label);
    expect(stopped).toHaveBeenCalledExactlyOnceWith(AVATAR.label);
  });

  it("says why there is none, and leaves no other one on", async () => {
    const { stopped } = wear([AVATAR], AVATAR);

    expect(await refusalOf()).toBe("noCamera");
    expect(stopped).toHaveBeenCalledOnce();

    wear([], Object.assign(new Error(), { name: "NotAllowedError" }));
    expect(await refusalOf()).toBe("cameraBlocked");
  });
});

describe("the QR code", () => {
  it("is the smallest there is, and says what the server drew", () => {
    const rows = encodeQR(CODE, "raw", { ecc: "medium", border: 4 });

    expect(rows).toHaveLength(21 + 2 * 4);

    const size = 29 * 6;
    const data = new Uint8ClampedArray(size * size * 4).fill(255);

    for (let i = 0; i < size * size; i += 1) {
      const x = Math.floor((i % size) / 6);
      const y = Math.floor(i / size / 6);

      if (rows[y]?.[x] === true) data.fill(0, i * 4, i * 4 + 3);
    }
    expect(decodeQR({ width: size, height: size, data })).toBe(CODE);
  });
});

describe("the account in a headset", () => {
  const board = (): Board => ({
    progress: null,
    hero: null,
    tabs: [],
    entries: [],
    pilots: [],
    listens: null,
    isCompact: false,
    isSideways: false,
    isWorn: true,
    ...readWornAccount(),
  });
  const idsShown = () =>
    board().groups.flatMap(({ keys }) => keys.map(({ id }) => id));

  it("offers the camera beside the code, where there is one", () => {
    wear([], AVATAR);
    useAccount.setState({ status: "signedOut" });
    expect(canScan()).toBe(true);
    expect(idsShown()).toEqual(["account-scan", "account-show-code"]);
    expectToFit(board(), WORN_ROOM);

    vi.stubGlobal("navigator", { userAgent: "iPhone", mediaDevices: {} });
    expect(idsShown()).toEqual(["account-show-code"]);
  });

  it.each(["noCamera", "cameraBlocked", "cameraBusy"])(
    "has room to say %s",
    (reason) => {
      const word = { text: describeReason(reason), isTrouble: true };

      wear([], AVATAR);
      useAccount.setState({ status: "signedOut", word });
      expectToFit(board(), WORN_ROOM);
    },
  );

  it("shows what the camera sees until one goes back", () => {
    wear([], AVATAR);
    useAccount.setState({ status: "signedOut", scan: "asking" });
    expectToFit(board(), WORN_ROOM);
    useAccount.setState({ scan: "looking" });
    expectToFit(board(), WORN_ROOM);
    expect(board().hero?.picture).toBe("camera");

    pressWornAccount("account-shut");
    expect(useAccount.getState().scan).toBeNull();
  });
});
