// Flies over some places of the dogfight by itself, to look at them and to measure them.
// With `pnpm dev` on: `node scripts/fly-over.ts [address] [folder for the pictures]`,
// and SIZE=phone, QUALITY=low|medium|high, PLACES=sea,cloud and SECONDS=6 to choose.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PerspectiveCamera } from "three";
import type { loadDogfight as LoadDogfight } from "../src/dogfight/combat/loadDogfight";
import type { PilotCamera as Seat } from "../src/dogfight/scene/PilotCamera";
import { type Page, withPage } from "./browser.ts";

const [, , address = "http://localhost:5173", folder = "fly-over"] =
  process.argv;

type Place = {
  /** Metres east, over the sea, and south of the middle */
  position: [number, number, number];
  headingDegrees: number;
  pitchDegrees?: number;
  rollDegrees?: number;
  speed: number;
  loadFactor?: number;
  throttle?: number;
  /** Where another jet flies along, metres to the right, up and ahead */
  foe?: [number, number, number];
  /** Looks from there at `foe`, or without one at the jet, not from its seat */
  eye?: [number, number, number];
};

const PLACES: Readonly<Record<string, Place>> = {
  start: { position: [400, 4500, 5500], headingDegrees: 0, speed: 260 },
  sea: { position: [-17_000, 18, 4000], headingDegrees: 75, speed: 270 },
  cloud: { position: [2000, 2550, 9000], headingDegrees: 20, speed: 230 },
  /** The sun is there to be looked at */
  sun: {
    position: [2000, 4500, 9000],
    headingDegrees: 36,
    pitchDegrees: 10,
    speed: 230,
  },
  /** Through a cloud, and out of it wet */
  wet: { position: [-3730, 2600, 0], headingDegrees: 36, speed: 200 },
  high: {
    position: [9000, 9500, 12_000],
    headingDegrees: 70,
    pitchDegrees: -14,
    speed: 280,
  },
  // Low passes, from behind the other jet and over the own one's tail
  skim: {
    position: [-17_000, 14, 4000],
    headingDegrees: 255,
    speed: 260,
    throttle: 1.1,
    foe: [32, -5, 150],
  },
  wake: {
    position: [-17_000, 7, 4000],
    headingDegrees: 255,
    speed: 260,
    throttle: 1.1,
    eye: [28, 16, 45],
  },
  // Cold enough for contrails, and as fast as sound
  trails: {
    position: [-9000, 11_000, 12_000],
    headingDegrees: 70,
    speed: 280,
    foe: [120, 40, 420],
  },
  cone: {
    position: [-17_000, 300, 4000],
    headingDegrees: 255,
    speed: 338,
    throttle: 1.1,
    foe: [0, 0, 60],
    eye: [-26, 4, 40],
  },
  trailsAside: {
    position: [-9000, 11_000, 12_000],
    headingDegrees: 70,
    speed: 280,
    foe: [0, 0, 60],
    eye: [-150, 60, 120],
  },
  mountains: { position: [24_000, 2300, 0], headingDegrees: 60, speed: 250 },
  ajaccio: { position: [4000, 900, 42_000], headingDegrees: 60, speed: 240 },
  bastia: { position: [66_000, 900, -40_000], headingDegrees: 330, speed: 240 },
  /** By the map's edge, where numbers are at their coarsest */
  edge: {
    position: [20_000, 14, 114_000],
    headingDegrees: 10,
    speed: 260,
    throttle: 1.1,
    foe: [32, -5, 150],
  },
  bonifacio: {
    position: [38_000, 700, 95_000],
    headingDegrees: 60,
    speed: 240,
  },
};

const SIZES = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false },
  phone: { width: 844, height: 390, deviceScaleFactor: 3, mobile: true },
};
const size = {
  ...SIZES[(process.env.SIZE ?? "desktop") as keyof typeof SIZES],
};
const quality = process.env.QUALITY ?? "high";
// SCALE=1 is for a busy graphics card, that would leave the best out
if (process.env.SCALE !== undefined) {
  size.deviceScaleFactor = Number(process.env.SCALE);
}
const seconds = Number(process.env.SECONDS ?? 6);
const chosen = (process.env.PLACES ?? "start,sea,cloud,high").split(",");
const LONGEST_WAIT_MILLISECONDS = 120_000;

const wait = (milliseconds: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });

const waitFor = async (page: Page, condition: string): Promise<void> => {
  const end = Date.now() + LONGEST_WAIT_MILLISECONDS;

  while (Date.now() < end) {
    if (await page.evaluate<boolean>(condition).catch(() => false)) return;
    await wait(200);
  }
  throw new Error(`Never true: ${condition}\n${page.complaints.join("\n")}`);
};

/** What the page and this script tell each other. */
type Host = {
  flown?: ReturnType<typeof flownFrom>;
  dogfight?: Awaited<ReturnType<typeof LoadDogfight>>;
};

/** Runs in the page: begins a flight, and has the jet be where it is put. */
const takeOver = async (): Promise<void> => {
  const { loadDogfight } = (await import(
    // @ts-expect-error An address of the page, not of this script
    "/src/dogfight/combat/loadDogfight.ts"
  )) as { loadDogfight: typeof LoadDogfight };
  const dogfight = await loadDogfight();
  const { PilotCamera } = (await import(
    // @ts-expect-error An address of the page, not of this script
    "/src/dogfight/scene/PilotCamera.ts"
  )) as { PilotCamera: typeof Seat };
  const { combat } = dogfight;
  const sit = PilotCamera.prototype.place;
  const advance = combat.advance.bind(combat);
  const host = globalThis as unknown as Host;

  dogfight.mouse.take = () => {};
  dogfight.ask({ type: "playground", drill: "free" });
  combat.advance = (passed: number) => {
    advance(passed);

    const { flown } = host;

    if (!flown) return;

    const { own, shown } = combat;

    own.velocity.fromArray(flown.velocity);
    own.position
      .fromArray(flown.position)
      .addScaledVector(own.velocity, passed);
    flown.position = own.position.toArray();
    own.attitude.fromArray(flown.attitude);
    own.loadFactor = flown.loadFactor;
    own.throttle = flown.throttle;
    shown.own.position.copy(own.position);
    shown.own.velocity.copy(own.velocity);
    shown.own.attitude.copy(own.attitude);
    shown.own.loadFactor = flown.loadFactor;
    shown.own.throttle = flown.throttle;
    if (!flown.foe) return;

    shown.foe.copy(shown.own);
    shown.foe.position
      .set(flown.foe[0], flown.foe[1], -flown.foe[2])
      .applyQuaternion(own.attitude)
      .add(own.position);
    shown.foe.isSeen = true;
  };
  PilotCamera.prototype.place = function (
    this: Seat,
    camera: PerspectiveCamera,
    passed: number,
  ) {
    sit.call(this, camera, passed);
    if (!host.flown?.eye) return;

    const [right, up, ahead] = host.flown.eye;

    camera.position.set(right, up, -ahead);
    camera.position.applyQuaternion(combat.own.attitude);
    camera.lookAt(
      host.flown.foe
        ? combat.shown.foe.position.clone().sub(combat.own.position)
        : combat.own.position.clone().setScalar(0),
    );
    camera.updateMatrixWorld();
  };
  host.dogfight = dogfight;
};

/** Runs in the page: EXTRAS=on or off holds the glare and the drops so. */
const holdExtras = async (isOn: boolean): Promise<void> => {
  // By the address the page had it from: by any other it is another store
  const { name } = performance
    .getEntriesByType("resource")
    .find((entry) => entry.name.includes("/scene/useExtras.ts"))!;
  const { useExtras } = (await import(name)) as {
    useExtras: { setState: (state: object) => void };
  };

  useExtras.setState({ isOn });
  useExtras.setState = () => {};
};

/** The way a jet looks, as x, y, z and w, and how it goes. */
const flownFrom = (place: Place) => {
  const {
    position,
    headingDegrees,
    pitchDegrees = 0,
    rollDegrees = 0,
    speed,
    loadFactor = 1,
    throttle = 0.8,
    foe,
    eye,
  } = place;
  const [y, x, z] = [-headingDegrees, pitchDegrees, -rollDegrees].map(
    (degrees) => (degrees * Math.PI) / 360,
  ) as [number, number, number];
  const [sx, cx] = [Math.sin(x), Math.cos(x)];
  const [sy, cy] = [Math.sin(y), Math.cos(y)];
  const [sz, cz] = [Math.sin(z), Math.cos(z)];
  const pitch = x * 2;
  const heading = -y * 2;

  return {
    position,
    // Heading, then pitch, then roll: three's order YXZ
    attitude: [
      sx * cy * cz + cx * sy * sz,
      cx * sy * cz - sx * cy * sz,
      cx * cy * sz - sx * sy * cz,
      cx * cy * cz + sx * sy * sz,
    ],
    velocity: [
      Math.sin(heading) * Math.cos(pitch) * speed,
      Math.sin(pitch) * speed,
      -Math.cos(heading) * Math.cos(pitch) * speed,
    ],
    loadFactor,
    throttle,
    foe,
    eye,
  };
};

/** Runs in the page: how long its frames take, for some seconds. */
const timeFrames = (milliseconds: number): Promise<number[]> =>
  new Promise((resolve) => {
    const frames: number[] = [];
    const start = performance.now();
    let last = start;
    const next = () => {
      const now = performance.now();

      frames.push(now - last);
      last = now;
      if (now - start < milliseconds) requestAnimationFrame(next);
      else resolve(frames.slice(1).toSorted((one, other) => one - other));
    };

    requestAnimationFrame(next);
  });

/**
 * Runs in the page, before its own scripts: no frame begins before the graphics
 * card has drawn the last. It would fall seconds behind, and the times be of
 * frames that were only asked for.
 */
const waitForCard = (): void => {
  if (!("GPUQueue" in globalThis)) return;

  type Queue = { submit: (...all: unknown[]) => void } & {
    onSubmittedWorkDone: () => Promise<void>;
  };
  const { prototype } = (
    globalThis as unknown as { GPUQueue: { prototype: Queue } }
  ).GPUQueue;
  const { submit } = prototype;
  const ask = globalThis.requestAnimationFrame.bind(globalThis);
  const cancel = globalThis.cancelAnimationFrame.bind(globalThis);
  const cancelled = new Set<number>();
  let isDrawn = (): Promise<void> => Promise.resolve();

  prototype.submit = function (this: Queue, ...all) {
    isDrawn = () => this.onSubmittedWorkDone();
    submit.apply(this, all);
  };
  globalThis.requestAnimationFrame = (draw) => {
    const id = ask(() => {
      void isDrawn().then(() => {
        if (!cancelled.delete(id)) draw(performance.now());
      });
    });

    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    cancelled.add(id);
    cancel(id);
  };
};

/** Counts what comes over the network, by what it is. */
const readBytes = (page: Page) =>
  page.evaluate<{ tiles: number; tilesCount: number; rules: number }>(`(() => {
    const all = performance.getEntriesByType("resource");
    const sum = (part) => all.filter(({ name }) => name.includes(part)).reduce((bytes, { encodedBodySize }) => bytes + encodedBodySize, 0);
    return { tiles: sum("/tiles/ground/"), tilesCount: all.filter(({ name }) => name.includes("/tiles/ground/")).length, rules: sum("rules.wasm") };
  })()`);

const fly = async (page: Page, name: string): Promise<void> => {
  const place = PLACES[name];

  if (!place) throw new Error(`No place is called ${name}`);
  await page.evaluate(
    `void (globalThis.flown = ${JSON.stringify(flownFrom(place))})`,
  );
  // The tiles come, and the picture gets as fine as it can be
  await wait(5000);

  const frames = await page.evaluate<number[]>(
    `(${timeFrames.toString()})(${seconds * 1000})`,
  );
  const { data } = (await page.send("Page.captureScreenshot", {
    format: "jpeg",
    quality: 88,
  })) as { data: string };
  const { metrics } = (await page.send("Performance.getMetrics")) as {
    metrics: { name: string; value: number }[];
  };
  const heap = metrics.find(({ name: metric }) => metric === "JSHeapUsedSize")!;
  const pixels = await page.evaluate<string>(
    `(() => { const { width, height } = document.querySelector("canvas"); return width + "x" + height; })()`,
  );
  const share = (part: number) => frames[Math.floor(frames.length * part)]!;
  const mean = frames.reduce((sum, frame) => sum + frame, 0) / frames.length;

  writeFileSync(
    join(folder, `${name}-${process.env.SIZE ?? "desktop"}-${quality}.jpg`),
    Buffer.from(data, "base64"),
  );
  console.log(
    JSON.stringify({
      name,
      mean: +mean.toFixed(1),
      median: +share(0.5).toFixed(1),
      p95: +share(0.95).toFixed(1),
      pixels,
      heapMegabytes: Math.round(heap.value / 1e6),
      ...(await readBytes(page)),
    }),
  );
};

mkdirSync(folder, { recursive: true });
// As fast as it goes, and not as the screen does
process.env.CHROME_FLAGS ??=
  "--disable-gpu-vsync --disable-frame-rate-limit --enable-precise-memory-info";
await withPage(size, async (page) => {
  await page.send("Log.enable");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Performance.enable");
  await page.send("Network.enable");
  await page.send("Network.setBlockedURLs", { urls: ["*analytics*"] });
  await page.send("Emulation.setDeviceMetricsOverride", size);
  // A finger is what earthkit's clouds know a phone by
  if (size.mobile) {
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  }
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `performance.setResourceTimingBufferSize(20000); (${waitForCard.toString()})()`,
  });

  const start = Date.now();

  await page.send("Page.navigate", {
    url: `${address}/dogfight/?quality=${quality}`,
  });
  await waitFor(
    page,
    `!document.querySelector(".loading") && !!document.querySelector("canvas") && document.documentElement.dataset.stage === "lobby"`,
  );
  console.log(
    `ready in ${Date.now() - start} ms, ${size.width}x${size.height}, ${quality}`,
  );
  await page.evaluate(`(${takeOver.toString()})()`);
  await waitFor(page, `globalThis.dogfight?.combat.view?.phase === "live"`);
  if (process.env.EXTRAS !== undefined) {
    await page.evaluate(
      `(${holdExtras.toString()})(${process.env.EXTRAS === "on"})`,
    );
  }
  for (const name of chosen) await fly(page, name);
  if (page.complaints.length > 0) {
    console.log([...new Set(page.complaints)].slice(0, 12).join("\n"));
  }
});
