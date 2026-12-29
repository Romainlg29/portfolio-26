# The hangar

The dark hangar, the operator's desk and the cables to the jet, built by Blender scripts, with all light baked.

```sh
bun install
/opt/bl/bin/python -m hangar.build --jet /tmp/jet/raw/jet-2.glb
node pipeline/check.js
```

`hangar.build` writes to the page what Blender gives, whose pictures the page no longer reads. So write a draft, then
publish it:

```sh
cp -r <the last draft>/. /tmp/hangar/draft      # if only some of it is made anew
/opt/bl/bin/python -m hangar.build --jet /tmp/jet/raw/jet-2.glb --public /tmp/hangar/draft
node pipeline/optimize.js --in /tmp/hangar/draft/models --out ../../apps/portfolio/public/models [--only hangar]
node pipeline/textures.js --in /tmp/hangar/draft/textures/hangar --out ../../apps/portfolio/public/textures/hangar
node pipeline/check.js
```

Both take Blender's own files (GLB, WebP, EXR), or ones that they made. What is AVIF already is left as it is, so a file
can be published again; in `textures.js` a folder may hold some of the maps, with its whole `lighting.json`. Blender's own
pictures of what is published now are in git, at f726715.

Run it again when the jet's shape changes: the jet is read for its shadow, its bounce, and the height of its belly over
the service panel. `--quality draft` takes a quarter of the samples. `--only model|export|bake|environment|stills` runs a
stage from what `model` saved in `--workspace` (`/tmp/hangar/build`); a change to a part needs `model` again, and what
follows it. `--view desk-portrait` picks stills, written to `--stills` (`/tmp/hangar`). `--map cables` bakes that map
alone, in both states, and may be repeated: `floor`, `hangar`, `desk`, `cables`, `floor_ao`. `--public /tmp/hangar/draft`
writes elsewhere than to the page; copy the page's `textures/hangar` there first if you bake or shoot only some of it.
`--threads` is two unless you say more.

## What it writes, in `apps/portfolio/public`

| file | what |
| --- | --- |
| `models/hangar.glb`, `desk.glb`, `cables.glb` | the geometry, packed by `pipeline/pack`, textures in AVIF |
| `models/stations.json` | the camera of each view, for a wide and a tall screen |
| `textures/hangar/{lit,daylight}_{floor,hangar,desk,cables}.avif` | lightmaps, on the second UVs |
| `textures/hangar/{lit,daylight}_environment.avif` | what the jet reflects: 1024 × 512, the logarithm of its light in 8 bits |
| `textures/hangar/floor_ao.avif` | how open the floor is: to all within 1.5 m, and to the jet over it; on its lightmap UVs |
| `textures/hangar/tunnel_plate.avif` | seams, rivets, stencils and stains of the tunnel's front, painted by `tunnel_art` |
| `textures/hangar/legends_azerty.avif` | the keys' legends, cell for cell; the QWERTY ones are in `desk.glb` |
| `textures/hangar/lighting.json` | each map's file and scale, which material reads it, how much environment it takes |

## Reading them in three.js

- **Lightmaps** are 8 bit sRGB. A texel holds the radiance a white surface would send back, over the map's `scale`:
  `lightMap.colorSpace = SRGBColorSpace`, `flipY = false`, `channel = 1`, `lightMapIntensity = scale * Math.PI`. The π is
  three's: it reads a lightmap as irradiance.
- **Environment**: light = ((1 + gain × max) ^ (texel / 255) - 1) / gain, with `environment_gain` and the state's
  `environment_max` of `lighting.json`; `EquirectangularReflectionMapping`, scale 1. It is captured over the jet's back with the
  jet away. Give each material `environment_intensity` from `lighting.json`, as less of the strips is in sight elsewhere.
- **The floor** wants a real reflection (a planar one at half size, of the strips, the jet and the doors); the environment
  is wrong there, so its intensity is 0. `floor_ao.avif` also darkens that reflection: to nothing where things touch, to
  less than half under the belly.
- **States**: a node with a `states` extra is shown in those states alone. In `daylight` each `DOOR_Hangar_*` moves by its
  `travel_m` along x. The lightmaps hold for these two places of the doors.
- **The exhaust tunnel**: its outside is `HANGAR_Tunnel`, of `Tunnel_Frame`, on the hangar's lightmap. Its first
  UVs are one place in the finish's square for each part, and the page wears it by where it is. `tunnel_plate.avif` lies
  over what faces the jet, 5.8 × 5.44 m from (2.9, 2.97): red is shade (0.5 the paint's own, more a stencil), green relief,
  blue yellow paint. `TUNNEL_Liner`, its lip and its inside, has no texture
  coordinates and no light baked: the page works them out from where a point is (`TunnelMaterial`), by the numbers that
  `layout.py` (`TUNNEL_*`) and the page's `tunnelFire.ts` both hold. Its frame's front stands at z = 12.2.
- **Small parts on a face** (`Place.face`) are one lightmap chart, without the faces that look into what carries them. Words
  are flat meshes, 1.5 mm off their plate: they cost no texture, and are read from a hand away in a headset.
- **What stands about** is in two nodes, `HANGAR_Stores_West` and `HANGAR_Stores_East`, and what is fixed to the building in
  `HANGAR_Static`: each keeps under 65,536 points, so its indices are 16 bits, and one side is often out of sight.
- **Haze** nodes have `blending: "additive"`; do not let them write depth.
- **Keys** share a geometry for each size: draw them as instances with one material, `emissiveMap` a legends atlas, moved
  for each instance by `legend_uv_offset` (glTF's v, downwards). The GLB itself shows blank keys.
- `KEY_*` go down their parent's y by `travel_m`; `BUTTON_Jet` too; `BUTTON_Jet_Guard` turns about x by `open_deg`;
  `MOUSE_Button_*` about x by `press_deg`; `MOUSE_Wheel` about x.

## The scripts

`layout.py` holds every place and size. `solid.py` makes shapes, `rig.py` joins them into nodes with their finish from
`palette.py` and their lightmap charts. `shell`, `services`, `clutter`, `tunnel`, `desk`, `monitors`, `keyboard`, `cables` and `panel` are the
parts; `clutter` says where the things of `equipment` and `stores` stand, `place.py` puts them there, and `fittings.py` has
the plates, latches, vents, gauges and letters they are dressed with; `deskware` is what lies on the desk, `worklights` the small lamps; `tunnel_frame` and `tunnel_rig` are the tunnel's front and what stands round it. `rope.py` lets the cables come to
rest on the floor, `hoses.py` hangs them from the belly. `states.py` has the lamps, `lightmap.py` lays out and bakes, `occlusion.py` makes `floor_ao.webp`, `baked.py` dresses the scene in
its own bake for `environment.py` and `stills.py`.
