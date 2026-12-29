import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdSeatKey, pressSeatKey } from "../src/dogfight/seat/seatKeys";
import { type FlyingSeat, takeSeat } from "../src/jet/cockpit/seat";
import { isOn, switchTo, useCockpit } from "../src/jet/cockpit/useCockpit";
import { SCALES_METERS, useSensors } from "../src/jet/sensors";

const act = vi.fn<FlyingSeat["act"]>();
const arm = vi.fn<FlyingSeat["arm"]>();
const toggleBrake = vi.fn<FlyingSeat["toggleBrake"]>(() => true);
let leave = (): void => undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  switchTo("master-arm", true);
  leave = takeSeat({
    act,
    arm,
    toggleBrake,
    readIsBrakeOut: () => false,
    readRadar: () => "search",
  } as unknown as FlyingSeat);
});

afterEach(() => {
  leave();
  vi.useRealTimers();
});

describe("the keys of the cockpit", () => {
  it("open the tabs by their place, and go round them", () => {
    pressSeatKey("showPage2");
    const second = useCockpit.getState().page;

    pressSeatKey("showPage1");
    expect(useCockpit.getState().page).not.toBe(second);
    pressSeatKey("nextPage");
    expect(useCockpit.getState().page).toBe(second);
  });

  it("move the switches that a hand would", () => {
    pressSeatKey("toggleMasterArm");
    pressSeatKey("toggleBrake");
    pressSeatKey("switchRadar");

    expect(isOn("master-arm")).toBe(false);
    expect(arm).toHaveBeenCalledWith(false);
    expect(toggleBrake).toHaveBeenCalledOnce();
    expect(act).toHaveBeenCalledWith("switchRadar");
  });

  it("change how far the radar looks", () => {
    useSensors.setState({ scaleMeters: SCALES_METERS[1] });
    pressSeatKey("longerRange");

    expect(useSensors.getState().scaleMeters).toBe(SCALES_METERS[2]);
  });

  it("eject only when pressed twice", () => {
    pressSeatKey("eject");
    expect(act).not.toHaveBeenCalled();
    pressSeatKey("eject");
    expect(act).toHaveBeenCalledWith("giveUp");
  });
});

describe("a view of the helmet that is held", () => {
  const helmet = {
    helmetMarks: true,
    seeThrough: false,
    nightView: true,
    thermalView: false,
  };

  beforeEach(() => {
    leave();
    Object.assign(helmet, { helmetMarks: true, nightView: true });
    leave = takeSeat({
      act: (setting: keyof typeof helmet) => {
        const isOnNow = !helmet[setting];

        // Either camera puts the other away, as in the helmet itself
        if (setting === "nightView") helmet.thermalView = false;
        if (setting === "thermalView") helmet.nightView = false;
        helmet[setting] = isOnNow;
      },
      readHelmet: () => helmet,
    } as unknown as FlyingSeat);
  });

  it("gives back the camera that it took the place of", () => {
    holdSeatKey("thermalView", true);
    expect(helmet).toMatchObject({ thermalView: true, nightView: false });
    holdSeatKey("thermalView", false);
    expect(helmet).toMatchObject({ thermalView: false, nightView: true });
  });

  it("hides the symbology meanwhile", () => {
    holdSeatKey("helmetMarks", true);
    expect(helmet.helmetMarks).toBe(false);
    holdSeatKey("helmetMarks", false);
    expect(helmet.helmetMarks).toBe(true);
  });
});

describe("the air brake's key, held", () => {
  it("moves the brake only where it is not there yet", () => {
    let isOut = false;

    leave();
    leave = takeSeat({
      toggleBrake: () => (isOut = !isOut),
      readIsBrakeOut: () => isOut,
    } as unknown as FlyingSeat);

    holdSeatKey("toggleBrake", true);
    expect(isOut).toBe(true);
    // Taken in by a hand in the cockpit
    isOut = false;
    holdSeatKey("toggleBrake", false);
    expect(isOut).toBe(false);
  });
});
