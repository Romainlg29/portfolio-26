import { type Camera, PerspectiveCamera, Scene, Vector3 } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { describe, expect, it } from "vitest";
import { PlanarReflection, REFLECTION_HEIGHT } from "@/hangar/PlanarReflection";

const FLOOR = -2.4;

/** A renderer that only keeps the cameras it is given. */
const createRenderer = () => {
  const cameras: Camera[] = [];
  const renderer = {
    getDrawingBufferSize: (size: { set: (x: number, y: number) => void }) =>
      size.set(1280, 720),
    setRenderTarget: () => {},
    render: (_scene: Scene, camera: Camera) => {
      cameras.push(camera.clone());
    },
  } as unknown as WebGPURenderer;

  return { renderer, cameras };
};

const createCamera = (from: Vector3, to: Vector3): PerspectiveCamera => {
  const camera = new PerspectiveCamera(35, 16 / 9);

  camera.position.copy(from);
  camera.lookAt(to);
  camera.updateMatrixWorld();

  return camera;
};

const jet = new Vector3(0.5, 0.3, -1);

/** Where the jet's reflection should be: the jet itself, under the floor. */
const expectMirrored = (seen: Camera, camera: Camera): void => {
  const under = jet.clone().setY(2 * FLOOR - jet.y);
  const reflected = jet.clone().project(seen);
  const expected = under.project(camera);

  expect(reflected.x).toBeCloseTo(-expected.x, 5);
  // Its top is the window's, and its bottom lower
  expect((reflected.y - 1) * REFLECTION_HEIGHT).toBeCloseTo(expected.y - 1, 5);
};

describe("the floor's reflection", () => {
  it("is right in the first frame after the camera cuts elsewhere", () => {
    const { renderer, cameras } = createRenderer();
    const reflection = new PlanarReflection(FLOOR, 0.5);
    const scene = new Scene();
    const atJet = createCamera(new Vector3(-7.2, -1, -15.7), jet);
    const atDesk = createCamera(new Vector3(-7.4, -1, -20), jet);

    reflection.update(renderer, scene, atJet);
    reflection.update(renderer, scene, atDesk);

    expectMirrored(cameras[0]!, atJet);
    expectMirrored(cameras[1]!, atDesk);
  });

  it("says how steeply it is looked at, for its blur to be as wide", () => {
    const { renderer } = createRenderer();
    const reflection = new PlanarReflection(FLOOR, 0.5);
    const from = (heightMeters: number): number => {
      const eye = new Vector3(0, jet.y + heightMeters, -13);

      reflection.update(renderer, new Scene(), createCamera(eye, jet));

      return reflection.steepness;
    };

    expect(from(0)).toBeCloseTo(0, 5);
    expect(from(12)).toBeGreaterThan(0.6);
    // Looked up from below the jet, it is no steeper than level
    expect(from(-2)).toBe(0);
  });

  it("is drawn again only when something moved", () => {
    const { renderer, cameras } = createRenderer();
    const reflection = new PlanarReflection(FLOOR, 0.5);
    const scene = new Scene();
    const camera = createCamera(new Vector3(-7.4, -1, -20), jet);

    reflection.update(renderer, scene, camera);
    reflection.update(renderer, scene, camera);
    expect(cameras).toHaveLength(1);

    reflection.touch();
    reflection.update(renderer, scene, camera);
    expect(cameras).toHaveLength(2);
  });

  it("asks WebGL for no mipmaps of a picture that is not on the card yet", () => {
    const { renderer } = createRenderer();
    const reflection = new PlanarReflection(FLOOR, 0.5);
    const camera = createCamera(new Vector3(-7.4, -1, -20), jet);
    const data: { textureGPU?: object } = {};
    let blurs = 0;

    Object.assign(renderer, {
      backend: {
        isWebGLBackend: true,
        get: () => data,
        generateMipmaps: () => (blurs += 1),
      },
    });
    reflection.update(renderer, new Scene(), camera);
    expect(blurs).toBe(0);

    data.textureGPU = {};
    reflection.touch();
    reflection.update(renderer, new Scene(), camera);
    expect(blurs).toBe(1);
  });
});
