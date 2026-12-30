/**
 * Has three not ask Safari for pictures that never leave the graphics chip. Safari
 * 27.2 has them (`TRANSIENT_ATTACHMENT`), but its graphics process breaks down over
 * the first that is drawn: "Invalid Resource", and every picture of the page is
 * gone. Chrome draws them well. Three asks whether the name is there, and the name
 * itself cannot be taken away, so Safari gets the list without it.
 */
export const avoidTransients = (): void => {
  // Every browser on an iPhone is Safari below, and says so here
  if (!navigator.vendor?.startsWith("Apple")) return;
  if (!("GPUTextureUsage" in globalThis)) return;

  const known = Object.entries(
    Object.getOwnPropertyDescriptors(GPUTextureUsage),
  ).filter(([name]) => name !== "TRANSIENT_ATTACHMENT");

  Object.defineProperty(globalThis, "GPUTextureUsage", {
    value: Object.defineProperties({}, Object.fromEntries(known)),
    configurable: true,
    writable: true,
  });
};
