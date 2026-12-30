import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SAFARI = "Apple Computer, Inc.";
const COPY_DST = 8;
const VERTEX = 32;

const written = vi.fn<(...args: unknown[]) => void>();
const made = vi.fn<(asked: GPUBufferDescriptor) => void>();

/** Safari's own: it waits for another process. */
class FakeBuffer {
  getMappedRange(): ArrayBuffer {
    throw new Error("The page would wait");
  }

  unmap(): void {}
}

const createDevice = (): GPUDevice =>
  new (GPUDevice as unknown as new () => GPUDevice)();

const fitTo = async (vendor: string): Promise<void> => {
  vi.stubGlobal("navigator", { vendor });

  const { fitSafari } = await import("../src/scene/fitSafari");

  fitSafari();
  fitSafari();
};

beforeEach(() => {
  vi.resetModules();
  written.mockClear();
  made.mockClear();
  // As a browser has them: none of the names can be changed or taken away
  vi.stubGlobal(
    "GPUTextureUsage",
    Object.freeze({ RENDER_ATTACHMENT: 0x10, TRANSIENT_ATTACHMENT: 0x20 }),
  );
  vi.stubGlobal("GPUBufferUsage", { MAP_READ: 1, MAP_WRITE: 2, COPY_DST });
  vi.stubGlobal(
    "GPUDevice",
    class {
      queue = { writeBuffer: written };

      createBuffer(asked: GPUBufferDescriptor): FakeBuffer {
        made(asked);

        return new FakeBuffer();
      }
    },
  );
});

afterEach(() => void vi.unstubAllGlobals());

describe("WebGPU in Safari", () => {
  it("keeps no picture in the chip, which breaks its graphics process", async () => {
    await fitTo(SAFARI);

    expect(GPUTextureUsage).toEqual({ RENDER_ATTACHMENT: 0x10 });
  });

  it("fills a new buffer without waiting for the graphics process", async () => {
    await fitTo(SAFARI);

    const buffer = createDevice().createBuffer({
      size: 8,
      usage: VERTEX,
      mappedAtCreation: true,
    });

    new Float32Array(buffer.getMappedRange()).set([1, 2]);
    expect(written).not.toHaveBeenCalled();
    buffer.unmap();

    const [target, offset, bytes] = written.mock.calls[0]!;

    expect(made).toHaveBeenCalledWith({
      label: "",
      size: 8,
      usage: VERTEX | COPY_DST,
    });
    expect(target).toBe(buffer);
    expect(offset).toBe(0);
    expect([...new Float32Array(bytes as ArrayBuffer)]).toEqual([1, 2]);
    expect(written).toHaveBeenCalledOnce();
  });

  it("leaves alone what is to be read or written by its mapped memory", async () => {
    await fitTo(SAFARI);

    const asked = { size: 8, usage: 2, mappedAtCreation: true };
    const buffer = createDevice().createBuffer(asked);

    expect(made).toHaveBeenCalledWith(asked);
    expect(() => buffer.getMappedRange()).toThrow("wait");
  });
});

describe("WebGPU elsewhere", () => {
  it("is as the browser has it", async () => {
    const { createBuffer } = GPUDevice.prototype;

    await fitTo("Google Inc.");

    expect(GPUTextureUsage).toHaveProperty("TRANSIENT_ATTACHMENT", 0x20);
    expect(GPUDevice.prototype.createBuffer).toBe(createBuffer);
  });

  it("is no matter where there is none", async () => {
    Reflect.deleteProperty(globalThis, "GPUTextureUsage");

    await expect(fitTo(SAFARI)).resolves.toBeUndefined();
  });
});
