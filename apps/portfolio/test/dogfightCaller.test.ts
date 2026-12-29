import { describe, expect, it } from "vitest";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { callAs, readCaller } from "@/dogfight/net/caller";
import { readMessage } from "@/dogfight/net/messages";
import { keepToken } from "@/dogfight/net/token";
import { beginSchoolDays } from "./flySchool";

beginSchoolDays();

describe("who asks the server", () => {
  it("is nobody until the server has said who", () => {
    expect(readCaller()).toBeNull();
  });

  it("is the pilot of the browser, by a token and without a cookie", () => {
    keepToken("secret");

    expect(callAs(readCaller()!)).toEqual({
      headers: { Authorization: "Bearer secret" },
    });
  });

  it("is the owner of the account, whatever the browser was before", () => {
    keepToken("secret");
    useDogfight.setState({ account: "signedIn" });

    expect(callAs(readCaller()!)).toEqual({
      credentials: "include",
      headers: {},
    });
  });

  it("has no account on a server from before there were any", () => {
    const pilot = {
      callsign: "Lynx",
      rating: 1500,
      deviation: 350,
      wins: 0,
      draws: 0,
      losses: 0,
    };
    const message = readMessage(
      JSON.stringify({ type: "welcome", pilot, token: null }),
    );

    expect(message).toMatchObject({ type: "welcome", account: "none" });
  });
});
