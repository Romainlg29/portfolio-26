import { Lights } from "@aeronautic/lights";
import { Object3D, PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { describe, expect, it } from "vitest";
import { LampView } from "@/jet/LampView";

/** A renderer that only counts what it is asked to draw. */
const createRenderer = (width: number, height: number) => {
  const renderer = {
    drawCount: 0,
    getDrawingBufferSize: (size: { set: (x: number, y: number) => void }) =>
      size.set(width, height),
    setRenderTarget: () => {},
    render: () => {
      renderer.drawCount += 1;
    },
  };

  return renderer as typeof renderer & WebGPURenderer;
};

const createLamps = (view: LampView): Lights => {
  const lights = new Lights({
    airframe: { beams: [{ at: new Object3D(), lamp: "landing" }] },
    switches: { landing: false },
  });

  view.scene.add(lights.volumes);

  return lights;
};

describe("the lamps' picture", () => {
  it("is drawn again only when a lamp or the picture under it changes", () => {
    const renderer = createRenderer(1280, 720);
    const camera = new PerspectiveCamera();
    const view = new LampView();
    const lights = createLamps(view);

    view.update(renderer, camera, lights, 1);
    view.update(renderer, camera, lights, 1);
    expect(renderer.drawCount).toBe(1);

    lights.updateSwitches({ landing: true });
    view.update(renderer, camera, lights, 1);
    expect(renderer.drawCount).toBe(2);

    view.update(renderer, camera, lights, 2);
    view.update(renderer, camera, lights, 2);
    expect(renderer.drawCount).toBe(3);
  });

  it("has a beam in the very frame that switches it on", () => {
    const view = new LampView();
    const lights = createLamps(view);
    const beam = lights.volumes.children.find(
      ({ name }) => name === "LightsBeam",
    )!;

    // As aeronautic leaves a beam that is off
    beam.visible = false;
    lights.updateSwitches({ landing: true });
    view.update(createRenderer(1280, 720), new PerspectiveCamera(), lights, 1);

    expect(beam.visible).toBe(true);
  });

  it("does not grow with the window past what a lamp's disc needs", () => {
    const view = new LampView();
    const lights = createLamps(view);

    view.update(createRenderer(5120, 2880), new PerspectiveCamera(), lights, 1);

    expect([view.target.width, view.target.height]).toEqual([960, 540]);
  });
});
