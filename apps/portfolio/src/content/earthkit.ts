import type { ProjectPart } from "./types";

export const earthkitParts: readonly ProjectPart[] = [
  { name: "globe", summary: "The engine: globe, terrain, imagery, sky" },
  { name: "draw", summary: "Drawing and editing shapes, as GeoJSON" },
  { name: "measure", summary: "Distances, areas and elevation profiles" },
  { name: "geocoder", summary: "Place search, as an accessible hook" },
  { name: "compare", summary: "Swipe comparison of two layers" },
  { name: "tracks", summary: "Ships and aircraft moving, by the thousand" },
  { name: "data-layers", summary: "Wind, arcs, columns and flow lines" },
  { name: "analysis", summary: "Viewshed, sunshine, contour lines" },
  { name: "geotiff", summary: "GeoTIFF imagery, read straight from a file" },
  { name: "terrain-style", summary: "Colour by elevation, slope and aspect" },
  { name: "water", summary: "A physically based sea, rivers and lakes" },
  { name: "boats", summary: "Hulls that float and make real wakes" },
  { name: "clouds", summary: "A global cloud layer lit by the atmosphere" },
  { name: "scatter", summary: "Grass, forests and rocks on the terrain" },
  { name: "weather", summary: "One setting, from clear to storm" },
  { name: "controls", summary: "Walking, drone and orbit cameras" },
  { name: "physics", summary: "The terrain as colliders" },
  { name: "postprocessing", summary: "Bloom, grading and vignette" },
  { name: "baked-atmosphere", summary: "The sky's tables, ready made" },
];
