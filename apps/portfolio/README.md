# The portfolio

A black hangar, a stealth jet and an operator's desk, whose two monitors show
the site. Everything on them is also plain HTML, written at the build, for
search engines, screen readers and devices without WebGPU or
WebGL 2.

```sh
pnpm install
pnpm dev        # from the repository's root, as all of these
pnpm check      # formatting, types, lint, tests and the build
pnpm --filter portfolio check:pipelines http://localhost:4173    # see below
pnpm content    # fetches GitHub's activity into src/content/github.json
docker build -f apps/portfolio/Dockerfile .
```

A host needs the root of the repository as the build's folder, and that file.
The image listens on port 80.

`pnpm content` reads `GITHUB_TOKEN` when there is one. The token is never in
the client: only the JSON it fetched is.

The image fetches it too, at every build of the site's files. If GitHub does not
answer, the committed file is used: the build does not fail for it. Every morning
`github-activity.yml` commits a new one to `main`, which has the host build the
site again, so what is shown is a day old at most. It can be run by hand from the
repository's Actions.

## Where things are

| Folder         | What it holds                                                       |
| -------------- | ------------------------------------------------------------------- |
| `src/scene`    | The scene, in one sentence, and what every feature shares           |
| `src/hangar`   | The room, its baked light, its doors and the floor's reflection     |
| `src/desk`     | The desk's moving parts: keyboard, mouse and guarded button         |
| `src/consoles` | The screens: a canvas drawn when it changes, and what presses on it |
| `src/jet`      | The jet on `@aeronautic/controls` and `lights`, and its test bench  |
| `src/access`   | What is outlined in the scene, and the hidden buttons that lead it  |
| `src/camera`   | The stations, and the flights between them                          |
| `src/stage`    | What happens to the visitor: climbing in, the ejection, the tremor  |
| `src/headset`  | The hangar in a headset, which only a headset fetches               |
| `src/sound`    | What is heard, made in the page: only voices are files              |
| `src/dogfight` | The hidden fight, a page of its own at `/dogfight`                  |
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
- Nobody is left before a black page. The first picture is read back before the
  loading screen lifts (`isBlank`). If it is black, or if the graphics card goes
  away later, WebGL draws for the rest of the visit (`leaveRenderer`). What breaks
  WebGL has the page open again once (`mayRetry`), and after that the text takes
  over. It is not kept as the visitor's choice: a reload tries the hangar again.
- No light is worked out for the hangar and the desk: `BakedMaterial` reads a
  lightmap and one blurred view of the hangar. The jet is lit by that view, and
  from below by the floor (`JetLight`). How much of each, and how bright the
  walls are, is the station's (`Mood`): a silhouette from the desk, a jet that
  can be read at its own station, and walls that show from the seat.
- What stands in the jet's shadow and the lamps of its weapon bay are baked in
  its points at load (`partLight`), so they cost nothing to draw. The bay's
  doors lose the strips' light as they open and get what the floor throws back,
  weaker towards the hinge (`bayOpening`).
- Under a shut canopy is the coarser jet's cockpit, as one draw without a
  texture (`cockpitStandIn`). The whole cockpit is drawn once it opens, with
  the strips' and its screens' light baked in its points (`openCockpit`).
- The floor's reflection is drawn small, with a coarser jet, then blurred twice
  from top to bottom (`FloorStreaks`): long for the lamps, short for the legs.
  While the fire burns, the short one is as wide as the floor is looked down on:
  a fire in narrow columns shows their sides as steps.
  Long waves made at load bend it (`FloorRipples`): the floor's own normal map is
  three steps of a byte high, and leaves squares in a mirror. A wave is gentler
  the farther and the flatter it is seen (`calm`): one that moves a reflection
  by more than its own length tears it into gravel. Joints, tyre marks
  and the shadow at each wheel are worked out, without a texture (`FloorWear`).
- `joinParts` joins the jet's still parts at load, by finish, so each finish is
  one draw. What `ControlRig` moves is left as it is exported.
- The cockpit's controls are the `CTRL_` nodes. `cockpit/controls.ts` is their
  one table, panel by panel, a side a file: node, name and what its ends are
  called. What a press does is in a file for what it is about (`powerSwitches`,
  `lightSwitches`, `flightSwitches`, `defenceSwitches`, `environment`,
  `dataEntry`), and a test holds that no node is left out. They too are joined
  by finish, as a skinned mesh with a bone a control (`joinControls`), and are
  picked by boxes on the window (`pickControl`): the smallest, and of
  neighbours as large, the nearer. A screen's page is a list of tiles, painted
  on the screen and repeated as hidden buttons, so the two cannot differ.
- Tab stops once a panel, at the control last used, and the arrows go through
  the rest (`PanelKeys`). Up and down are a slider's own.
- A switch that stands for something else, a light, a source or the control
  check, follows it, whoever has changed it.
- A trim knob moves where the stick's springs rest (`trimOf`), so the surfaces
  stand out by it. The flood light and the legends are uniforms, and the
  formation strips a glow that is drawn only while it is lit (`formationGlow`).
- The cockpit's air (`environment`) settles a second at a time, and asks for
  nothing once it has.
- The keypad takes a steerpoint, as `045-60`: bearing, then kilometres. Its few
  other answers are in `dataEntry/codes.ts`.
- `jet/sensors` is what the jet sees, without React or three.js but for its
  store and its camera. An `AirPicture` gives the contacts of a second; the one
  there is, `exercise`, is a recording that is the same for the same second, and
  a dogfight can give its own. `observe` makes tracks of them, with who sees
  each. It is for a jet in the air: the screens then say SIM wherever they show
  them, and in the hangar nothing of it is shown, as nobody is there.
- Nothing radiates, burns or fires in the hangar. `weightOnWheels` is the one
  rule, a switch in the gear, and `INTERLOCKS` its table: the radar and the
  jammer on standby, the warning receiver off, chaff, flares and the laser safe.
  What reads a switch for its effect asks `isWorking`, never `isOn`. A switch
  that is held moves, falls back and says why (`refuseHeld`). Nothing here lifts
  the wheels but the tests (`useWeightOnWheels`): a flight would.
- The infrared stays on, as it only takes heat in. Its laser does not.
- On the wheels the tactical, the radar's and the defence pages are others, in
  `cockpit/pages/parked`: the plan, the hangar, the interlocks as a diagram, and
  built-in tests (`builtInTest`) that never drive a transmitter.
- On the ground the wide screen opens on a menu of cards (`pages/home.ts`), and each
  page behind it has what leads back and its neighbours over it (`pages/header.ts`, by
  `GROUPS`). The pilot leans in to a page opened there (`readPage`), and not to one that
  a switch brings up (`showPage`). In the air every page is a tab, as there is no time.
  None of the ground's pages (home, start-up, the dogfight's menu) opens there.
- In the air the wide screen can show two or three pages side by side (`panes`, in
  `useCockpit`; none is a whole screen). SPLIT adds one, and after three it is whole
  again. `page` is the part that is chosen, by its title: the tabs change that one
  (`putPage`), and a tab that another part shows has the two change places. A switch
  that asks for a page leaves it where it is, if it is there (`showPage`). Each page
  has a smaller self that fits any width it is given (`pages/panes`), drawn by the
  same functions as the whole one. What is split is kept with the tabs of that kind of
  fight, in `jet-screens`; what was kept before has no `panes`, and opens whole.
- A cockpit page with a `live` goes on by itself while it is seen
  (`useLivePage`): how often, and which part of it is drawn again. The others
  ask for no frame, and in the hangar only the infrared's does (`isOnGround`), for
  its grain. In the air the radar's is drawn ten times a second, its scope only.
- A picture that moves takes its time from `painter.readSeconds()`, never from the
  clock itself. That alone has its screen drawn ten times a second for as long as it
  is on it (`keepMoving`), on a page of the jet or in the dogfight's menu.
- The infrared's picture is true: the hangar's own meshes, each with a
  temperature, drawn 384 pixels wide in a scene of its own (`ThermalView`) and
  only when the camera turns. `SensorGlass` lays it under the page, wherever the
  page has drawn nothing. At low quality it is drawn on the canvas
  (`drawnHangar`).
- The test bench is the right monitor's page, `/bench`. `bench/benchControls.ts`
  is its one table: the screen paints it (`paintBench`), and the page repeats it
  as hidden buttons and sliders (`BenchKeys`), whose focus marks the control on
  the screen. On the jet's plan, what is out of its place is filled by the same
  mixing as moves the jet (`shareOut`). It is painted when something it shows
  has changed, and 25 times a second at most while something moves
  (`watchBench`).
- On the bench only what does something at once has a box. A switch is a row
  with its state at its end, a checklist's item a row with its number or its
  tick, and nothing is told twice: a new control is one of the shapes of
  `Control`, in one of the sizes of `benchLayout.ts`.
- A console's place can slide: `Painter.press` takes a `Slide`, which a drag
  moves, past the edge of the glass too, and the left and right arrows step.
- The jet has five sides (`JetSide`): its nose, under its bay, and three of its
  tail, from over the wing, abeam of the exhausts and up the nozzles. A button
  for each is always seen beside it (`JetSides`), and `stations.py` says where each is. Going
  under the bay opens it, and leaving shuts it, unless a hand had opened it.
- A hardpoint is marked by a point on it, named only while it is pointed at,
  focused or chosen, and has none while the jet hides it: names all at once cluttered the picture. It
  fades in once it has its place (`jet.css`). The tail's sides have none
  (`markedAt`).
- `jet/hardpoints` is what the jet carries, a store for each hardpoint, without
  React or three.js but for its zustand stores. It is saved in `jet-loadout` and
  read with care. `StoreRack` has room for a full load from the start, so a
  change makes no new mesh.
- A store is a model of `stores.glb`; what hangs on a hardpoint is a load
  (`loads.ts`): a store, or a rack of two or three of it, as `aam_short_range_3`.
  Racks go under the wings only, and `rackGeometry` makes them, as the file has
  none. `stationsOf` says where each store of one is, for `OtherStores` too. The
  ids and masses are those of `crates/combat/src/loadout.rs`: `racks.test.ts`
  asks `rules.wasm`.
- Each engine is a model of its own (`TwinSpool`), turned a frame at a time by
  `turnEngines`. One lever, the flight's throttle, asks both; the nozzles, the
  flames, their light and the dials follow what each has spooled
  (`engineReadings.left` and `right`). Off, or at idle and settled, they ask for
  no frame.
- `jet/power` is what feeds them: a battery, the cables from the desk, a small
  turbine (the APU) and a generator an engine. `powerModel` holds its rules,
  and why a start is refused, in words. `usePower` holds its switches, and `act`
  throws one, whichever screen it is on. The jet is parked on the cables, so its
  cockpit is lit for who touches nothing.
- `checklist.ts` has the two procedures. An item is ticked by the state of the
  jet, never by the press on it, so any order will do. The start opens with the
  external power ticked, as the jet is parked on it, and ends by unplugging it
  once both generators carry the jet. The switches a start
  needs besides are on as the jet is left, and the cautions name one that is not.
  The red button throws the same switches by itself (`automatic.ts`), until a
  hand takes one. A shutdown by itself goes back to the cables first, and leaves
  no one in the dark.
- The cockpit shows it on three pages, each a tab of the others. The start-up is
  a map (`powerMap`), with a switch for each part (`powerNodes`) and what a start
  needs next marked by `checklist.ts`. The last source of power is not switched
  off from the screen, which would go dark with it. The engines are on a test
  stand (`testBench`), with half a minute of their readings (`engineTraces`), and
  the whole jet is seen through (`overview`), each part a way to its own page.
- Without power the cockpit's screens and legends are dark, and answer nothing
  (`whileLit`, `lightLegends`). The switches still do, and say why under the
  pointer.
- The flames are `@aeronautic/afterburner`'s, marched at half the window's size
  or less in a pass of their own (`PlumeView`) and laid over the scene. What
  hides them is `LampDepth`. They light the hangar and the jet by one formula, a
  line of light, in the baked materials (`engineGlow`): the jet by the nearer
  engine's, the room by the two as one, on the stronger's side. Of the jet's, a
  point ahead of the nozzles sees only what clears the nozzle's lip
  (`pastNozzle`), so the nacelles are dark, but for a weak graze on their last
  metre (`nacelleGlow`), and the deck beside the fire is not;
  and the root of a flame, white with heat, gives most of it.
  The jet's paint takes nearly all that falls on it, so most of what is seen of
  them on it is mirrored along the skin (`flameGleam`), in the canopy's mirrors
  too, by a lobe as wide as a satin paint's: with a narrower one a single panel
  that leans its way shines, far from the fire. What the jet hides of the
  tunnel's mouth is a rule of thumb (`pastHull`), and the
  strips' light on it is held back while it burns, as an eye would.
- The march is cut by the small depth only where something stands well before the
  flames, and a little less than it hides. The petals and the wings cut them in
  the overlay, which is tested against the window's own depth at the place where
  each ray meets a flame (`flameDepth`): no stair at half the size. That place is
  never past the tunnel's lip, or its ribs and its end would cut the glow with a
  hard edge. Their glare is a draw of its own, as it spreads over what stands before them.
- Nothing is lit ahead of a flame. `FlameFront` is the one place that says how
  far each has come and how bright it is: the igniters' flash, its root, its
  growth aft and a surge 15 % past what its fuel holds. The shader draws it by
  that power, and the jet, the floor and the tunnel take their light from it, not
  from the fuel (`lightByEngines`, `burnTunnel`); `test/flames.test.ts` holds
  that. The power goes to the shader as aeronautic's throttle (`plumeThrottle`),
  for each engine to have its own. The engine's stayed under the library's
  threshold while the fan spooled up, with the reheat lit: no flame, and all of
  its light.
- The floor reflects two plain cones for them (`ReflectedFlames`), drawn again
  only when they have changed.
- Behind the nozzles stands the exhaust tunnel, as in a hush house (`TUNNEL`).
  Its inside is no baked material: `TunnelMaterial` works out its holes, its
  soot and its small lamps' pools from where a point is, without a texture, and
  lights it by the fire. `burnTunnel` is all that a frame costs it, a few
  numbers: how far the fire has gone in, so the ribs light up one after the
  other, how strong it is, how hot the lip still is, and a clock. A hole of its
  liner is there whole or not at all, by where its middle is, or a rib cut teeth.
- The two lamps over the frame light it, the lip and the floor before it by a
  formula (`workLamps`): their baked light is in the hangar's lightmaps, which
  each station's mood holds back.
- Its lit mouth throws light on the jet and the floor, and its frame shades what
  is behind it (`mouthGlow`, `pastFrame`): both are inside `engineGlow`'s
  branch, so with the engines off no pixel pays for them.
- What glows has one number, how much light it gives, and `emberColor` makes the
  colour of it as a black body has it: deep red, orange, and yellow-white only
  where the fire ends. AgX greys a bright orange to peach, so it is given a
  little less than no blue. Three cuts that off in a `colorNode`: the tunnel, the
  floor and the flames' overlay have a `fragmentNode`.
- What stands round the mouth (`HANGAR_Tunnel`) is one draw with a material of
  its own, `TunnelFrameMaterial`: baked light as the hangar's, but with normals,
  a shine and one picture laid over all that faces the jet (`tunnel_plate.avif`:
  shade and stencils, relief, yellow paint). Its relief leans the light of the
  two small lamps over it as well as the fire's. The lip's colours, its sheets
  and the straps of the liner are worked out (`tunnelSteel`).
- The plate round the mouth is lit from the lip's crown, so near and so flat that
  it is dark within a metre and each bolt is lit on one side, with soot fanned
  over it (`frameGlow`). The floor mirrors two flames and the mouth by a formula
  (`flameGloss`), as its drawn reflection holds back what shines like a lamp.
- `LightUp` is what the moment of lighting adds: one flash of a quarter of a
  second, never two within a second and a half, sparks, more of the steam
  that the spray ring gives (`TunnelPuffs`), and lamps that lose a fifth of their
  light for half a second (`lampsLeft`). The waves on the liner change its
  light by less than a tenth: nothing here flashes three times a second (WCAG
  2.3.1). After, the lip cools for some fifteen seconds, and asks for frames
  only till then. With reduced motion there is no moment: the tunnel is lit, and
  still.
- How the flames look is `plumeLook.ts`: aeronautic's numbers, and two of its
  shader hooks. One lays out the fire by itself, after photographs of engines in
  test cells: a body that fills its nozzle, blue-white with a hard edge where it
  leaves, its fuel's colour and torn by aeronautic's eddies farther on. It narrows
  as it goes, for the two to stay two, and its threads both streak and tear it. In it
  are diamonds, a small core in a glow without an edge (with one they were kites
  laid on the flame), on a hot thread, each about half as bright as the last, for
  them to be no string of pearls. More reheat has them farther apart, six
  and not three, in a flame twice as long and less red. The other shows the flame holder
  up a nozzle, in place of a white disc. The
  march's noise goes from pixel to pixel only (`ditherScale: 0`), as
  `readPlumes` can even that out, and not the comb it makes from place to place.
- `flameColors.ts` has the colour of all that is of the flame: the gas, its light
  on the hangar and on the jet, its images in the paint and the floor, the steam.
  What glows by its own heat has no part in it: the liner, the lip and the pipes
  are orange, and take the flame's colour only as light on them.
- A flame is orange by its soot. This one burns clean, so there is the gas's own
  light: blue at the nozzle, and violet farther on, where its pink is taste. AgX
  greys what is bright, so the gas has hardly any green. Ask `strongestOf`
  whether there is light, and not `x`.
- Hot air shimmers as the overlay reads the flames' picture a little beside the
  point it draws (`shimmerAt`): one more read, and no pass. What is behind the air
  stands still, as the scene's picture would have to be copied for that. Not at
  low quality, nor with reduced motion.
- At `/bench` the left monitor shows a camera on the nozzles (`EngineCamera`):
  the scene again, 512 pixels wide and thirty times a second at most. Not at
  low quality.
- The petals are a skinned mesh, a bone each, as the cockpit's controls are
  (`joinToBones`).
- The canopy is moved by `Canopy`, once for all of the jet's models, along the
  curves of `canopyCurves.ts`: a rig moves what it has no rate for in one frame,
  and a finer jet that takes the coarser one's place finds it half open. The
  handle, the screens and the bench only say whether it should be open.
- An act (`useAct`) is what the visitor's own body does: climbing in or out, or
  an ejection. `Staging` then carries the camera, and any key or press goes to
  the end. The address changes first; `usePlace` says where the visitor still
  is, for the light and for what of the jet is shown. An address that is opened
  directly has no act, and neither has reduced motion, which cuts.
- The eject handle takes a pull, a hold of 0.6 s or two presses (`ejectPull`).
  The curves of an ejection are in `ejectionCurves.ts`; its flash is the page's,
  not the scene's.
- All that shakes the picture goes through `shake`, from `EngineTremor`: by what
  is spooled, the reheat's lighting and the place it is felt from
  (`tremorCurves.ts`), none of it where a page is read. It comes after the
  floor's reflection has been drawn, which would otherwise be drawn anew at every
  frame. Dust and smoke are `Puffs`, one draw each, moved by the vertex shader.
  Near the tunnel's steel they fade by a formula (`clearOfTunnel`), not to be cut.
- The first picture waits for the coarser jet only. A finer one is fetched for
  who goes to the jet, its seat or the test bench, and replaces it there: see
  "What is downloaded, and when".
- The lamps' light is a small picture of its own, laid over the scene
  (`LampView`): beams and glares cover the whole window several times over. It
  is drawn when the camera, the jet or a switch moves, so any other frame pays
  one read a pixel for them all. What hides them is a depth picture of the same
  size (`LampDepth`), which the engines' flames share. The beacons flash in two
  frames, lit and dark (`useFlashing`); a steady lamp asks for none.
- What is laid out for the window is on `WINDOW_LAYER`, so that no other camera
  draws it. The hangar's own layers begin at 3: three gives 1 and 2 to a headset's
  eyes, and what is on one of those is seen by one eye only.
- The keyboard and the mouse on the desk follow the visitor's hands at the
  console's addresses only (`useIsAtComputer`). The mouse's cord is a piece of
  the desk's mesh: at load each of its points is told how much it follows the
  mouse, and the vertex shader bends it (`MouseCord`), its waves deeper or
  flatter for it to keep its length.
- With reduced motion, stations are cut to, and nothing sways or blinks.
- Everybody gets the hangar, and what crawls the site gets the text (the script in
  `index.html`). A text that was asked for lasts from link to link, not through a
  reload. Where the hangar broke, a note over the text says why (`tellWhy`). A first
  picture that is black is drawn again for about a second before it counts as broken,
  and in WebGL never does: a headset's browser gives black copies of good pictures.
- `?quality=low`, `medium` or `high`, `?renderer=webgl` and `?view=text` or
  `hangar` override what the device would be given.

## No menu

The scene is the way round the site: what is pressed in it leads somewhere.
`src/access` makes that hold for a mouse, a finger, a keyboard and a screen
reader.

- The way back, the sound, the sides of the jet and, at the desk, the text version
  are buttons that are seen.
- Beside them, "Fullscreen" gives the page the whole screen (`shell/fullscreen.ts`),
  as in the dogfight's setup and over a fight flown by touch. In the hangar's frame
  it is the hangar that goes fullscreen, and the fight with it. An iPhone lets no
  page do so: there a line says that the Home Screen opens it without bars, hence
  `hangar.webmanifest`. A headset is not offered it.
- `keys.ts` is the table of each place's hidden buttons. A press on one does what
  a press on its thing does. They are buttons and not links, as Safari's Tab goes
  past links. A console, the bench and the cockpit have hidden buttons of their
  own for what they hold, so there the table only has the ways out.
- While a button has the focus, its thing is outlined and named. One that stands
  for no thing, such as the text version, shows itself. The mouse, or a headset's
  ray, gets the same outline, and a first visitor sees each drawn once (`useFirstCue`). Who
  asked for less motion sees them too, without the drawing.
- A finger cannot hover to find out what answers, so on a touched screen the desk has a
  bar at its foot (`DeskTabs`), as the jet has its sides, and not the first visit's
  names. Beside the jet the way into the seat is a button (`ClimbIn`) on every screen.
  Nothing of this floats over the picture: marks on the things themselves looked bad.
- A headset's browser can number the click of its ray otherwise than the press, and
  React Three Fiber then drops it. `clickAsPressed` makes the click itself there.
- An outline is an SVG path over the canvas: it has no shader, is a hair wide at
  any distance, and costs nothing while nothing is outlined. Whoever has the
  thing says how to find it (`placeOutline`); `OutlineTracker` puts the lines on
  it in each frame that is drawn.
- The jet is found by a few dozen boxes round its lightest model (`BoxTarget`),
  not by its triangles. Beside it, its sides are a row of buttons at the bottom
  (`JetSides`). A drag sideways or the left and right arrows go round it too
  (`useJetTurns`), but nothing may need them: nobody finds a drag by themselves.
- Words over the picture are bright, on a dark backing of their own as small as
  they are: the lit floor and the switches make bare text unreadable.
- The guarded button on the desk starts the engines, or stops them, and goes to
  the bench.
- `/doors` answers, but nothing leads there for now. A test holds that, and that
  the buttons reach every other place.

## The hangar in a headset

In a headset's own browser (`isHeadset`) the page has "Enter VR" beside its other
buttons. It puts the visitor in the hangar, at the station they were reading. No
other browser fetches `HangarVisit`, which leads the rest of `src/headset`. How a headset is
taken on and off again is `WornSession`, for the hangar and the fight alike: each is a
`WornPlace`, which `useWornSession` fetches.

| To                                     | Controllers                                                  |
| -------------------------------------- | ------------------------------------------------------------ |
| Press a thing, a link or a button      | Touch it, or point at it and pull the trigger                |
| Move a switch, a knob or a lever       | Grip it, and move or turn the hand                           |
| Pull a slider, a handle                | The same, with the trigger held                              |
| Go back, and from the desk to the page | B or Y, or the plate at the lower left                       |
| Change what a hardpoint carries        | Its diamond on the jet, then the board                       |
| Stand elsewhere on the floor           | Either stick ahead, point at a place, let go                 |
| Turn on the spot                       | Right stick sideways                                         |
| Go round the jet                       | Left stick sideways, or the plate                            |
| Face ahead in one's place again        | Either stick pressed, the plate, or the headset's own button |
| Move the seat closer, higher           | The plates over the right sill                               |
| Scroll a page                          | Either stick, up and down                                    |
| Hold the jet's stick, and its throttle | Right grip, and left grip, squeezed; lean and push           |
| Move them by thumb                     | Right stick, and left stick of a hand that grips nothing     |
| Pick on the screen, throttle in hand   | Left stick moves the cursor, and pressed picks               |

- The visitor is taken to a station with their eyes shut (`eyelids`): the hangar
  goes dark, `Wearer` moves the room, and it comes back. The camera never flies,
  shakes or sinks, as that makes one sick (`isCameraStill`).
- `stances.ts` says where they are at each station: standing over the station's
  view, sitting between the monitors, or in the seat with their eyes where the
  page's camera is. How tall they are does not count. From there on their head
  moves as it does in their room.
- Both hands (`Hand`) point and press at once. Of a thing that both are on, only the
  one that pressed last is told, as a monitor has one pointer.
- The seat is where a fight has it, and is moved by its wearer (`seatPlace`): by the
  plates here, and by the menu's set-up in a fight. It is kept between visits.
- `Strides` has them walk about: a ring where a hand points, and then a blink. The
  grips have the parked jet's stick and throttle as in a fight (`SeatGrips` for both,
  and `ParkedLevers`), by the same rules.
- The hardpoints' markers are elements of the page, which a headset does not show.
  `HardpointAnchors` gives `useLabels` where they are, `StoreMarks` draws them in the
  scene, all at once, and `StoreBoard` is the choice of what to hang (`storeCells`
  lays it out). What a marker says and does is the page's own: `hardpoints/labels.ts`
  and `labelActions.ts`.
- A hand is a mouse to the rest of the hangar. `SceneHand` gives React Three Fiber
  the events of one, and `CockpitHand` aims the cockpit's own pointer
  (`cockpitInReach`), so that whatever answers a mouse answers a hand. What is new
  in the scene needs nothing for it.
- What HTML shows over the picture is not seen there. The name of what is aimed at
  is a `Plate` by the hand, and the ways out are bars of glass in the room (`WayBars`).
- The floor's reflection, the lamps' light and what hides the flames are pictures
  for one eye. They are drawn once for both, from between them (`PictureEye`), and
  each eye finds its place in them by the point it looks at (`pictureLens`), not by
  its pixel. They are a little wider than what is seen, half as wide in pixels, and
  drawn anew in every other frame that the head moves in. On the page the lens is
  the pixel, as before.
- Three keeps its shaders and buffers by the format of what it draws into, and the
  reflection's is the eyes'. `keepEyesApart` has it keep both, or each would throw
  out the other's in every frame.
- A new shader that reads `screenUV` of such a picture has to go through that lens,
  or it is right for neither eye.
- Whoever goes on in VR to another page has the page itself after 45 seconds without a
  picture (`granted.ts`), and can press for VR there: nobody is stuck in the dark.
- Compilations ask one after the other (`inTurn` in `rehearse.ts`). Two at a time took
  each other's state in three: one failed, and the next picture could go into a target
  that nobody sees.
- VR begins after the first picture, also where the browser carries it over from
  the page before: the canvas stays black meanwhile, and would be given up.
- The menu's "Controls" are shown on the jet's screen itself (`deck/controllers`),
  and its other pages are left out: they are the dogfight's, and would end VR.
- A fight that is asked for in the headset gets the hangar's own session (`headset/handover.ts`,
  below). Only where the fight is on its own page does the session end with the hangar's: it
  goes to `/dogfight/` with `worn` in the address. The
  headset ends VR there, and says to the new page as it opens that it may go on
  (`sessiongranted`). It takes the answer only then, so a script in the page's head
  asks for the session, and `granted.ts` keeps it until the picture is there.
  Where a browser says nothing, the fight begins with a press on "Fly in VR"
  (`askOnceWorn`).
- What "On a Meta Quest" says of WebGL, of the window's frames and of depth holds
  here too, and `headset/session.ts` is shared by both.

## Sound

All of it is synthesis, but for the voices of the dogfight: noises, tones and short sounds computed when they are
first wanted (`synthesis`), and nodes of the Web Audio API that filter and place
them (`graph`). It is a chunk of its own, some 8 kB, fetched at the visitor's
first press while the sound is on, as browsers let nothing sound before one.

- `player` (`SoundPlayer`) is the page's side: the context is made in the press
  itself, for Safari, and is suspended when the sound is off or the tab hidden,
  and closed for the text. Then nothing of it runs. It never asks for a frame.
- `Soundscape` is the hangar as it is heard. It is told what is there (`Hearing`)
  and works on any context, so a scene can be recorded with
  `OfflineAudioContext` and measured. `LiveSoundscape` tells it of the page, in
  each frame that is drawn (`Ears`).
- Things stand at their `places`, heard through HRTF panners, with a cone for the
  intakes and the nozzles. The hall answers through a generated impulse response
  (`makeHall`), the low end goes all ways, and the cockpit is a low-pass filter
  the canopy opens (`hearThroughCanopy`).
- What an engine's readings sound like is one function without a sound in it,
  `mixEngine`. Each engine has its own voice, only while it turns, and the right
  one turns a thousandth faster, for the two to beat.
- A part of the jet that moves is heard by its motion (`movingParts`,
  `MotionWatch`), and the cockpit's controls by their state (`cockpitCues`).
  Anything else asks for a short sound with `playCue(name, position)`, which
  costs nothing when nobody listens. `strikes.ts` is their one table.
- A number follows another by a `Glide`: set at once it would click. The output
  is compressed, limited, then bent under -1 dB of full scale (`Output`).
- M turns it on and off, but at a console, which takes what is typed.

## Shaders, and the first picture

A shader takes a graphics card up to half a second to compile. Drawn with before
it is ready, it holds the page still. So:

- `vite/hangarPreloads.ts` asks for the code and the first files with the page.
- three is taken file by file (`three/src`), so that what nothing uses is left
  out, and its WebGL backend is a chunk that only a device without WebGPU
  fetches (`createRenderer`).
- `HangarCanvas` stands for R3F's `<Canvas>`, which knows all of three by name
  and so ships it. An element that is no `<primitive>` has to be given to
  `extend` there.
- R3F is version 10, a beta, by its exact version: what is not in its types is
  only read in `steadyFrames`, which has no frame told that it is long. Its
  camera is taken out of the scene again, for the passes of our own that draw
  from it before the picture. Of two `useFrame`, the higher `priority` runs
  first (`dogfight/scene/frames.ts`).
- `FirstPicture` keeps R3F's loop stopped, records what the first frame would
  draw (`recordPasses`), and has all its pipelines made at once
  (`compilePasses`). Only then is anything drawn.
- `warmUp` is a queue for idle time, one thing after another: every pipeline out
  of sight, the lamps, the flames, and what draws files that may never be
  fetched. For those `JetToCome` makes a jet and a store of a few triangles, by
  the code that makes the real ones (`standIns`): the finer jets, their cockpits,
  the stores and the infrared then find all of theirs made. A finish drawn in a
  new way there (another attribute, a glow, glass) wants a part in it.
  What comes later is compiled again before it is shown (`prepareJet`,
  `usePrepareOnJet`): with nothing left to make, that is its nodes only.
- One pipeline does for all that is drawn alike, and stays (`keepPipelines`).
  Three lets go of one with its last user, just before the finer jet asks for it
  again. So that shaders are alike, all skeletons have room for the same number
  of bones (`joinToBones`) and all stores for as many of a kind
  (`MOST_OF_A_KIND`: a full rack on each pylon).
- Few shaders are made. A number that differs between materials is a `uniform`,
  not a constant; every finish of the jet shares one set of nodes, which read
  the material being drawn (`JetMaterial`); a mesh without a texture reads a
  texel (`plainTextures`); the reflection has the picture's format, samples and
  colour space.

Three knows a render target by its format, samples and depth alone. Two with the
same must have the same colour space: a pipeline is made over several frames, and
for the space of the target that was drawn last, so it was made again when it was
first drawn with (`test/lamps.test.ts`).

`check:pipelines` visits every station of a built site in a hidden Chrome,
presses all of the test bench but its ways out, starts the engines, shows the
cockpit's sensors, hangs each load under a wing, and fails if a pipeline is made
meanwhile, or a preloaded file is not used. Run it after a change to a material,
a light or three: `rehearse.ts` uses parts of three's renderer that are not
public.

The jet's normal maps are kept as two channels on the card, for half the memory.

The four samples a pixel of the hangar, its reflection and the dogfight's solid picture
are thrown away once they are smoothed (`keepSamplesInChip`, `storeMultisampled…`). Where
the browser can say so to a phone's graphics chip, it never puts them in memory. So
nothing may read the depth of the picture that the hangar draws. Safari 27.2 can be told
so too, but its graphics process breaks down over it, so it is not (`fitSafari`).

`fitSafari` also has new buffers sent instead of filled by their mapped memory: Safari has the
page wait for its graphics process for that, once for 3 seconds as the dogfight loaded.

## What is downloaded, and when

With brotli the desk takes some 1.3 MB, half of it code, and nothing more by
itself but the plan on the monitor (25 kB) and the code of the lamps and flames.

| What                                      | Size    | When                                                                               |
| ----------------------------------------- | ------- | ---------------------------------------------------------------------------------- |
| Hangar, desk, cables, `jet-2`             | 0.79 MB | With the page                                                                      |
| The night's light, and the tunnel's plate | 0.17 MB | With the page                                                                      |
| `jet-plan`, traced for the monitors       | 25 kB   | After the first picture                                                            |
| `jet-1`                                   | 1.30 MB | After the first picture, unless the network is slow; else as the visitor goes near |
| `jet-0`                                   | 3.28 MB | At the jet, the seat and the bench of a desktop                                    |
| What is written on the panels             | 0.12 MB | With `jet-1`, in a headset alone: its own is a quarter as wide (`sharpLegends.ts`) |
| `stores`                                  | 0.26 MB | At the jet, when the bay opens, or when something hangs under a wing               |
| The day's light                           | 0.12 MB | When the doors open                                                                |

- `chooseJetLevel` says which jet. `hasRoomToSpare` measures the network by the
  page's own first files: 2.5 megabits a second and no wish to save data, or
  nothing is fetched ahead. The browser's own number is only asked for where the
  page has none, as Chrome says 1.5 in a new profile, on any line.
- The skin of `jet-1` and `jet-2` is level 0's, reduced by meshoptimizer with its
  normals weighed as its shape is (`tools/jet/pipeline/skin.js`), and its normals
  are kept in ten bits: a dent of half a degree is seen in a lamp's reflection.
- The models' points are laid out by `tools/hangar/pipeline/pack` for brotli, and
  read back by `planes.ts` as three wants them: a third smaller than meshopt's
  codec leaves them. It is an extension of our own (`PORTFOLIO_planes`), so other
  viewers want the file through `unpack` first. All normals become shorts,
  for one pipeline to draw them all.
- Places are whole steps of a power of two: 1 mm in the hall, 0.5 mm for the
  cables and 0.1 mm on the desk.
- Pictures are AVIF: at the same error half of WebP's bytes, and no blocks in a
  gleam. As KTX2 the skin alone would be 1.6 MB.
- A panorama of light is an 8 bit AVIF of its logarithm (`panorama.ts`), 17 kB
  for the 208 of an EXR, and needs no EXR reader. It is read off a canvas. Where a
  browser gives noise for that, the jet shines with an even grey.
- The loading screen counts what is on the way (`sentBytes`), not what it unpacks
  to. nginx sends files that are compressed at the build (`scripts/compress.ts`).

## The loading screen

The jet is drawn as lines where the first picture will show it, lit from nose to
tail by what is loaded, and gives way to the jet itself.

- `vite/jetLines.json` has the lines as points in the hangar, in metres, by how
  bright they are. They were traced once from `jet-1.glb` as it is parked: its
  outlines from the desk, and its edges. A jet of another shape needs new ones.
- `vite/jetDrawing.ts` writes them in the page at the build, as the desk's two
  cameras see them, so a station that is moved moves the drawing too. It asks
  for no file, and is there with the first paint.
- `loading.css` moves transforms and opacities only: a window that goes along
  the jet, and what is in it as far back.
- It takes no time of its own: the hangar is shown as soon as it is there.
- The dogfight is a page of its own too, by its address, and starts with the same screen:
  `jetDrawing.ts` writes `vite/loadingJet.html` in both. A quarter of its bar is the
  scripts, then come the rules, then the models (`dogfight/main.tsx`).
- Pages go over into one another (`@view-transition`). The rule is in the pages
  themselves, before their style sheets: Chrome decides at the first of those.

## The glass

All that is pressed and is not in a scene is of [Glisse](https://glisse.kelvinzhang.com)'s
glass: `Button`, `Glass` and `TabBar`, sized and lit for this site in `shell/glass.css`.
It bends what is behind it, gives way under a finger, and the lens of the tabs lifts,
follows a drag and springs to where it is let go. The screens in the scene have nothing
of it.

- Chrome bends what is behind an element by itself. Safari knows no SVG filter in
  `backdrop-filter` (WebKit bug 245510), so there Glisse draws the glass from a canvas
  that it reads when it likes. The hangar's own is empty once it is shown:
  `MirrorFeed` copies what is under the glass, in the frame that drew it, to the two
  hidden strips of `MirrorStrips`. Glisse looks for them where the glass is, and takes
  what is in an element with `overflow: hidden` as cut at its edge, so `body` has none.
  Each copy has Safari's page wait for its graphics process, so the strips rest for
  nine times as long as a copy took, and take the last picture in any case. It is made
  once the frame's code is over (`afterFrame`): Safari never shows a picture that was
  read before. Glisse takes a canvas as another picture in each frame of the screen:
  `vite/libraryFixes.ts` has it go by the strips' count of copies, so that it rests
  while nothing moves.
- It is set as Apple's own is over a dark picture (`glass.css`): nearly clear, a fine
  bright rim, what is behind bent far in, and words in the device's typeface. Over text
  it is darker and frosted, for its words to be read.
- What is at the top of the hangar is a round of glass each, with a picture and no word
  (`shell/Icon.tsx`: solid shapes, most of them Phosphor's). Those of the sides of the jet
  are its own plan, with the part that is meant lit on the rest, which is faint. A name is read aloud and
  shown under a pointer. Only the dogfight's has words, while an opponent is waited for.
- What is chosen from a list is on a sheet from the bottom (`shell/Picker.tsx`): what a
  hardpoint carries, and what a replay shows. It is a modal `<dialog>`, dragged down,
  or shut by Escape, its button or a press beside it. The keys pressed in flight are not
  on one: it would hold the fight's own.
- In Safari the glass over the text blurs and has its rim, without the bend. The lens
  of its tabs bends the words in every browser.
- `.glass`, `.glass-key` and `.glass-tabs` are a still glass that looks the same: for the
  pages as they are written, without scripts, and for the account's, whose policy lets no
  script add a style. `.glass-sheet` is a panel that scrolls.
- The dogfight's keys give way too, but nothing is bent over a fight
  (`data-glisse-refraction`), and nothing is blurred there on any screen: it would be
  worked out again for each frame.
- What follows a pointer or the camera is `--glass-solid`, without a blur.

### The replay is the reference

The page of a replay (`dogfight/menu/film`) is what every page looks like. What it does:

- **The content is the page.** Only what is always wanted lies over it, at the head and at
  the foot, on a shade and not on a plate.
- **At the head, rounds of glass** with a picture and no word: the way out on the left,
  what acts on the page on the right. Never more than three. Words get no glass.
- **All else is on a sheet from the bottom** (`Picker`), behind one key that says More.
- **Lists as in a phone's settings**: one plate with hairlines, 52 px a row, a tick at what
  is chosen, a chevron at what opens another page, a switch for what is on or off.
- **The device's own typeface** (`--glass-words`), in few sizes: 700 for a title, 590 for a
  name, 510 for a label on a picture. B612 is for the screens in the scene.
- **White, grey and glass.** A colour says something: a team, a threat, the part that is cut.
- **It leaves**, if it can: while a film plays the controls fade, and a tap brings them back.

A headset has the same, painted on canvases that hang in the air (`src/headset`). All of them
are a `GlassBoard`: panes of dimmed glass with parts that a hand presses, painted only when
they say something else. `GlassBar` is a row of keys, `glassKeys` how a key, a stepper and a
row are laid out, and `GlassList` what is chosen from, with its tick, over the key that opened
it. An icon has no word on it: the hand that points at it says its name (`HandSigns`). The page
and the headset draw the same icons (`shell/shapes.ts`). Sizes are in millimetres a metre away,
and a key is 52. The menu on the wide screen is one of the jet's own screens, and stays so.

## The text version

Vite alone writes one `index.html` with an empty body. `vite/prerender.ts` runs
the React components of `src/document` once, at the build, and writes a file for
each address: `/projects/earthkit` is `dist/projects/earthkit/index.html`, with
its own title, words and structured data. `sitemap.xml`, `feed.xml` and
`robots.txt` come from the same list. `robots.txt` keeps search engines off
the folders of `public/` (models, textures, tiles, voices), and leaves `/assets/`
open, which they need to see a page. nginx serves files, and nothing renders on
a server.

- The page needs no script. The one it has chooses between the text and the
  hangar, and only fetches the hangar's code for the hangar.
- `document.css` is its whole look, on the glass of `shell/glass.css`. It is set in
  the device's own typeface, so there is none to load. On
  a phone the sections are a bar under the thumb, elsewhere they are at the top.
- `liveGlass.tsx` puts Glisse's bar and links in the place of the written ones once the
  text is shown. A section then opens without loading the page (`goTo`), so the bar stays
  and its lens slides there.
- Behind the hangar the text follows the camera: `pageText.ts` fetches the page
  of the address it goes to, so a screen reader has it.

## An article

A Markdown file in `content/articles`: see the README there.

## The dogfight

`/dogfight` is a page of its own (`dogfight/index.html`, `src/dogfight`): the
hangar's code holds none of it. On a computer the hangar keeps that page in a
frame over itself (`src/deck`), with its own renderer, styles and keys. The rules and the server are in `crates`, whose
README has the protocol.

| Folder    | What it holds                                                               |
| --------- | --------------------------------------------------------------------------- |
| `flight`  | The rules as WebAssembly, the visitor's jet ahead of the server, the other  |
| `net`     | The server's words, the line to it, and training without it                 |
| `input`   | Keys, controllers and touch, as one pair of hands                           |
| `combat`  | One fight as the page has it, which the three below read                    |
| `boot`    | The visor that is dark between two places, and the helmet's test of itself  |
| `ground`  | The land: its triangles, its shadows and its colours                        |
| `replay`  | A fight's last seconds or a whole flight, shown again from outside          |
| `clips`   | A moment of a replay, made into a video to be shared                        |
| `scene`   | Sky, sea, jets, missiles, and what they leave in the air                    |
| `sky`     | Night and storm: the air by the hour and the height, rain, lightning        |
| `clouds`  | earthkit's clouds, drawn without an earthkit globe                          |
| `glass`   | The sun's glare and a cloud's drops on the canopy                           |
| `hud`     | The helmet's display, its cautions, and what the load does to the eyes      |
| `school`  | The lessons: what is said in them, how they go, and what the server says    |
| `sound`   | The engines, the air, the gun and the tones                                 |
| `voices`  | What the plane and the instructor say aloud, and when                       |
| `board`   | The menu, as the cockpit's wide screen shows it                             |
| `haptics` | What a phone's vibration tells the hand, and when                           |
| `menu`    | What is still laid over the picture: a caption, a replay's keys, touch keys |
| `notices` | Being told of who looks for a fight, with the page closed too               |
| `vr`      | The seat, the visor, the hands and the menu for who wears a Meta Quest      |

- The display is the helmet's (`HeadUpDisplay`): speed, height, heading, G, lever
  and weapons go with the head, the horizon and the marks stay in the world, and
  there is less of it while the pilot looks aside, with `LIM OFF` once the screen
  that says it is out of sight. No word is written over a screen of the cockpit
  (`Scope.keepClear`), but for a warning that will not wait. It marks what the
  sensors have (`readSituation`) and makes up no range for a track that only its
  direction is known of.
- The pilot lays out what goes with the head (Setup, Helmet): each item is dragged, made
  larger or hidden, and all of it made narrower, moved down or written smaller. An item is
  painted by `Scope.placed`, which moves and scales what is drawn, so that no painter knows of
  it. What was moved stays where it was put, also over a cockpit screen. The warnings and the
  hints cannot be hidden. The horizon and the marks stay in the world.
- The lock's circle can be put under the middle of the sight. The lock is then taken there too:
  `HeadUpDisplay` hands the angle to `HeadLook.aimDownRadians`, and `Combat` asks the
  server for that way instead of the head's.
- `hud/arrange` is what it is laid out with: `Arranger` for a pointer or a ray, `arrangeKeys`
  for the keys on the page (`ArrangeBar`) and in a headset (`ArrangeDesk`, which has them
  as icons and steppers by `arrangeTools`). The menu is
  shut meanwhile, and `paintArranging` writes something in every place. What is chosen has
  corners to size it by, and what is dragged snaps to the middle, the edges and the other
  items (`snapBox`). A headset, a
  desktop and a phone held either way each keep a layout of their own
  (`deck/arrangement.ts`), in `dogfight-look` with the visor's colour, and so with the account.
- In a headset the display hangs still while it is laid out, and its things are moved as a
  headset's windows are (`vr/loose`). A hand holds one with the trigger or the grip, and
  drawing it nearer takes it off the display: it then has a place in the cockpit (`hung`),
  goes with the head or stays, and always faces the eyes (`Carry`). Up to three pages of the
  wide screen come out the same way (`LoosePages`), answer a press there, and go back when
  they are let go of by the screen. Nothing hung costs nothing: hung items are painted on one
  second canvas (`Sheet`) in every other of the visor's frames, and one page a frame at most.
- Nothing is behind the items while they are laid out, and the world stays lit
  (`Moment.isArranging`). Only what a pointer or a hand is on has an outline
  (`Arranger.pointed`), and what is chosen has its corners.
- Glass in the cockpit is only dimmed, with no blur and no shine: `headset/glass.ts` paints it
  for all that hangs in the air and the loose pages, and `dogfight.css` sets it for the page.
- Behind a menu the cockpit is dark by the picture's exposure. What a hand points with, and
  every `Plate`, has to go through `glowAsScreens`, or it is as dark as the rest.
- The helmet has four views (`useHelmet`), put on anew for each fight: its marks
  on tracks, seeing through the jet (the jet fades to a ghost, `ghost.ts`, the
  screens stay), a night view and a thermal one, of which only one is on at a time.
  Each has a tile on the wide screen, a key and a button on a touched screen. On a
  controller one hold goes from the bare eyes to night, thermal, and back.
- The night view gathers what light there is, and the thermal one shows what is
  warm, by day as by night (`scene/sight.ts`). Both are a part of how the picture is
  turned to the screen's colours, so they take in flames, smoke and rain too, and
  leave out what is nearer than `OWN_METERS`: the pilot's own cockpit. Another jet is
  drawn by how warm its parts are (`HeatMaterial`), and is a hot point where it is
  too far off for its shape (`HeatGlints`), unless a storm's cloud is between.
- A fight has one of four skies (`crates/README.md`, "Four skies"). `Skies` has it all
  follow from the fight's own clock and the height of the eye. `writeAir` says what
  the air is like there, and `scene/air.ts` hands it to every shader. The full moon
  stands where the sun does, as the land's shadows are worked out for that way once.
- A storm's clouds are two sheets with haze between (`StormDeck`), on every device
  alike: earthkit draws none meanwhile. The `Lightning` is the same for both pilots,
  flashes twice at most in six seconds, and is left out with the rain for who asked
  for less motion. Its `Thunder` takes its time to the ear.
- The launch zone beside the target goes from the least to the most range of a
  lock, on a scale that stays the same for each missile. How far the missile gets
  as both jets fly just now is said in a word instead (`LaunchReach`, by the
  rules' own missile): once locked, SHOOT where the target cannot outrun it, IN
  RANGE up to the most and TOO FAR past it. A phone has the word alone.
- `MissileWatch` has the picture follow the visitor's last missile (O, or "Watch"
  under the thumb while one flies), stay for a moment where it ends, and go back
  to the seat. The jet is flown on meanwhile, the head stays as it was, and what
  would kill the pilot is still written. `MissileCamera` knows only of something
  that flies, so replays can use it. A headset has `MissilePicture` instead.
- There are three battles, chosen on the menu (`fightSteps`) for ranked fights,
  invitations and training alike. A dogfight begins within sight, in an arena of
  12 km, with fire held until the jets have passed each other. BVR, beyond visual
  range, begins 80 km apart in one of 60 km, with radar and long range missiles,
  and anybody may fire from the start. Who joins by a code gets the host's
  battle, and the playground is a dogfight. The arena's size comes with `matched`.
- Guns only is the third: a dogfight that begins 6 km apart, in clean jets, whatever was
  hung on in the hangar. The visor and the thumbs then have nothing of missiles, locks,
  flares or chaff (`Combat.isGunsOnly`).
- The jet answers at once. `OwnJet` flies it by the server's own rules, compiled
  from `crates/page`, and each view from the server puts it right: what was held
  since is flown again from there. The two agree to the last bit, so a slow line
  shows nothing of it on one's own jet.
- The other jet and the missiles are shown where they will be when the server
  takes in what is held now (`Follower`), so whoever aims at what they see hits.
- Whatever is put right drifts there in a tenth of a second (`Correction`).
- A room (`board/pages/rooms.ts`) has up to eight jets, each for itself or in two teams,
  with bots in the empty seats. A public one is on everybody's list and starts by itself, a
  private one is entered by its code and started by its host. `crates/README.md`, "Rooms",
  has the rules.
- Among many each other jet has a seat for the whole fight (`combat/seats.ts`): `foe` is
  the first of the others, and not the one that the pilot goes for. That one is
  `combat.foe`. What is drawn or heard of a jet is asked for by its seat.
- Only the nearest of the others is drawn in full, by the one `OutsideJet` that a duel has
  (`Theatre`'s `nearest`). The rest are `FarJets`: a simpler model, simpler still past 1,500 m,
  with a point of light for the reheat and a few sparks for flares. A jet has to be clearly
  nearer to take over, or two would take turns.
- Friends have a blue ring with their callsign and no other mark (`paintFriends`), and are
  blue on the tactical page. No key ever goes for one.
- A room's fight that is on can be watched by who flies none of its jets: a public one from the
  list, a private one by its code, and one's own again after giving up. The server sends
  `matched` with `watching`, and from then on views of all jets.
- Whoever is lost sees their own wreck for four seconds and then follows the others
  (`Spectator`): the jet that is watched is put into the own seat, round which all is drawn.
  For one who came to watch another jet has that seat, so the two change places. `WatchBar`
  goes on to the next jet, or the next camera (`SpectatorCamera`, with those of the replay),
  and so do the missile key and the key that looks at the foe. Nobody sits in it, so there is no cockpit and no
  sound of one. In a headset it is seen on a screen (`Cinema`).
- A fight among many is not shown again at its end by itself: the debrief and the list of
  flights have it whole.
- A jet seen from outside is the same model as the pilot's own, as fine as the
  device takes, with its gear hidden. What it has under its wings and whether its
  bay stands open come with each view: the bay is opened by the model's own clip,
  and `OtherStores` draws the stores and the racks, with what is left on them.
- `LandingGear` is a model of its own under a jet with its gear out, by the clip that the
  hangar folds it with: a jet with its gear in costs nothing more. It is eased, as others tell of
  it now and then. Its legs give way and its wheels turn as the ground has them.
- What the rules say is broken shows there: a burst tyre is a bare rim, and a leg that broke off tumbles over the runway behind
  its jet (`LostLeg`). `GroundSparks` is what skin and rims throw up.
- `Landing` looks at how the visitor's jet comes down. Each blow of a wheel or of the skin is told to the seat, which it
  jolts, to the sounds and to the phone's motor, and the display says how it went for ten seconds:
  `TOUCHDOWN 300 FT/MIN  GOOD`, and how often it bounced.
- `dogfight/airfields` draws the runways that the rules tell of. One shader paints all of them, on two
  triangles each, and a single draw has all lamps of one. A strip is drawn a hair nearer than it is, for the coarse land of
  afar not to stick out of it. `Approach` knows the way to the nearest one, for the display
  (`paintApproach`), the voices and the warnings. What is round a runway comes from `places.json`, which
  `tools/ground` writes: `createPavement` lays the grass, the taxiways and their paint on each other in one
  draw, and `Fixtures` puts up the airliners, towers, masts and signs in another. Nothing of it can be hit.
- A jet that stands has a speed of nothing, whatever the wind is, and its display points where its nose
  does: `hud/groundRoll.ts` goes over from the ground to the air as it rolls faster.
- `TyreSmoke` is aeronautic's `Tires`: smoke as they touch down, and spray in a storm. It goes with the
  frame rate, as the other extras do.
- What hangs from a jet and the missiles in the air (`MissileBodies`) are the models of the
  hangar, from `stores.glb`. `storeShapes.ts` joins each into one draw, with its colours in
  its points and without the grain of its paint, so that one shader is enough for all.
- Sounds outside come from their side of the pilot's head (`bearingOf`).
- The plane and the instructor speak (`CockpitVoices`). Each line is a recording,
  `public/voices/<voice>/<line>.webm`, numbered as in `tools/voices/lines.json`, which holds
  their words. `Clips` fetches those that the flight may need as it begins, and a line
  that is not there is left out. All that is said is on the display too.
  - `PlaneCalls` finds what the plane has to say in the fight: a danger is said at once and
    again while it lasts, a light of the caution panel once. Such a call is dropped when it
    has waited for three seconds.
  - `Lecture` (`school`) finds the instructor's words in how a lesson goes. Each move of a
    lesson carries the number of its `line`. New words need a
    new line there and in the list, and a recording in each voice: a test looks for them.
  - A `Speaker` says one line after the other, and breaks off for something newer. The
    instructor is quieter while the plane speaks, and begins nothing new until it is done.
    The sounds of the seat are quieter under both.
  - Whose voices they are is chosen under Setup, and kept with the account (`useAids`).
- The land is all of Corsica, and jets meet over the Gulf of Porto. Its heights come inside `rules.wasm`,
  so that what is drawn is what one flies into: `Rules.readGround` for all of it,
  and `Rules.groundHeight` for a place. `tools/ground` makes them and the tiles,
  and says what licence they are under: the notice on the menu's map credits, under Setup, has
  to stay.
- `Ground` has it drawn by [earthkit](https://github.com/romainlg29/earthkit), from
  3D Tiles in `public/tiles/ground`, which are made ahead from the same heights
  and kept here: nobody's tile server is asked. Finer ones are fetched where the
  eye is near, as fine as `amounts.ts` says, and the coarser stay until those are
  there. `FlightReady` waits for the first. Only earthkit's classes are used, not
  its components.
- `Buildings` stands Corsica's houses on it, a file and a draw for each 3.2 km of land, within `buildingMeters`
  (`amounts.ts`) of the camera. One house (`buildingShape.ts`) is drawn as often as a file says, and the vertices give it
  its place, its size, its roof and its light, so a pixel only costs the air before it. Far off they sink into the
  ground, for none to pop up. They are only seen: nothing flies into them. Without a file the land is as it was. A house without a
  size is in the scene from the start, for `FlightReady` to make their shader.
- The sea's waves and its water's colour are [earthkit's](https://github.com/romainlg29/earthkit)
  `WaveSurface`, under this page's own sky (`Sea`). `SeaFrame` stands in for the
  globe that it is laid on. They are simulated on the GPU with WebGPU, and on the
  main thread with WebGL.
- The clouds are earthkit's `Clouds` plugin. It expects a globe, so `CloudSky`
  gives it the little of one that it asks for, a camera that stands on the globe
  where the page's stands in the arena, and `cloudAir.ts` for an atmosphere.
  `CloudView` takes the drawing of the frame: all that is solid first, then the
  clouds over it, then what is seen through, so that flames and smoke are not
  lost in a cloud behind them. The cockpit has no cloud over it, and what is near
  it only some.
- Only the picture of what is solid has its edges smoothed, and the renderer's own
  has not (`createDogfightRenderer`): smoothing takes four times a picture's memory,
  and smoke has no edges. What is seen through and has some fades them by itself
  (`PathRibbons`). An effect of aeronautic is always given `solidScene` or
  `backdropForEyes()`: without it a copy of the depth is made, as large as the picture's.
- A headset draws two pictures at once, and has no time for the clouds twice.
  `WornClouds` has the same ones drawn once, from between the eyes, and each eye
  looks them up by the way it looks. They are far enough for both to see the same.
  earthkit also tells how far off each cloud is, so a nearer mountain hides it. The clouds' picture and the helmet's
  display take turns (`turns.ts`): one is drawn in one frame, and the other in the next. Both hang in the world, so no head
  that turns sees it.
- `Savings` has a headset draw less, one thing after the other, and only once its
  frames come late: coarser edges of the picture, a coarser picture of the clouds, no buildings, a coarser land,
  and only then simple smoke (`wornDetail`). After a smooth minute the last of them is tried without, and each time
  after twice as long. In VR aeronautic draws only the trails of the wingtips, and there is nothing on the glass, which reads how far
  off the picture is, which a headset does not tell. If all of that is no help, the frames are late for something else, and all of it
  is given back. How far it came is counted with the frames (`saved`).
- Where a device is too slow for clouds with a volume, earthkit gives that up and
  draws a flat layer. `CloudSky` then asks for fewer and thinner ones, which would
  otherwise be a white sheet over the land.
- The canopy's glass shows the sun's glare (`Glare`) and, in a cloud, drops that
  run aft and dry (`Drops`). Only the graphics card knows where the clouds are, so
  `CloudProbe` has it work out a picture of 32 pixels five times a second: whether
  the eye is in one, and whether one hides the sun.
- Every device can have the same effects. The tier only says what it begins with
  (`amounts.ts`), and its frames say what it has from then on. `Extras` counts how
  many of `EXTRAS` there is room for: spray over the sea, trails high up, the vapour
  of wings and what is seen on the glass. They come one by one once the frames have
  kept up, go one by one when they are late, or all at once when they are far too
  late, and each comes back once at most. `hasExtra` asks for one. Late is
  for the screen: one of 50 Hz has 20 ms a frame, and any quicker one is asked for 60
  frames a second. A screen is a quick one as soon as it showed short frames.
- earthkit puts a tileset on the globe, and `Ground` puts it back about the middle
  of the arena. All tiles share one shader (`GroundMaterial`), which reads the
  picture of the one being drawn. The light and the shadows are the page's own, and
  are worked out as it loads (`shade.ts`), by a worker: it takes half a second.
- Unpacked, a picture takes as much memory as it does on the graphics card. `letGo.ts`
  closes each once the card has it: with all that is sharpest, 580 MB of 720 MB. A
  texture cloned later, or one sent again, would find nothing: give it a picture first.
- Three spaces out each normal of the jets as it first sends them. `vite/libraryFixes.ts`
  has it do so without an array for each, which held a frame for a third of a second in
  Safari. A fix that no longer fits its library stops the build.
- `PictureScale` draws coarser while frames are late, down to 0.6 of the finest,
  and tries a finer picture later: also one finer than the first, so a quick phone's
  gets as sharp as a computer's. Where a coarser one makes nothing faster it stays
  sharp. `Upkeep` says which comes first: what a phone gained in sharpness goes, then the
  extras, and only then is the picture coarser than at first. The hangar has it too
  (`KeepsSharp`), and only judges frames that follow each other, as it draws none
  while nothing moves.
- On a low battery that nothing charges (`quality/battery.ts`), there are no extras,
  the picture is no finer than it need be, and a headset makes its first savings
  anyway. Only Chrome and its kin tell a page of the battery. An iPhone in Low Power
  Mode gives 30 frames a second, which are late, and so it draws little too.
- Who asks their system for more contrast, or for less transparency, has nothing on
  the canopy's glass (`isClearViewAsked`). The visor is a canvas of its own and is always sharp.
- The menu's Pilots page shows the ten best, from the combat server's
  `/v1/leaderboard`.
- `src/dogfight/stats` only listens to the fight, as `src/stats` does to the
  hangar.
- Flares (`Flares`), the vapour of hard turns (`WingVapour`) all flames
  (`Reheat`, `MissileMotors`) and the smoke of missiles (`MissileTrails`) are aeronautic's, by the numbers of how each jet
  flies (`airspeed.ts`). They keep clocks of their own, which `Theatre.pace` slows
  in a replay. The trails of the wingtips are aeronautic's too: on one's own jet, the nearest,
  and in a headset on both, where they are all of `WingVapour` there is (`TipTrails` round the
  seat). The wings have no other vapour of aeronautic's in a headset, and none over one's own
  from the seat, where it would fill the picture: particles do there. Particles also draw the
  trails where aeronautic's are not: far jets, a jet that lost a wing, and a device with no
  room for them. A particle is centred on where it is let go, so each piece of a trail is let
  go half its length behind the tip, and is as long as the way flown since the last one.
  So are the blasts (`Blasts`): that of a whole jet is as large as the jet, and its pieces come
  off the wings and the body.
- The gun is aeronautic's too (`JetGun`): the flash, the smoke that stays in the air, and every
  other round a tracer. A real one's light is lost by day, and here a pilot aims by them, so
  they are far brighter. Its rounds fly as the server's do, and are only to be seen: the server
  says what they hit. `Strikes` shows it, as sparks where it says a jet was struck, and asks
  `Rules.groundHeight` where a round goes in, for dust or a splash. The visitor's jet and the
  nearest have a gun each; those that are drawn simply have `Particles`.
- Aeronautic's hits begin at the last frame, and a jet goes 4 m in one: `Strikes` keeps them
  until the frame is drawn, and puts them back by that much.
- Flames and wing vapour are worked out along each look through them, and a replay is right
  behind a jet. Within 250 m `NearVolumes` draws those of both jets at half the picture's
  width and height, and lays them over it; farther off they are in the scene itself, as they
  are for a headset. `FlightReady` has the shaders for both places made first.
- A missile's smoke is laid along its way for as long as `isBurning` says, and as
  much of it as its motor burns just then (`motorBurn.ts`, the numbers of
  `crates/combat/src/missile.rs`). It stays in the air, so `MissileTrails` is what goes
  by the jet. In a headset the puffs have no depth of the picture to read
  (`fitHeadset`), and are hidden by the depth test itself (`testDepth`). One that is late with
  its frames has particles for smoke and blasts (`drawsSmoke`).
- Flares and their smoke fall in the wake of the jet that lets them go, more so in a hard turn:
  `Flares` tells aeronautic what the jet weighs and how wide it is. Every device
  has as many puffs behind each flare, or their smoke would be thin cords on a phone. A headset
  that has no time for the smoke has the flames alone.
- What a damaged jet gives off is in `outlets.ts`: dark smoke only from a fire, a faint haze
  from an engine that is failing, pale vapour from a leaking tank, and nothing from holes.
  Fire and smoke are aeronautic's (`JetDamage`) for the visitor's jet and the nearest: they
  begin where the jet was hit, if that is over what burns, and run along its skin to where the
  air leaves it. The leaks, the jets that are drawn simply and a headset that is late with its
  frames have `Particles`. `layTrailCards` has its smoke look right to who flies in it, behind a
  jet that burns.
- What struck a jet stays on its skin. `Scars` keeps a `ScarMap` for each, made with the first hit:
  the jet from above in 512 by 512 texels, how deep a hole is and how sooty the skin. `JetMaterial`
  reads it by where a point is in the jet's own frame, so all levels, the seat and the pieces that
  fall show the same, for one texture more in the one shader. A jet that comes into sight hurt, or a
  replay that begins there, has holes made up by what its parts have left. A repair wipes all.
- A wing comes apart bit by bit. `breakWings` cuts it at load, and as long as it is whole it is drawn as
  one. `pieces.ts` has when each piece goes, `partTags.ts` what is drawn without it, and `Wreckage`
  has it fall. `Shards` are the small bits of skin that a hit throws off.
- How that skin runs is in `public/models/jet.shape`, which aeronautic's `shape-capture` measures
  from the model. Make it again whenever the shape of the model changes, in a copy of aeronautic
  and on a graphics card (Mesa's `lavapipe` does too):

  ```sh
  cargo run --release --bin shape-capture -- <this folder>/public/models/jet-0.glb \
    --play ANIM_Gear_Retract=1 --without 'PYLON_*' --without 'CKPT_*' \
    --output <this folder>/public/models/jet.shape
  ```

- A jet that is faster than sound is heard after it went by. `BoomEar` finds when its shock wave
  is at the camera, by aeronautic's `engine-sound`, in still air and at the height's own speed of
  sound. Who flies along with the jet hears none. `SonicBooms` jolts the camera, but not a head
  that is worn nor for who asked for less motion, and `Theatre` tells of it: the cockpit has two
  claps from that side, and so does a clip. A replay in the page has no sound at all, so there it
  is only the jolt.
- The rules move the jet in gusts and near its stall (`crates/README.md`, "Wind and rough air").
  What the page adds goes by them: `Theatre` asks for the air about each jet that is shown
  (`Rules.feelAir`), the seat rattles (`Gusts`) and is thrown by sudden load (`PilotCamera`), and
  the air rumbles (`rumbleOf`). The arrow beside the compass says where the wind goes, in knots.
- `Tears` tells of each piece that the visitor's own jet loses, and of its side. The head is thrown
  that way (`Jolt`), metal tears on that side of the cockpit, and a phone or the controllers of a
  headset shake. Nothing says so on a display.
- A jet that is lost does not vanish: `Wreckage` breaks it into its body, its nose and
  both wings, and each is a `Falling`, which the air slows by its shape. The body burns all
  the way down (`WreckFire`), goes off once more on land and burns on there; the sea
  closes over it. `Theatre` has it happen alike in the fight, for targets, and in every
  replay, whose camera stays with the body. `LooseParts` draws the pieces: copies of the
  jet seen from outside, whose hull `breakHull` tears in two as it is loaded. From the
  visitor's own seat there is only the blast, as no piece may fly through the camera.
- The cockpit's switches work in the air as they do on the ground, and stay where they are
  put. Their stores are the one truth of where they stand: `switchesThrown` makes a number of
  them for the rules, which say what comes of it (`crates/README.md`, "The switches in the
  cockpit"). Their answer, `systems`, drives the engines' dials and sound, the power, the
  screens and the cautions (`flyEngines`, `flyPower`, `switchCautions`). Every fight begins
  with all of them where they belong.
- The systems page lists each system as on, off or out (`systemStates.ts`): out is switched on
  and does not work, as a generator whose engine stands still. What should work and does not is
  lit, and an engine that is off is dashed in the picture of the jet. A part of a split screen
  has room for only what is lit, after the cautions.
- What the rules need not know stays in the page: the autopilot (`Autopilot`), which holds the
  height and the course until the stick is moved, the trim, the lamps, the mist on the canopy
  (`mistOn`) and the volumes. Only the external power and the canopy's handle are refused in
  the air, and say why (`flyingSwitches.ts`).
- Nothing says what was hit, on either jet. The pilot has how the jet flies, a jolt
  (`Jolt`), the buffet of what is torn (`buffet.ts`), a rough engine, and the cockpit's
  own cautions (`cautions.ts`, with the tones of `Annunciator`).
- What is wrong is drawn as well: `conditionOf` makes of the server's word how each part
  of the jet is, and `jetPlan.ts` has the jet from above for both that show it, the systems
  page and the helmet (`paintCondition`, only once something is broken). Weak is filled,
  lost is a dashed red edge, and red is on fire.
- A burning engine is put out by hand, and is gone with its fire: a key (`putOutFire`), a
  touch key that is only there meanwhile, the tile on the systems page, or the engine's own
  switch. The tab of that page is red until then.
- A radar that lost some of its range draws a dashed line where it ends, and says `FAIL`
  once it is broken. Without avionics the jet's cameras are gone, and the helmet's
  see-through and thermal views with them (`setCameras`). Its night view is its own.
- The scene draws a `ShownFight`, and does not know whether it is on. `Theatre`
  gives it the fight, or once a jet was lost `Replay`: the last nine seconds as
  `Recording` kept them, with the same smoke and fire set off again, slower round
  the end. `ReplayCamera` is behind whoever shoots and then beside the other.
  Whoever asked for less motion stays in the seat. It is shown once, and can be
  skipped. Then the pilot is back in the seat, with the debrief on the screen.
- The debrief of a fight between two has what it came to (`Combat.tally`): hits, missiles,
  and the rating or the time flown. A small screen shows the first three, and a headset none. What went badly
  is titled in red (`BoardHero.isBad`).
- The menu is on the cockpit's wide screen and nowhere else. `readBoard` writes it
  as a `Board` (`deck/board.ts`): words, keys and the names of pictures, and nothing
  drawn. `boardLayout.ts` finds each its place, and `pages/pictures` draws the cards. On the dogfight's own page, in a pause and
  after a fight it is on the screen of the jet that flies, and the pilot looks at
  it (`HeadLook.reading`). In the hangar it is the FIGHT page: the frame posts its
  `Board`, and is told which key was pressed or what was typed. So a page of the
  menu is written once, in `board/pages`.
- A fight is chosen one question at a time (`deck/fightSteps.ts`): against whom, how,
  which battle and under what sky, each with two to four cards. The last answer starts
  it. For a ranked fight the sky is not asked, as the server draws it. The hangar
  asks the same questions before its frame is there. `useStep` keeps how far one is in
  each document, and `hearHello` hands it to a frame that opens, with a key that was
  pressed too early.
- Each key of it is a real button as well, out of sight (`BoardKeys`, and
  `ScreenKeys` in the hangar), for keyboards and screen readers. On a small screen
  the keys are in the middle of the screen, as large as a finger.
- A whole flight is shown again by `FlightReplay`, with the controls of `FilmPlayer`
  (`menu/film`). It follows any jet or any missile in the air (`airborne`), by one of eight cameras. Three are
  `ReplayCamera`'s own: behind it, on the line from it to the other (Duel), and by the
  visitor's hand (`Orbit`), which a drag, a wheel or a pinch goes on to from wherever the
  camera is (`CameraDrag`), also while the replay waits. The other five are each a `Rig` in
  `replay/cameras`: on the tail, on the nose, beside the way as the jet comes by, above all
  jets, and one that is flown by hand. A hand on those turns or zooms them in place.
- `Director` is the ninth choice, and how a flight opens. `directFlight` makes a list of
  cuts from the events before the flight begins: a missile that hits is filmed from its launch
  or its last seconds, a gun kill with both jets in the picture, and the quiet between them by
  angles in turn. So the same flight is always filmed the same way, also after a jump. A
  press on a jet or a camera takes over from it.
- `readMoments` has the events of a flight as the timeline shows them: a burst of rounds is
  one hit, a salvo of flares is one mark, and a loss tells whose doing it was. `FlightTracks`
  reads where all were five times a second, for the map, the paths in the air (`FlightPaths`)
  and the graph. That is done bit by bit once a flight is open, 2.5 milliseconds in each
  frame, for a long flight to open at once and a phone not to stutter.
- What moves with the flight is no React state: an `Overlay` is told of every frame once the
  camera stands (`FlightReplay.show`), and writes the names (`FilmLabels`), the numbers
  (`FilmNumbers`), the map (`FilmMap`) and the head of the timeline itself. The store of
  the replay has only what changes by a press, and the seconds eight times a second.
- Its controls are as few as an Apple player's. Over the picture are only the way out, the
  camera, "More", who is followed with speed and height, the bar and three keys. All else is
  on a sheet (`FilmFollowed`, `FilmCameras`, `FilmView`), and the map and the graph are there
  once they are switched on.
- A replay plays from a tenth to eight times as fast, steps by one recorded frame, and shows
  a marked part over and over. At its own speed it slows down round a loss (`slowMotion`,
  as a clip does), among many only round the one that the camera is on. What the visitor likes to see is kept in their browser (`useFilmOptions`).
  The sky and the picture can be others than they were: `shownViews` has the scene go
  by the replay's choice, and by the helmet only in a fight. The controls go after a few
  seconds without a hand on them, and are back once it waits or ends: a tap brings them on a
  touch screen. The `?` key shows all the keys (`FilmKeysSheet`).
- The Missile key goes from one missile to the next, and to the next launch when none is in
  the air. `TrackedMissile` stays for a moment where one ended, or on the jet that it hit,
  and then the jet from before is followed again.
- `RecordedFlight` reads the frames, and `Cast` says who it is about. Among many each jet
  has the seat that it would have in the fight, seen from the visitor's side. One that is
  lost is looked at for a moment, and then whoever shot it down is followed, or whoever is
  near. After a jump back it is again the one that the visitor chose. `Cinema` looks from
  who is followed to the nearest jet of another team. `FollowedFlight` puts both together
  for a camera: what is followed, and by whom and to whom something happens.
- A recording has fifteen frames a second. Between two of them `glide.ts` has the jets and
  the missiles go on at the speed, and the jets at the rate of turn, that each frame tells:
  on straight lines they jerked at every frame. The rules tell those of all jets with each
  frame (`recordedFrame`), which a view in a fight does not.
- A clip is a video of a replay (`ClipStudio`), made in the page and sent nowhere: a
  file still plays once the rules or the site have changed, which a link to a flight
  would not promise. It shows the part that was marked, or else `planClip` takes the kill
  near to where the replay is, or that moment itself. Among many a kill of the visitor's comes before those of others, and
  whoever made it is followed. A kill is seen from the missile that made it, or else as `Cinema` has
  it, slower round the end. A camera in `Orbit` is left as it was put. That is only what is
  offered at first: `menu/clip` has it be edited over the replay itself, which plays in the frame
  of the video (`film.frame`, which `ReplayCamera` takes for the whole window) again and again.
  A `ClipEdit` is a row of parts, as in any editor of videos: each is a piece of the flight with
  its own camera and speed, so the same second can be in two of them, and words that belong to a
  part and to a second of the flight in it (`clipTexts`). `clipEdit.ts` works out where in the clip
  each second is. The editor is laid out as Apple's Photos is: the picture on plain black, a bar of
  five modes (`ModeBar`), and over that a tray with the controls of only the one that is on
  (`useEditor`). `ClipPreview` plays the parts one after the other; `ClipCamera` takes the view of
  the one that is on, and a drag of the picture keeps its `Orbit` in it. The pictures on the
  timeline and of each camera are the replay itself, seen from there for one frame: meanwhile the
  last picture lies over it (`ClipPreview.scan`). `TimelineScroll` has the timeline scroll under a
  playhead that stays. Each change is kept for undo, a drag as one (`ClipStudio.change`). What the
  visitor likes, such as the shape and the style of words, stays in their browser
  (`useClipStyle`) for the next clip. `paintWords` writes on the preview and on the video alike,
  and a title is there from the first picture on, which stands for the video. While it films,
  the flight goes on by a thirtieth of a second for each frame drawn (`stepOf` in
  `World`), and waits while the encoder is busy: a slow device needs longer for it and
  makes the same clip. `ClipRecorder` takes the frame out of the picture, wide, tall or square, and
  is loaded with `mediabunny` only then. `ClipSound` notes what is to be
  heard, and `renderSound` makes it at once at the end. H.264 has AAC beside it or no
  sound: few players take another.
- The fight is asked for from the hangar: the "Dogfight" key at `/doors` (which
  the monitors' prompt finds as `dogfight`) sits the visitor down before the FIGHT
  page of the cockpit's wide screen. That has the frame load, out of sight, so that its
  picture is made by the time a fight is found. Then the
  hangar's lights go out (`hangarLight`), and the frame is shown over it once all is
  dark but the screens and there is a picture of the fight. On the way back the lights
  come on again. The two talk by `deck/protocol.ts` only. A picture out of sight draws nothing. Nor
  does one that is being made: `FlightReady` has no frame drawn (`beginDrawing`) until every
  shader and the first land are there. A frame that waits for a shader holds up the
  graphics card for the hangar too, and with it whoever has just pressed FIGHT. Who
  has run out of memory for both once (`memoryGuard`: the tab was closed without a goodbye)
  goes to the page itself for the rest of the visit. It carries what was
  asked for in the address (`?wish=`, with `bvr-` before it for BVR, and before that
  `night-`, `storm-` or `nightStorm-`), once its lights are out as well.
- A headset stays on between the two, as leaving a page would end VR. The hangar gives its
  running session to the frame once it is dark, and takes it back after the fight
  (`headset/handover.ts`, `WornSession.give`). Both pages are of one origin, so they call each other.
  While the hangar is worn the browser stops the frames of both windows, so the hangar's own
  frames drive what the fight has to get ready. If the fight's page asks for no picture within 5
  seconds, VR ends, the fight goes on flat, and the next one opens on its own page.
- Between hangar and fight the pilot puts the helmet on (`HelmetBoot`). Its visor is
  dark, and it tests itself for as long as the rules count down, when the jets
  hang still. The page says `ready` to the server once it is seen and its land
  is there, or after 8 seconds: what loads is in the dark. The sky comes as the jets fly, in 2.8
  seconds for BVR and in 0.9 for a dogfight, with a dazzle that who asked for less
  motion does not get. What else changes all there is to see, such as another fight
  or the way out, goes by `HelmetBoot.leave`.
- Dark is an exposure of nearly nothing (`leaveLight`). The materials of screens
  and of the visor are brighter by as much (`screenGlow`), so they alone are seen. A new
  material that shines by itself in the cockpit has to do the same.
- Training is a whole fight in the page (`TrainingLine`): no server is needed. The playground
  is flown the same way, with a target that never shoots, or none (`crates/README.md`).
- The school teaches by flights in the page. `deck/lessons.ts` has what the menu says of
  each lesson, and `school/lessons` what is said while it is flown: goals, each of a few
  moves. What a move asks, its time, its points and its stars are the rules'
  (`school` in `crates/combat`), which have the same goals and moves in the same order.
  `TrainingLine` hands on how it goes a few times a second, `LessonRun` follows that and
  `paintLesson` shows it on the helmet's display, so a lesson is the same on a desk, a
  phone and in a headset. Sentences name a control as `{pull}`, and `controlNames.ts`
  puts in what it is on. The best of each
  lesson is in `dogfight-school` (`deck/useRecords.ts`), and a passed checkride opens
  the next chapter. `test/flySchool.ts` flies lessons with the real rules: a new one
  needs an instructor in `school/instructor` that passes it. The same one flies it for a
  visitor who asks to be shown, as `PilotInput.copilot`, until they move the stick.
- How far a pilot got is the server's word. `Progress` sends it the recording of each lesson
  that was passed, and takes over what it answers. The page works by the same rules, so
  it shows the stars at once, and what the browser keeps is only a copy. While the server
  cannot be asked, the flight waits in `dogfight-school-unsent`. A site without a server goes
  by the browser alone.
- A lesson begins with an attempt of the server's (`school/useAttempt.ts`), whose seed it is flown
  with. `askWhenAble` waits a few seconds for one. Without it the lesson is flown all the same,
  and its stars do not count.
- The daily challenge is flown as a lesson is, by a `LessonRun` with a `day`. What it is comes
  from the rules (`daily.rs` in `crates/combat`), and `school/daily.ts` puts words to it: a
  leg of four rings each, which stay where they are, or a drone each. The best of the day and
  the streak are in `dogfight-daily` (`deck/useDaily.ts`), and the server times it anew.
- A rank dresses its pilot: `deck/useLook.ts` keeps the paint and the visor in
  `dogfight-look`, and `deck/lockerSteps.ts` are the pages of the locker. A look that is not
  earned is not worn. `jet/Coat.ts` paints a jet by multiples of its grey, so light and wear
  stay as they were. The page tells the server which paint is worn (`dress`), and that tells the
  opponent, with the rank that it has worked out itself. A flight keeps
  the `paints` of its jets by the number of their side, beside its recording and not in it,
  so a replay shows them as they were flown (`paintsOf` in `replay/roster.ts`).
- Flights are private. The server hands a recording only to who flew it, until one of them
  shares it (`gallery/useSharing.ts`), under Flights or after the fight. `board/pages/gallery.ts` lists
  what is shared, for anybody to watch.
- The instructor stays in the school. In any other fight nobody says what to do but the
  plane, with its warnings, and the daily challenge has its task on the display alone.
- A `Ghost` flies along in a lesson: the visitor's own best, kept in `dogfight-ghost-…`, or the
  instructor's, from `instructorTracks.json`. Each goal is a race from where it is
  begun, so a track is kept as seen from its start. After a change to a lesson or to how a
  jet flies, `pnpm ghosts` flies the instructor's anew.
- Who flies against the visitor in a lesson is a drill of the range
  (`crates/README.md`), and what the instructors fire there does no harm.
- `Notices` subscribes the browser, which keeps it, and tells the server at each
  visit. `public/dogfight-notices.js` is the worker that shows a notice. An
  iPhone allows them only from its Home Screen, hence `dogfight.webmanifest`.
- After a change to `crates/combat` or `crates/page`, `pnpm rules` compiles them
  again. It needs Rust. `rules.wasm` is committed, and a test tells when it is
  outdated.
- `VITE_COMBAT_SERVER` is the server's address as the site is built, such as
  `wss://…/v1/play`, a build argument of the Dockerfile. Without it there is only
  training.

- `input/bindings.ts` is the one table of what each command is on: keys by their
  place, the mouse's buttons and its wheel. The menu's Keys page changes it, and it is
  kept in `dogfight-controls` and read with care (`useControls`). A
  command can be on a combination, `Alt+KeyX`, and a press can be on several
  commands, which it then does all. Of what is bound to a key, the combination
  that asks for the most of what is held counts (`pressMade`), so Shift can work
  the throttle while the other keys fly. Escape always opens the menu. Once Ctrl
  or Alt is used, what is pressed with it is no shortcut, but for the few that a
  browser keeps: Ctrl and W asks before it closes the page. `PressReader` makes
  a press of the keys that go down while one is chosen.

At first it is as below. The mouse's buttons and its wheel are free.

| To                        | Keys, by their place on QWERTY | Controller             |
| ------------------------- | ------------------------------ | ---------------------- |
| Pitch and roll            | W S A D, or the arrows         | Left stick             |
| Rudder                    | Q E                            | Shoulders              |
| Throttle, brake when idle | Shift or R, F                  | Triggers               |
| Air brake                 | H, for as long as it is held   | Left stick pressed     |
| Gun                       | Space                          | A                      |
| Launch                    | Enter or C                     | B                      |
| Flares                    | X                              | X                      |
| Chaff, against radars     | G                              |                        |
| Radar on or silent        | T                              |                        |
| Other missile             | Z                              | Right stick pressed, ↑ |
| See through the jet       | U                              | ↑, held                |
| Next target               | , or the key beside 1          | ←                      |
| Nearest target            | The same, a long press         |                        |
| Next screen tab           | 7                              | Start, held            |
| Split the screen          | 9                              |                        |
| Next part of the screen   | 0                              |                        |
| Night view                | N                              | ←, held                |
| Thermal view              | Alt and N                      | ←, held once more      |
| Helmet marks              | I                              | →, held                |
| Lock, by the helmet       | P or the middle button         | Right stick, a tap     |
| Look at the other jet     | V                              | Y                      |
| Watch your missile        | O                              | Y, held                |
| Look ahead                | B, or a double click           |                        |
| Menu                      | Escape                         | Start                  |

A lock takes what a sensor has inside the circle on the visor, round where the
head is turned, and keeps it while the sensor does (`crates/README.md`). A missile
that goes by heat locks and fires all round the jet, by the DAS. While the other jet
is out of the picture, SHOOT or why not is said beside the line that points to it.

Among several jets the missiles go for one of them, the target. The helmet marks
it in full, and the others with a small dim box and how far they are
(`paintOthers`). There are three ways to another one:

- **Look at it and press the lock**, which also takes it.
- **Next target:** the jet nearest to where the head is turned, then farther out
  with each press, and round again. After 4 s without a press it starts anew
  (`TargetChoice`). It never stops at a missile or a friend.
- **Pick its track** on the radar's or the tactical page. Those then show the
  numbers of the target, whichever way it was chosen (`followTarget`).

`Combat.foe` is the target. `OtherJets` follows every jet that is seen, by its
number, so nothing glides from one to the other when the target changes.

On a screen that is touched there are a stick, a lever and keys for the gun,
missile, lock, chaff, flares and looking at the other jet, one to watch a missile
while one is in the air, and one for the next target where there are several. All else is behind the key with three dots: the helmet's
views, radar, the other missile, the air brake, the angle limiter, vibration, fullscreen and the
menu (`MoreDrawer`), each a round with its picture and its name under it, white while
it is on.

- The gun and the missile are the largest and lie where the right thumb rests. Over them
  one row of glass has what defends and aims (`.touch-row`): chaff, flares, the lock and
  looking at the other jet. What comes and goes is over the row. No key ever moves or is
  taken away under a thumb. A key has a picture and what is left (`TouchPicture`), its name
  is for readers. It is white when it is on or ready, fills up while a lock is won, and is
  dim when it can do nothing now (`readTouchKeys`).
- The throttle fills from below as the volume of a phone does, orange in reheat. It ends
  under the height, which is read at the middle of the screen.
- A key acts as the finger comes down, once. A finger that lands between two keys
  has the nearest (`nearestKey`), and not the picture behind. The thumb on the gun
  can slide to look round while it fires. A thumb that only rests on the stick is
  no tap on the cockpit (`meantTap`).
- iPhones make no click while the other thumb is down, so no key here may wait for
  one: `usePress` hears the finger itself. The menu and fullscreen act as it lifts.
- The throttle and the three dots keep off a bare edge, and the throttle lies over
  the plate that catches what lands between the keys. The stick, the throttle and
  the dots keep their touch from the browser's swipes (`keepTouch`).

A drag elsewhere pulls the picture along, up and down as
sideways, as in the hangar's cockpit. On a phone's screen the display writes less
(`Scope.isCompact`): speed, height, heading, clock, horizon, the chosen
missile, flares and chaff, the target and the warnings. No compass tape, pitch
ladder or launch scale.

Where a browser lets a page vibrate (Android's, mostly), the phone does at a key, the
gun, a launch, a missile coming, a hit, a hard turn or a stall, and a crash. `feels.ts`
has the patterns, weakest first: a stronger one takes the place of a weaker, never
the other way. `Vibrator` limits how often, and all of it stops with the picture
paused or hidden, in a replay and in the menu. "Vibration" in the drawer turns it off,
as it is at first for who asked for less motion.

An iPhone has no such thing for a page, only the tick of Safari's own switch as it
flips. The same patterns become runs of ticks there (`TickRun`), which wait for one of
two ways to make them:

- `holdTicks`: a thumb that moves. An unseen switch lies over the stick, the throttle
  and the gun, and jumps to the finger's other side for each tick, which Safari takes
  for a flip. The finger's events still go up to the control, which reads the same.
- `tapTicks`: a tap on anything, for most of a second after it. Safari only allows it
  for a short tap with no other finger down, so never while the other thumb steers.

A key pressed while steering is thus felt by the thumb that steers. Nothing can be
felt from a thumb that rests quite still, in the first 0.2 s of a touch, or with no
finger down. `/dogfight/?ticks` has each way to try by itself (`haptics/trials`),
downloaded only there: a simulator can't tell what is felt.

A mouse only looks round (`MouseLook`): a click in a fight gives it to the
picture (pointer lock), and it then turns the head as it moves, without a button
held. Escape frees it, and opens the menu. While the pilot looks at the other jet
it does nothing, as it never rests. Its speed and both ways can be changed.

A click presses what is in the middle of the picture (`SeatHand`), so the head goes
down far enough to look at every control: `seatReach.test.ts` does so, on the model.

### On a Meta Quest

In the headset's own browser (`isHeadset`) the menu has "Fly
in VR". No other browser fetches `VrFlight`, which is all of `src/dogfight/vr`.
At first the controllers do as below. "Change", among the controls, puts any of it on
another button, in the hangar too.

| To                              | Controllers                                             |
| ------------------------------- | ------------------------------------------------------- |
| Hold the stick, and fly by it   | Squeeze the right grip at it; lean the hand, or move it |
| Hold the throttle               | Squeeze the left grip at it, and push the hand          |
| Fly by thumb                    | Right stick; left stick for throttle, and rudder aside  |
| Pick a target on the screen     | Left grip and stick for the cursor; pressed, it picks   |
| Rudder, with the stick held     | Right stick aside                                       |
| Fire what is chosen             | Right grip and trigger                                  |
| Choose gun, radar or heat       | Right grip and A                                        |
| Watch your missile              | The same, held; touch its picture to put it away        |
| Lock what you look at, or drop  | Right grip and B                                        |
| Next target                     | The same, held                                          |
| Flares, and chaff               | Left grip and trigger; held, chaff too                  |
| Air brake, and angle limiter    | Left grip and X; held, the limiter                      |
| Radar, and see through the jet  | Left grip and Y; held, the view                         |
| Night view, then thermal        | Right stick pressed, held                               |
| Helmet marks                    | Left stick pressed, held                                |
| Sit straight before the display | Right stick pressed; the left one of a free hand too    |
| Menu                            | B or Y of a hand that grips nothing                     |
| The cockpit's buttons, screens  | Touch them with a finger, or point and pull the trigger |
| A switch, a guard, a lever      | Grip it, and move the hand; or point, and the trigger   |
| A knob, the handle of the seat  | Grip it, and turn the hand, or pull it up               |

- As on a real stick and throttle, what fights is only there for a hand that holds
  them. There is one trigger, so `PilotInput.trigger` says what it lets go, and the
  display marks it. Without a headset each has a key of its own, and it is null.
- `input/wornBindings.ts` is the one table of what each button does, tapped and held.
  `deck/wornKeys` is the page that changes it, and the cards over the hands, the menu
  and the lessons all read it. It is kept with the keys in `dogfight-controls`, but is
  reset by itself. One chooses an action there, and then presses or holds its button:
  `ButtonEar` has the buttons as long as the page asks, and they do nothing else. Only a
  trigger is chosen on the page, as it is what points at it. Where a button does something
  already, the page asks whether it is to do both (`share`), two being the most, or to
  change places (`swap`). Of the two, flares, chaff and the gun go at once, whatever the
  other waits for. The gun is always on one button, which nothing else can be put on
  by holding it, as it fires for as long as that is. A hand that grips nothing always
  has the menu on B and Y.
- The thumb of the hand on the throttle moves a cursor over the wide screen
  (`ScreenCursor`), as in a real jet, for both hands to stay on the levers. It hovers and
  presses as a pointer does, so all that answers to one answers to it: tracks on the
  radar and the tactical page, tabs, ranges. `SensorGlass` draws it, and no page is
  drawn anew for it. That thumb moves no lever then, and the pedals are the other
  thumb's while that hand has the stick. A hand out of the headset's sight keeps the
  throttle until it opens.
- A button that does a second thing when held does its first as it is let go of,
  but the gun, flares and chaff, which cannot wait. A button that was down before the grip was
  squeezed does nothing: a trigger that pressed a switch fires no shot.
- The wearer sees gloves (`Glove`, one draw each). Their shape is `hand.glb`, the
  WebXR input profiles' own hand (MIT, see `hand.LICENSE.txt`), of which the left one
  is the mirror image. `gloveModel` hangs its joints one on the other and adds the
  cloth and the cuff, `GloveMaterial` the leather inside, and `glovePoses` has how
  far each joint closes. One that points has its first finger out, and its end is
  what touches (`Fingertip`). One that grips sits on the lever itself, at the model's
  `VR_Grip_*` nodes, wherever the hand really is. While it is looked at, a card over
  it says what its buttons do (`fightHints`).
- A switch, a guard, a lever, a knob and the eject handle want to be gripped, and
  then moved (`ControlGrip`). The grip, the trigger or a bare hand's pinch takes one,
  and it goes with the hand about its own hinge (`heldControls`, which `useDrives`
  puts before what is set). Moved by two fifths of its way it is pressed as by a
  mouse, so what a control does is never told here, and one that is refused springs
  back. A finger alone only presses buttons and screens.
- What a hand takes as its grip closes is decided once (`ControlGrip.seek`): what is under
  its first finger, or else the nearest to that finger, up to 10 cm (`CockpitAim.nearestTo`).
  What the finger points at counts as nearer than what is aside of it, so the glove points
  until it closes, and then it goes to what it took. The stick or the throttle is taken
  by its own hand when that is on it, or by it with no switch much nearer, or within
  18 cm of it with no switch at all. From farther off a grip takes nothing. What it would
  take is lit and named before. What it closed on it keeps to until it opens, and a
  grip that slackens a little is still closed (`isSqueezed`).
- A button that a hand closes on is pressed, within 4 cm. The eject handle wants the hand
  within 3 cm, as nobody is to have it by mistake.
- An empty hand never fires. The stick, the throttle and the buttons on them are not
  for a finger or a ray (`isOnLever`), and by a lever that is not held the trigger does
  nothing. One that is pulled as the hand closes on the stick does not count either.
- The hands are the hangar's (`HandPair`, `CockpitHand`, `SeatGrips`), and press what
  a mouse presses (`cockpitInReach`). Only what a fight's buttons do is here
  (`VrHands`). What the grips read is turned into the seat first: centred anew, the
  wearer may face another way than their room does.
- Three are left out. The head looks round by itself, so there is no key to look
  aside or behind, and none to turn it to the other jet, which would make its
  wearer sick. Nor do the eyes zoom in.

- What the page shows from outside the jet, a headset shows on a large screen in the dark
  (`Cinema`): replays, past flights and fights that are only watched. A camera that flies
  about would make the wearer sick. `useVr` holds it, `World` films by its camera in place of
  the eyes', and `CinemaDesk` has the keys that the page has under its picture: the flight's knob is
  dragged on a `FilmBar`, and the camera and whom to follow are lists over it. The right
  thumb turns the camera, the left one goes on, back, nearer and farther; A or X waits, and B
  or Y shuts it. Clips are still cut and shared on the page alone.
- A headset draws by WebGL (`drawsByWebGL`) and in the low tier: its browser has
  had WebXR for WebGL for years, and for WebGPU only just.
- `WornSession` opens and ends the session. While it is on, the headset's own frames
  drive the scene, and React Three Fiber's loop stands still.
- The headset shows black until it is given a picture, so what takes long of the first
  one is made before (`WornPlace.rehearse`), while the page says "Getting VR ready…".
  Only the hands and the like are left for after the press (`prepare`), and whatever
  is not made after 5 seconds comes into the picture as it is. `hangar-vr` and
  `dogfight-vr` tell Rybbit how long it was dark, also when no picture came at all.
- The headset stops the window's own frames meanwhile, and may slow its timers to one a
  second. Three waits for its shaders by both, and the land for its tiles by frames, so
  `windowFrames` has them go on: by messages to itself until the headset draws, and
  then by its frames. Until then it gives no more than 72 a second, as the page draws by
  them too, and faster only what asks for no time at all, or once the page draws no more
  and only the headset's first picture is left to make. It also takes over who asked before. An emulator in a desktop
  browser stops and slows nothing, and does not show what waits for ever.
- `VrCockpit` puts the visitor's head where the pilot's is, whatever the height of
  their chair. The head is only ever moved by the visitor: no shaking, no sinking
  under load and no look at the other jet. In rough air only the
  jet itself moves, by 1 to 2 degrees a second in a storm. The sky takes 1.8 seconds
  or more to come through the visor, and never dazzles.
- The scene keeps its depth reversed, and a headset hands out projections that do
  not. `eyes.ts` turns them round, and `fitHeadset` asks for depth in 32 bit
  floats, where three takes 24 bit whole numbers. Without both the land flickers.
- `VrVisor` is the same head-up display (`HeadUpDisplay.wear`), hung 80 m ahead of
  the head, so that both eyes read it without looking near. `Blackout` darkens the
  rim under load. The pause menu sets the helmet's four views.
- `MissilePicture` shows the view from behind the visitor's missile on a small
  picture that hangs left of the nose, as a camera that flies about would make its
  wearer sick (`Combat.ridden` is null in a headset). It draws the world once
  more, without the seat, in every third frame and only while it is up; the land
  is then loaded for its camera too (`Ground.alsoShow`).
- The night view cannot be a term of the composite there, which a headset does
  not draw through. `NightSight` is a sphere round the head at the distance past
  which all is outside (`OWN_METERS`), drawn after the world, tested against its
  depth and multiplied over it: one draw, and no copy of the picture. It tints the
  world green, and brighter by night, and does not darken the sky as the page's
  does. For the thermal view what draws the world turns grey by itself (`asWorn`).
- The menu is on the wide screen in a headset too, written larger (`WORN_ROOM`), with
  the controllers' buttons in place of the keyboard's and without what needs the page.
  A hand presses its keys from any distance, and the visor is hidden meanwhile.
- Aeronautic draws its effects for both eyes, and has the depth itself hide them, only where
  it is given no picture of the depth. So the flares and the gun have none on a headset
  (`backdropForEyes`), and there the glare is by eye too.
- An effect of aeronautic that is hidden by a copy of the depth (`sceneDepth`), and
  not by the depth itself, finds that copy empty on a headset. `fitHeadset` fills it
  once with "as far as can be", anew when its size changes: what WebGL leaves in a
  new one can also read as "right before the eye", which hides the effect
  everywhere. Such an effect then draws over the cockpit, unless something else
  hides it. For flames `testDepth` turns the depth test on. On the headset's flat
  page, blasts and the smoke of missiles are given the depth that `CloudView` keeps (`solidScene`),
  and the glare is left out (`showGlare`). Aeronautic turns the test off right before it draws
  there, so `testDepth` turns it on after that. A new effect needs one of these.

## Accounts

`/account/` (`src/account`) is a page of its own: creating an account, signing in with a passkey,
passkeys, recovery codes, the username, a copy of all that is kept, and deleting it. The server's half
is in `crates/README.md`, "Accounts".

Setup and the account show a card for each thing (`settingCards.ts`): a picture, a name, and how it stands.
Setup has one kind at a time (`SetupPart`), and a new setting goes to the part it belongs to. The pictures
beside each other are drawn at one size, among the `SIGNS` of `paintPicture.ts`.

The same is on the cockpit's screen (`board/pages/account.ts`), under Account on the first page of the jet
and of the dogfight's menu. While a headset is worn the hangar has it itself (`deck/wornAccount.ts`). A device that is short of memory goes to the dogfight's page for it (`?open=account`). Both read `useAccount` and do the same `deeds`, so what is said and done is written once.
What is typed there is in `accountFields.ts`. Signing in or out opens the line to the server anew
(`meetAgain`), which then says who the pilot is.

- **The page is the fallback**: "Web page" leads to it, and only it removes a passkey, hands out the data
  and deletes the account. It also works where no jet can be drawn.
- **In a headset** there is only "Scan a QR code", "Show a code", or signing out, as a browser shows no passkey there.
- **Nothing else runs on the page.** `vite/policy.ts` writes a content security policy into the page, by which
  it loads the site's own files and asks the combat server, and nobody else. It has no analytics, and
  nginx lets no page show it in a frame.
- **What could take the account away** is asked for once more with a passkey (`surely` in `deeds.ts`),
  if the server says `unconfirmed`.
- **A headset** shows a code there, which its owner types on a phone or computer (`link.ts`).
- **Or it scans one** with its camera (`scan/`), so that nobody takes it off. The owner's page shows the QR code
  after a passkey (`offer.ts`), flat and white over the whole page (`qrSheet.ts`), as no camera would read it on the
  cockpit's screen. A Quest gives its cameras by `getUserMedia`, from the Quest 3 on and once "Headset cameras" is
  allowed. Before that it gives only the picture of the wearer's avatar, which `headsetCamera.ts` does not take. The
  question may end VR: the page then goes on scanning without it. Pictures are read in a worker, and none leaves
  the headset.
- **Who asks** (`net/caller.ts`) is the account, by a cookie that no script reads, or else the pilot of
  the browser, by its token. Never both.
- **Settings** (`SettingsSync`): a part that was changed in this browser since it last met the account
  goes there, and any other comes from it. Without that memory, as at the first visit, the account's count.
  Recordings and ghosts stay in the browser they were flown in.
- `/privacy/` says, in English and French, what is kept and for how long. **Change it with what is kept.**

## Statistics

`src/stats` tells Rybbit what is done in the hangar and how it runs. It is
fetched after the first picture and only listens to the stores, so nothing else
knows that it is there. A local copy sends nothing: `vite/analytics.ts` puts the
script into both pages, and it leaves itself out there. Page views and errors are Rybbit's own.

| Event                                                                           | Tells                                                                                                                        |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `view`, `hangar-failed`                                                         | Hangar or text, and why the hangar gave way                                                                                  |
| `hangar-ready`, `detailed-jet-ready`                                            | Seconds and megabytes to load, by quality, renderer and graphics family                                                      |
| `performance`                                                                   | By place: frames a second, the slowest hundredth, the worst frame. Only frames in a row count, as a still picture draws none |
| `web-vital`                                                                     | Google's five measures of the page and their rating, text version too. Rybbit has its own only in its cloud                  |
| `time-spent`, `visit-summary`                                                   | Seconds in each place, and the visit in one line                                                                             |
| `engine`, `automatic-procedure`, `afterburner`                                  | Starts and stops, by hand or not                                                                                             |
| `canopy`, `weapon-bay`, `jet-light`, `control-check`, `jet-side`, `bench-group` | What is tried of the jet                                                                                                     |
| `store`, `loadout`                                                              | What is hung on it                                                                                                           |
| `cockpit-page`, `cockpit-switch`, `radar-lock`, `keypad`, `ejected`             | What is tried in the seat                                                                                                    |
| `dogfight-ready`, `dogfight-wait`, `dogfight-left`                              | Seconds to load, how long one waited for somebody, and where one left the dogfight                                           |
| `dogfight-started`, `dogfight-ended`                                            | Against whom, how it ended and after how long, and what was launched and hit                                                 |
| `hangar-vr`, `dogfight-vr`                                                      | Seconds in the headset, and its frames a second                                                                              |
| `link`, `sound`, `red-button`                                                   | Links on the monitors, the sound, the desk's button                                                                          |

`radar-lock` waits for a flight: no radar locks on in the hangar. No event has
what a visitor types. Each kind is sent 40 times a visit at most.
