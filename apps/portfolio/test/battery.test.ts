import { beforeEach, describe, expect, it } from "vitest";
import {
  followBattery,
  isBatteryLow,
  sparingRatio,
  useBattery,
} from "@/quality/battery";

class FakeBattery extends EventTarget {
  charging = false;
  level = 1;

  change(state: Partial<Pick<FakeBattery, "charging" | "level">>): void {
    Object.assign(this, state);
    this.dispatchEvent(new Event("levelchange"));
    this.dispatchEvent(new Event("chargingchange"));
  }
}

beforeEach(() => useBattery.setState({ isLow: false }));

describe("a low battery", () => {
  it("is one that nothing charges", () => {
    const battery = new FakeBattery();

    followBattery(battery);
    expect(isBatteryLow()).toBe(false);
    battery.change({ level: 0.15 });
    expect(isBatteryLow()).toBe(true);
    battery.change({ charging: true });
    expect(isBatteryLow()).toBe(false);
  });

  it("is known from the start", () => {
    const battery = new FakeBattery();

    battery.level = 0.05;
    followBattery(battery);
    expect(isBatteryLow()).toBe(true);
  });

  it("has fewer pixels, but one for each of the page's at least", () => {
    expect(sparingRatio(2, 2)).toBeCloseTo(1.44);
    expect(sparingRatio(1.2, 2)).toBe(1.2);
    expect(sparingRatio(1, 1)).toBe(1);
  });
});
