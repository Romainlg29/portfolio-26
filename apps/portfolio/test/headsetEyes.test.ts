import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawsByWebGL } from "@/dogfight/drawsByWebGL";
import { reverseDepth, seeAll } from "@/headset/eyes";

const QUEST =
  "Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 OculusBrowser/41.0 Chrome/138.0 VR Safari/537.36";

afterEach(() => vi.unstubAllGlobals());

describe("the eyes of a headset", () => {
  it("keep their depth the other way round: near is 1, far is 0", () => {
    const eye = new PerspectiveCamera(90, 1, 0.1, 1000);
    const depthAt = (meters: number) =>
      new Vector3(0, 0, -meters).applyMatrix4(eye.projectionMatrix).z;

    reverseDepth(eye, 0.1, 1000);
    expect(depthAt(0.1)).toBeCloseTo(1);
    expect(depthAt(1000)).toBeCloseTo(0);
  });

  it("are both within what the land is chosen by", () => {
    const eye = new PerspectiveCamera(90, 1, 0.1, 1000);

    // Looks farther out to one side, as each eye does
    eye.projectionMatrix.makePerspective(-0.14, 0.09, 0.1, -0.12, 0.1, 1000);

    const both = new PerspectiveCamera();

    seeAll(both, [eye]);

    const up = Math.tan((both.fov * Math.PI) / 360);

    expect(up).toBeCloseTo(1.2);
    expect(up * both.aspect).toBeCloseTo(1.4);
  });
});

describe("what a visitor's browser is drawn by", () => {
  const visit = (userAgent: string, address: string, extra = {}) => {
    vi.stubGlobal("navigator", { userAgent, ...extra });
    vi.stubGlobal("location", { href: `https://site.test${address}` });
  };

  it("is WebGL on a Quest, and nowhere else unless asked for", () => {
    visit(QUEST, "/dogfight/", { xr: {} });
    expect(drawsByWebGL()).toBe(true);

    // Chrome on a desk has WebXR too
    visit("Mozilla/5.0 Chrome/138.0 Safari/537.36", "/dogfight/", { xr: {} });
    expect(drawsByWebGL()).toBe(false);

    visit("Mozilla/5.0 Safari/605.1.15", "/dogfight/?renderer=webgl");
    expect(drawsByWebGL()).toBe(true);
  });
});
