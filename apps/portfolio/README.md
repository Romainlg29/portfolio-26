# The portfolio

A black hangar, a stealth jet and an operator's desk, whose two monitors show
the site. Everything on them is also plain HTML, written at the build, for
search engines, screen readers, reduced motion and devices without WebGPU or
WebGL 2.

```sh
pnpm install
pnpm dev        # from the repository's root, as all of these
pnpm check      # formatting, types, lint, tests and the build
pnpm --filter portfolio check:pipelines http://localhost:4173    # see below
pnpm content    # fetches GitHub's activity into src/content/github.json
docker build -f apps/portfolio/Dockerfile .
```

`pnpm content` reads `GITHUB_TOKEN` when there is one. The token is never in
the client: only the JSON it fetched is.

## Where things are

| Folder         | What it holds                                                       |
| -------------- | ------------------------------------------------------------------- |
| `src/scene`    | The scene, in one sentence, and what every feature shares           |
| `src/hangar`   | The room, its baked light, its doors and the floor's reflection     |
| `src/desk`     | The desk's moving parts: keyboard, mouse and guarded button         |
| `src/consoles` | The screens: a canvas drawn when it changes, and what presses on it |
| `src/jet`      | The jet on `@aeronautic/controls` and `lights`, and its settings    |
| `src/camera`   | The stations, and the flights between them                          |
| `src/router`   | An address for each station and each page                           |
| `src/content`  | What the site says                                                  |
| `src/document` | The same as a file of HTML pages, one for each address              |
| `src/quality`  | What each device is given                                           |
| `src/loading`  | Files, and how far they have come                                   |
| `src/shell`    | The page round the scene                                            |
| `vite`         | What the build reads and writes: models' manifest, articles, pages  |

`tools/jet` and `tools/hangar` make `public/models` and `public/textures`.
`test/models.test.ts` holds the names the scene finds their nodes by.

## Rules of the scene

- Nothing is drawn when nothing moves. What moves calls `invalidate()`, and
  `reflection.touch()` when the floor shows it.
- No light is worked out for the hangar and the desk: `BakedMaterial` reads a
  lightmap and one blurred view of the hangar. The jet is lit by that view, and
  from below by the floor (`JetLight`). How much of each, and how bright the
  walls are, is the station's (`Mood`): a silhouette from the desk, a jet that
  can be read at its own station, and walls that show from the seat.
- What stands in the jet's shadow and the lamps of its weapon bay are baked in
  its points at load (`partLight`), so they cost nothing to draw. The bay's
  doors lose the light as they open (`bayOpening`).
- Under a shut canopy is the coarser jet's cockpit, as one draw without a
  texture (`cockpitStandIn`). The whole cockpit is drawn once it opens, with
  the strips' and its screens' light baked in its points (`openCockpit`).
- The floor's reflection is drawn small, with a coarser jet, then blurred twice
  from top to bottom (`FloorStreaks`): long for the lamps, short for the legs.
  Ripples made at load break it (`FloorRipples`): the floor's own normal map is
  three steps of a byte high, and leaves squares in a mirror.
- `joinParts` joins the jet's still parts at load, by finish, so each finish is
  one draw. What `ControlRig` moves is left as it is exported.
- The cockpit's controls are the `CTRL_` nodes. `cockpit/controls.ts` is their
  one table: node, name and what a press does. They too are joined by finish, as
  a skinned mesh with a bone a control (`joinControls`), and are picked by boxes
  on the window (`pickControl`). A screen's page is a list of tiles, painted on
  the screen and repeated as hidden buttons, so the two cannot differ.
- `jet/hardpoints` is what the jet carries, a store for each hardpoint, without
  React or three.js but for its zustand stores. It is saved in `jet-loadout` and
  read with care. `StoreRack` has room for a full load from the start, so a
  change makes no new mesh.
- The first picture waits for the coarser jet only. The finest one comes
  after it and replaces it.
- The lamps flash in two frames, lit and dark (`useFlashing`), and are hidden by
  a small depth picture of their own (`LampDepth`). A steady lamp costs none.
- The keyboard and the mouse on the desk follow the visitor's hands at the
  console's addresses only (`useIsAtComputer`). The mouse's cord is a piece of
  the desk's mesh: at load each of its points is told how much it follows the
  mouse, and the vertex shader bends it (`MouseCord`), its waves deeper or
  flatter for it to keep its length.
- With reduced motion the text is shown first. In the hangar, stations are then
  cut to, and nothing sways or blinks.
- `?quality=low`, `medium` or `high`, `?renderer=webgl` and `?view=text` or
  `hangar` override what the device would be given.

## Shaders, and the first picture

A shader takes a graphics card up to half a second to compile. Drawn with before
it is ready, it holds the page still. So:

- `vite/hangarPreloads.ts` asks for the code and the first files with the page.
- `FirstPicture` keeps R3F's loop stopped, records what the first frame would
  draw (`recordPasses`), and has all its pipelines made at once
  (`compilePasses`). Only then is anything drawn.
- `warmUp` is a queue for idle time, one thing after another: every pipeline out
  of sight, the day's light, the finest jet, its cockpit, the stores, the lamps.
  What appears later and has a material of its own must be compiled there too.
- Few shaders are made. A number that differs between materials is a `uniform`,
  not a constant; every finish of the jet shares one set of nodes, which read
  the material being drawn (`JetMaterial`); a mesh without a texture reads a
  texel (`plainTextures`); the reflection has the picture's format, samples and
  colour space.

`check:pipelines` visits every station of a built site in a hidden Chrome,
presses all of the jet's panel, and fails if a pipeline is made meanwhile, or a
preloaded file is not used. Run it after a change to a material, a light or
three: `rehearse.ts` uses parts of three's renderer that are not public.

The jet's textures stay WebP: as KTX2 the skin's three maps would be about 1.6 MB
(ETC1S, whose blocks show in the gleam) or 9 MB (UASTC), for 1 MB. Their normal
maps are kept as two channels on the card, for half the memory.

## The text version

Vite alone writes one `index.html` with an empty body. `vite/prerender.ts` runs
the React components of `src/document` once, at the build, and writes a file for
each address: `/projects/earthkit` is `dist/projects/earthkit/index.html`, with
its own title, words and structured data. `sitemap.xml`, `feed.xml` and
`robots.txt` come from the same list. nginx serves files, and nothing renders on
a server.

- The page needs no script. The one it has chooses between the text and the
  hangar, and only fetches the hangar's code for the hangar.
- `dossier.css` is its whole look. The typefaces are preloaded and `optional`,
  so a line is never set twice.
- `redactions.ts` lists the words under a bar. They stay in the HTML, for a
  screen reader and a search engine, and a test checks that they are still
  words of the content. Names, links and contacts are never covered.
- Behind the hangar the text follows the camera: `pageText.ts` fetches the page
  of the address it goes to, so a screen reader has it.

## An article

A Markdown file in `content/articles`: see the README there.
