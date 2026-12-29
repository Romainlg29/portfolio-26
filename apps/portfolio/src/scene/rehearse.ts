import type {
  Camera,
  Material,
  Mesh,
  Object3D,
  RenderTarget,
  Scene,
} from "three";
import type { NodeMaterial, QuadMesh, WebGPURenderer } from "three/webgpu";
import { showingAll } from "./showingAll";

/** One pass: what is drawn, from where, and into what. */
export type Pass = {
  scene: Object3D;
  camera: Camera;
  /** Null for the canvas */
  target: RenderTarget | null;
  /** What all of it is drawn with, in place of its own */
  material?: Material | null;
  /** Whether what is seen through is left out */
  isOpaqueOnly?: boolean;
};

type PipelineMaker = (
  renderObject: unknown,
  promises?: Promise<void>[] | null,
) => unknown;

type RenderContext = { depth: boolean; stencil: boolean };

/**
 * The parts of three 0.187's renderer that it keeps to itself. The build fails
 * on none of them if they change: `scripts/check-pipelines.ts` does.
 */
type Internals = {
  depth: boolean;
  stencil: boolean;
  _pipelines: { getForRender: PipelineMaker };
  _renderContexts: {
    get: (
      target: RenderTarget | null,
      mrt: null,
      callDepth: number,
      camera: Camera,
    ) => RenderContext;
  };
  needsFrameBufferTarget: boolean;
  _getFrameBufferTarget: () => RenderTarget | null;
  _renderOutput: (target: RenderTarget) => void;
  _renderScene: (scene: Object3D, camera: Camera) => void;
  _beginPreCompile: (state: CompileState) => void;
  _finishPreCompile: () => void;
  _precompilationState: CompileState | null;
};

/** What a compilation sets on the renderer, each time that it goes on. */
type CompileState = {
  outputRenderTarget: RenderTarget | null;
  /** The mesh whose pipeline is being made, and what it is drawn with */
  item?: { object: Object3D; material: Material } | null;
};

const internalsOf = (renderer: WebGPURenderer): Internals =>
  renderer as unknown as Internals;

/** Runs some work with one of an object's members taken over. */
const withOverride = <Host extends object>(
  host: Host,
  name: keyof Host,
  value: unknown,
  work: () => void,
): void => {
  const own = Object.getOwnPropertyDescriptor(host, name);

  Object.defineProperty(host, name, {
    value,
    configurable: true,
    writable: true,
  });

  try {
    work();
  } finally {
    // With none of its own, the class's is seen again
    if (own) Object.defineProperty(host, name, own);
    else delete host[name];
  }
};

/** What a quad's own `render` gives its material, only while it draws. */
type QuadLook = {
  material: NodeMaterial;
  vertexNode: NodeMaterial["vertexNode"];
};

const isMesh = (scene: Object3D): scene is Mesh => "isMesh" in scene;

const isQuad = (scene: Object3D): scene is QuadMesh => "isQuadMesh" in scene;

/**
 * Runs what draws, and gives the passes it asked for without drawing them.
 * @param method Of the renderer, what is called to draw one
 */
const record = (
  renderer: WebGPURenderer,
  method: "render" | "_renderScene",
  draw: () => void,
): Pass[] => {
  const passes: Pass[] = [];
  const quads: QuadLook[] = [];
  const note = (scene: Object3D, camera: Camera): void => {
    passes.push({
      scene,
      camera,
      target: renderer.getRenderTarget(),
      // One mesh may be drawn several times, and in something else each time
      material: isMesh(scene)
        ? (scene.material as Material)
        : ((scene as Partial<Scene>).overrideMaterial ?? null),
      isOpaqueOnly: !renderer.transparent,
    });
    if (!isQuad(scene)) return;

    const material = scene.material as NodeMaterial;

    quads.push({ material, vertexNode: material.vertexNode });
  };

  withOverride(internalsOf(renderer) as object, method as never, note, draw);
  for (const { material, vertexNode } of quads) {
    material.vertexNode = vertexNode;
  }

  return passes;
};

/** Runs what draws, and gives the passes it asked for without drawing them. */
export const recordPasses = (
  renderer: WebGPURenderer,
  draw: () => void,
): Pass[] => record(renderer, "render", draw);

/**
 * Starts a compilation that leaves the renderer's target as it was. Three goes
 * on with it over many frames, and leaves its own target set in between: what
 * the page then draws for the canvas would go into that.
 */
const compileAside = (
  renderer: WebGPURenderer,
  target: RenderTarget | null,
  compile: () => Promise<void>,
): Promise<void> => {
  const internals = internalsOf(renderer);
  const begin = internals._beginPreCompile;
  let compiling = Promise.resolve();

  withOverride(
    internals,
    "_beginPreCompile",
    (state: CompileState) => {
      begin.call(renderer, state);
      state.outputRenderTarget = target;
    },
    () => {
      compiling = compile();
    },
  );

  return compiling;
};

type Moved = { material: NodeMaterial; before: NodeMaterial["positionNode"] };

const keepingShapes = new WeakSet<WebGPURenderer>();

/**
 * Has what is drawn in another material keep how its own moves its corners.
 * Three gives that to the other material as it draws, but not as it makes the
 * pipeline ahead: it was then of another shape, and made again when drawn.
 */
const keepShapes = (renderer: WebGPURenderer): void => {
  if (keepingShapes.has(renderer)) return;

  const internals = internalsOf(renderer);
  const begin = internals._beginPreCompile;
  const finish = internals._finishPreCompile;
  const moved = new Map<CompileState, Moved>();

  keepingShapes.add(renderer);
  internals._beginPreCompile = (state) => {
    begin.call(renderer, state);
    if (!state.item) return;

    const { object } = state.item;
    const material = state.item.material as NodeMaterial;
    const own = (object as Mesh).material as NodeMaterial;

    if (own === material || !own.positionNode) return;

    moved.set(state, { material, before: material.positionNode });
    material.positionNode = own.positionNode;
  };
  internals._finishPreCompile = () => {
    const state = internals._precompilationState;
    const move = state && moved.get(state);

    finish.call(renderer);
    if (!move) return;

    move.material.positionNode = move.before;
    moved.delete(state);
  };
};

/** Has a pass be drawn in some material, and gives what puts its own back. */
const dress = (
  scene: Object3D,
  inScene: Object3D | null,
  material: Material | null,
): (() => void) => {
  if (material === null) return () => {};

  if (isMesh(scene)) {
    const { material: own } = scene;

    scene.material = material;

    return () => void (scene.material = own);
  }

  const world = (inScene ?? scene) as Partial<Scene>;
  const { overrideMaterial = null } = world;

  world.overrideMaterial = material;

  return () => void (world.overrideMaterial = overrideMaterial);
};

/**
 * Asks for one pass's pipelines. The renderer reads all of the scene before
 * its first pause, so what is set for it only has to last until this returns.
 */
const startCompiling = (
  renderer: WebGPURenderer,
  { scene, camera, target, material = null, isOpaqueOnly = false }: Pass,
  inScene: Object3D | null,
): Promise<void> => {
  const { transparent } = renderer;
  const { _renderContexts: contexts, depth, stencil } = internalsOf(renderer);
  const before = renderer.getRenderTarget();

  renderer.setRenderTarget(target);
  renderer.transparent = !isOpaqueOnly;
  const undress = dress(scene, inScene, material);
  const compiling = compileAside(renderer, before, () =>
    renderer.compileAsync(scene, camera, inScene as never),
  );

  renderer.transparent = transparent;
  undress();

  if (target !== null) {
    // It takes every target for one with a depth, and makes its pipelines so
    const context = contexts.get(target, null, 0, camera);

    context.depth = target.depthBuffer;
    context.stencil = target.stencilBuffer;
  } else {
    const context = contexts.get(null, null, 0, camera);

    context.depth = depth;
    context.stencil = stencil;
  }

  renderer.setRenderTarget(before);

  return compiling;
};

/** Asks for the pass that turns the picture to the screen's colours. */
const startCompilingOutput = (renderer: WebGPURenderer): Promise<void> => {
  const internals = internalsOf(renderer);
  const picture = internals._getFrameBufferTarget();

  if (picture === null) return Promise.resolve();

  const [output] = record(renderer, "_renderScene", () =>
    internals._renderOutput(picture),
  );
  let compiling = Promise.resolve();

  // Straight to the canvas, and not to be turned again
  withOverride(internals, "needsFrameBufferTarget", false, () => {
    if (output) compiling = startCompiling(renderer, output, null);
  });

  return compiling;
};

/** Runs some work with some of a scene's objects out of sight. */
const without = <Result>(
  scene: Object3D,
  isLeftOut: (object: Object3D) => boolean,
  work: () => Result,
): Result => {
  const hidden: Object3D[] = [];

  scene.traverse((object) => {
    if (object.visible && isLeftOut(object)) hidden.push(object);
  });
  for (const object of hidden) object.visible = false;

  try {
    return work();
  } finally {
    for (const object of hidden) object.visible = true;
  }
};

type Options = {
  /** The scene it is drawn in, when a pass's is only a part of one */
  inScene?: Object3D;
  /** Also what is hidden now, or out of sight */
  isAll?: boolean;
  /** Also the last pass, to the screen */
  hasOutput?: boolean;
  /** What is made as it is first drawn instead, with all under it */
  isLeftOut?: (object: Object3D) => boolean;
};

/**
 * Asks for every pipeline of some passes.
 * @param made Is given what each takes
 */
const askFor = async (
  renderer: WebGPURenderer,
  passes: readonly Pass[],
  made: Promise<void>[],
  { inScene, isAll = false, hasOutput = false, isLeftOut }: Options,
): Promise<void> => {
  const pipelines = internalsOf(renderer)._pipelines;
  const make = pipelines.getForRender.bind(pipelines);

  const collect: PipelineMaker = (renderObject, promises = null) =>
    make(renderObject, promises === null ? null : made);

  keepShapes(renderer);
  pipelines.getForRender = collect;

  try {
    for (const pass of passes) {
      const compile = () => startCompiling(renderer, pass, inScene ?? null);
      const start = () =>
        isLeftOut ? without(pass.scene, isLeftOut, compile) : compile();

      await (isAll ? showingAll(pass.scene, start) : start());
    }
    if (hasOutput) await startCompilingOutput(renderer);
  } finally {
    pipelines.getForRender = make;
  }
};

/** Of each renderer, when the last of its compilations has asked for all it takes. */
const asked = new WeakMap<WebGPURenderer, Promise<unknown>>();

/**
 * Has one compilation ask after the other. Three keeps what it sets for one on the
 * renderer over its pauses, so two at a time take each other's: one of them fails,
 * and what is drawn next can go into a target that nobody sees.
 */
const inTurn = (
  renderer: WebGPURenderer,
  ask: () => Promise<void>,
): Promise<void> => {
  const asking = (asked.get(renderer) ?? Promise.resolve()).then(ask);

  // One that fails is told to whoever wants it, and not to the next
  asked.set(
    renderer,
    asking.catch(() => {}),
  );

  return asking;
};

/**
 * Makes every pipeline of some passes, all at once. Three's own
 * `compileAsync` waits for each object's before it asks for the next one's.
 */
export const compilePasses = async (
  renderer: WebGPURenderer,
  passes: readonly Pass[],
  options: Options = {},
): Promise<void> => {
  const made: Promise<void>[] = [];

  await inTurn(renderer, () => askFor(renderer, passes, made, options));
  await Promise.all(made);
};
