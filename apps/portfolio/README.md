# The portfolio

A black hangar, a stealth jet and an operator's desk, whose two monitors show
the site. Everything on them is also plain HTML, written at the build, for
search engines, screen readers, reduced motion and devices without WebGPU or
WebGL 2.

```sh
pnpm install
pnpm dev        # from the repository's root, as all of these
pnpm check      # formatting, types, lint, tests and the build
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
| `src/document` | The same, as HTML                                                   |
| `src/quality`  | What each device is given                                           |
| `src/loading`  | Files, and how far they have come                                   |
| `src/shell`    | The page round the scene                                            |
| `vite`         | What the build reads: the models' manifest, the articles, the pages |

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
- The first picture waits for the coarser jet only. The finest one comes
  after it and replaces it.
- With reduced motion the text is shown first. In the hangar, stations are then
  cut to, and nothing sways or blinks.
- `?quality=low`, `medium` or `high`, `?renderer=webgl` and `?view=text` or
  `hangar` override what the device would be given.

## An article

A Markdown file in `content/articles`: see the README there.
