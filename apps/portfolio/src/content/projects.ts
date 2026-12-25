import { earthkitParts } from "./earthkit";
import type { Project } from "./types";

export const projects: readonly Project[] = [
  {
    slug: "aeronautic",
    name: "aeronautic",
    status: "Beta",
    tagline: "Physically based aircraft effects for three.js",
    paragraphs: [
      "Physically based aircraft effects for three.js and React Three Fiber, raymarched in TSL for WebGPU. Describe the engine, the airframe and the day: the look comes out of them.",
      "Performance was the main objective from the start. Every plume in a batch is one instanced draw, the raymarch runs inside a tight proxy hull, and each step was measured in GPU time from the worst viewpoint.",
      "The jet in this hangar moves with it: its control surfaces are @aeronautic/controls, its lights @aeronautic/lights.",
    ],
    parts: [
      { name: "afterburner", summary: "Jet afterburners and rocket plumes" },
      { name: "wing-vapor", summary: "The vapor a wing pulls in humid air" },
      { name: "contrails", summary: "Engine contrails, as the day says" },
      { name: "lights", summary: "Navigation and landing lights, to the rule" },
      { name: "countermeasures", summary: "Decoy flares and chaff" },
      { name: "controls", summary: "Control surfaces, gear and nozzles" },
      { name: "flight-model", summary: "Flies the aircraft from its model" },
      { name: "core", summary: "The shared flight and the atmosphere" },
    ],
    links: [
      { label: "Docs", url: "https://romainlg29.github.io/aeronautic/" },
      { label: "Source", url: "https://github.com/Romainlg29/aeronautic" },
    ],
    license: "MIT",
  },
  {
    slug: "earthkit",
    name: "earthkit",
    status: "Beta",
    tagline: "A WebGPU map engine: the whole Earth in three.js",
    paragraphs: [
      "A WebGPU map engine for three.js and React Three Fiber: a 3D globe with streaming terrain, raster imagery composed on the GPU, and a physically based atmosphere.",
      "Built to be extended, and built for coding agents: it ships its own agent skills, units are in every name, and earth.inspect() returns JSON.",
      "Tiles decode in workers and shaders compile in the background, so adding a layer does not freeze a frame.",
    ],
    parts: earthkitParts,
    links: [
      { label: "Docs", url: "https://romainlg29.github.io/earthkit/" },
      { label: "Source", url: "https://github.com/Romainlg29/earthkit" },
    ],
    license: "MIT",
  },
  {
    slug: "portfolio",
    name: "portfolio",
    status: "In progress",
    tagline: "This hangar",
    paragraphs: [
      "The place you are in: a sixth-generation jet built by scripts, light and reflections baked ahead, and a renderer that draws only when something moves.",
      "React, React Three Fiber and three's WebGPU renderer, with WebGL 2 behind it. Everything on the two monitors is also plain HTML.",
    ],
    parts: [],
    links: [
      { label: "Source", url: "https://github.com/Romainlg29/portfolio-26" },
    ],
    license: null,
  },
];

/** A project by its address, or null when there is none. */
export const findProject = (slug: string | null): Project | null =>
  projects.find((project) => project.slug === slug) ?? null;
