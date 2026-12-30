// Flies over some places of the dogfight by itself, with `pnpm dev` on, to look and to measure:
// `node scripts/fly-over.ts [address] [folder]`, and HUD, RENDERER, SIZE, QUALITY, SCALE, EXTRAS,
// PLACES=sea,cloud, SKY=storm, SIGHT=thermal and SECONDS=6 to choose, as they are read below.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PerspectiveCamera } from "three";
import type { loadDogfight as LoadDogfight } from "../src/dogfight/combat/loadDogfight";
import type { Sky } from "../src/dogfight/net/messages";
import type { PilotCamera as Seat } from "../src/dogfight/scene/PilotCamera";
import { type Page, withPage } from "./browser.ts";
import {
  type Launched,
  takeCamera,
  takeFlares,
  takeMissiles,
  takeMotors,
} from "./fly-over-missile.ts";
import { takeDamage } from "./fly-over-damage.ts";
import { type Place, PLACES } from "./fly-over-places.ts";

const [, , address = "http://localhost:5173", folder = "fly-over"] =
  process.argv;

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
const renderer =
  process.env.RENDERER === undefined ? "" : `&renderer=${process.env.RENDERER}`;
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
  missile?: Launched;
  /** Milliseconds of the longest frame yet */
  longest?: number;
  launch?: (flown: ReturnType<typeof flownFrom>, passed: number) => void;
  strike?: () => void;
  lookBeside?: (
    camera: PerspectiveCamera,
    beside: NonNullable<Place["beside"]>,
  ) => void;
  lookFrom?: (
    camera: PerspectiveCamera,
    eye: NonNullable<Place["eye"]>,
  ) => void;
  dogfight?: Awaited<ReturnType<typeof LoadDogfight>>;
};

/** Runs in the page: begins a flight, and has the jet be where it is put. */
const takeOver = async (sky: Sky): Promise<void> => {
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
  dogfight.ask({ type: "playground", drill: "free", sky });
  combat.advance = (passed: number) => {
    combat.missiles.clear();
    advance(passed);

    const { flown } = host;

    if (!flown) return;

    const { own, shown } = combat;
    const { loadFactor, throttle, gear, broken } = flown;

    own.velocity.fromArray(flown.velocity);
    own.position
      .fromArray(flown.position)
      .addScaledVector(own.velocity, passed);
    flown.position = own.position.toArray();
    own.attitude.fromArray(flown.attitude);
    own.systems.gear = gear;
    combat.approach.follow(Object.assign(own, { loadFactor, throttle }));
    shown.own.position.copy(own.position);
    shown.own.velocity.copy(own.velocity);
    shown.own.attitude.copy(own.attitude);
    Object.assign(shown.own, { loadFactor, throttle, gear, broken });
    shown.own.isFiring = flown.firing === "own";
    host.launch?.(flown, passed);
    if (!flown.foe) return;

    shown.foe.copy(shown.own);
    shown.foe.position
      .set(flown.foe[0], flown.foe[1], -flown.foe[2])
      .applyQuaternion(own.attitude)
      .add(own.position);
    shown.foe.isSeen = true;
    shown.foe.isFiring = flown.firing === "foe";
    if (flown.isStruck === true) host.strike?.();
    if (flown.wingStores) shown.foe.wingStores = flown.wingStores;
  };
  PilotCamera.prototype.place = function (
    this: Seat,
    camera: PerspectiveCamera,
    passed: number,
  ) {
    sit.call(this, camera, passed);
    if (host.flown?.beside && host.missile) {
      host.lookBeside?.(camera, host.flown.beside);

      return;
    }
    if (host.flown?.eye) host.lookFrom?.(camera, host.flown.eye);
  };
  host.dogfight = dogfight;
};

/** Runs in the page: EXTRAS=on or off holds all that comes and goes with the frames so. */
const holdExtras = async (isOn: boolean): Promise<void> => {
  // By the address the page had it from: by any other it is another store
  const { name } = performance
    .getEntriesByType("resource")
    .find((entry) => entry.name.includes("/scene/useExtras.ts"))!;
  const { useExtras } = (await import(name)) as {
    useExtras: { setState: (state: object) => void };
  };

  useExtras.setState({ level: isOn ? Infinity : 0 });
  useExtras.setState = () => {};
};

/** Runs in the page: turns one of the helmet's cameras on. */
const lookThrough = async (sight: "night" | "thermal"): Promise<void> => {
  const { name } = performance
    .getEntriesByType("resource")
    .find((entry) => entry.name.includes("/hud/useHelmet.ts"))!;
  const { toggleHelmet } = (await import(name)) as {
    toggleHelmet: (setting: string) => void;
  };

  toggleHelmet(`${sight}View`);
};

/**
 * How long the tiles may come, for the picture to get as fine as it can be. A
 * missile and flares need all of their time in the air.
 */
const settleSeconds = ({ missile, flares = 0 }: Place): number =>
  Math.max(5, (missile?.age ?? flares) - seconds + 0.5);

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
    wingStores,
    eye,
    looks,
    missile,
    beside,
    flares,
    firing,
    isStruck,
    burns,
    lost,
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
    gear: place.gear ?? 0,
    broken: place.broken ?? 0,
    foe,
    wingStores,
    eye,
    looks,
    missile,
    beside,
    flares,
    firing,
    isStruck,
    burns,
    lost,
    /** Until the picture is taken: all is seen from its first moment */
    waits: settleSeconds(place) + seconds,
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

/** Runs in the page: the longest frame since a place began, for a stall. */
const watchStalls = (): void => {
  const host = globalThis as unknown as Host;
  let last = performance.now();
  const next = () => {
    const now = performance.now();

    host.longest = Math.max(host.longest ?? 0, now - last);
    last = now;
    requestAnimationFrame(next);
  };

  requestAnimationFrame(next);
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
    `void (globalThis.missile = undefined, globalThis.longest = 0, globalThis.flown = ${JSON.stringify(flownFrom(place))})`,
  );
  await wait(settleSeconds(place) * 1000);

  const frames = await page.evaluate<number[]>(
    `(${timeFrames.toString()})(${seconds * 1000})`,
  );
  const longest = await page.evaluate<number>("globalThis.longest");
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
      longest: Math.round(longest),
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
    url: `${address}/dogfight/?quality=${quality}${renderer}`,
  });
  await waitFor(
    page,
    `!document.querySelector(".loading") && !!document.querySelector("canvas") && document.documentElement.dataset.stage === "lobby"`,
  );
  console.log(
    `ready in ${Date.now() - start} ms, ${size.width}x${size.height}, ${quality}`,
  );
  await page.evaluate(
    `(${takeOver.toString()})(${JSON.stringify(process.env.SKY ?? "day")})`,
  );
  for (const take of [
    takeMotors,
    takeFlares,
    takeCamera,
    takeMissiles,
    takeDamage,
  ]) {
    await page.evaluate(`(${take.toString()})()`);
  }
  await waitFor(page, `globalThis.dogfight?.combat.view?.phase === "live"`);
  // Pictures without what is written over them
  if (process.env.HUD === "off") {
    await page.evaluate(
      `document.querySelector("canvas").dataset.scene = "", void document.head.insertAdjacentHTML("beforeend", "<style>body * { visibility: hidden } canvas[data-scene] { visibility: visible }</style>")`,
    );
  }
  await page.evaluate(`(${watchStalls.toString()})()`);
  if (process.env.EXTRAS !== undefined) {
    await page.evaluate(
      `(${holdExtras.toString()})(${process.env.EXTRAS === "on"})`,
    );
  }
  if (process.env.SIGHT !== undefined) {
    await page.evaluate(
      `(${lookThrough.toString()})(${JSON.stringify(process.env.SIGHT)})`,
    );
  }
  for (const name of chosen) await fly(page, name);
  if (page.complaints.length > 0) {
    console.log([...new Set(page.complaints)].slice(0, 12).join("\n"));
  }
});
