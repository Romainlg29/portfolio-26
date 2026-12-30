/**
 * Pictures that never leave the graphics chip (`TRANSIENT_ATTACHMENT`). Safari 27.2
 * offers them, but its graphics process breaks down over the first that is drawn:
 * "Invalid Resource", and every picture of the page is gone. Chrome draws them well.
 * Three asks whether the name is there, and the name itself cannot be taken away, so
 * Safari gets the list without it.
 */
const avoidTransients = (): void => {
  const known = Object.entries(
    Object.getOwnPropertyDescriptors(GPUTextureUsage),
  ).filter(([name]) => name !== "TRANSIENT_ATTACHMENT");

  Object.defineProperty(globalThis, "GPUTextureUsage", {
    value: Object.defineProperties({}, Object.fromEntries(known)),
    configurable: true,
    writable: true,
  });
};

/**
 * Three fills each new buffer by its mapped memory. Safari has the page wait for its
 * graphics process to hand that out, which is at work on shaders just then: once for
 * 3 seconds, for one buffer. Here the page fills memory of its own instead, which is
 * then sent along, and waits for nobody.
 */
const sendBuffers = (): void => {
  const { prototype } = GPUDevice;
  const { createBuffer } = prototype;

  prototype.createBuffer = function (this: GPUDevice, asked) {
    const mapped = GPUBufferUsage.MAP_READ | GPUBufferUsage.MAP_WRITE;

    if (asked.mappedAtCreation !== true || (asked.usage & mapped) !== 0) {
      return createBuffer.call(this, asked);
    }

    const { label = "", size, usage } = asked;
    const buffer = createBuffer.call(this, {
      label,
      size,
      usage: usage | GPUBufferUsage.COPY_DST,
    });
    const bytes = new ArrayBuffer(size);

    return Object.assign(buffer, {
      getMappedRange: () => bytes,
      unmap: () => {
        this.queue.writeBuffer(buffer, 0, bytes);
        // The browser's own again, and nothing holds the bytes
        Reflect.deleteProperty(buffer, "getMappedRange");
        Reflect.deleteProperty(buffer, "unmap");
      },
    });
  };
};

let isFitted = false;

/** Has three draw by WebGPU as Safari can take it. To be called before it begins. */
export const fitSafari = (): void => {
  // Every browser on an iPhone is Safari below, and says so here
  if (isFitted || !navigator.vendor?.startsWith("Apple")) return;
  if (!("GPUTextureUsage" in globalThis)) return;

  isFitted = true;
  avoidTransients();
  sendBuffers();
};
