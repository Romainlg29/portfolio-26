# The hangar

The dark hangar, the operator's desk and the cables to the jet, built by Blender scripts, with all light baked.

```sh
bun install
/opt/bl/bin/python -m hangar.build --jet /tmp/jet/raw/jet-2.glb
node pipeline/check.js
```

Run it again when the jet's shape changes: the jet is read for its shadow, its bounce, and the height of its belly over
the service panel. `--quality draft` takes a quarter of the samples. `--only model|export|bake|environment|stills` runs a
stage from what `model` saved in `--workspace` (`/tmp/hangar/build`); a change to a part needs `model` again, and what
follows it. `--view desk-portrait` picks stills, written to `--stills` (`/tmp/hangar`). `--map cables` bakes that map
alone, in both states, and may be repeated: `floor`, `hangar`, `desk`, `cables`, `floor_ao`. `--public /tmp/hangar/draft`
writes elsewhere than to the page; copy the page's `textures/hangar` there first if you bake or shoot only some of it.

## What it writes, in `apps/portfolio/public`

| file | what |
| --- | --- |
| `models/hangar.glb`, `desk.glb`, `cables.glb` | the geometry, compressed with meshopt, textures in WebP |
| `models/stations.json` | the camera of each view, for a wide and a tall screen |
| `textures/hangar/{lit,daylight}_{floor,hangar,desk,cables}.webp` | lightmaps, on the second UVs |
| `textures/hangar/{lit,daylight}_environment.exr` | what the jet reflects: 1024 × 512, half float, DWAA |
| `textures/hangar/floor_ao.webp` | how open the floor is: to all within 1.5 m, and to the jet over it; on its lightmap UVs |
| `textures/hangar/legends_{qwerty,azerty}.webp` | the keys' legends, cell for cell |
| `textures/hangar/lighting.json` | each map's file and scale, which material reads it, how much environment it takes |

## Reading them in three.js

- **Lightmaps** are 8 bit sRGB. A texel holds the radiance a white surface would send back, over the map's `scale`:
  `lightMap.colorSpace = SRGBColorSpace`, `flipY = false`, `channel = 1`, `lightMapIntensity = scale * Math.PI`. The π is
  three's: it reads a lightmap as irradiance.
- **Environment**: `EXRLoader`, `EquirectangularReflectionMapping`, scale 1. It is captured over the jet's back with the
  jet away. Give each material `environment_intensity` from `lighting.json`, as less of the strips is in sight elsewhere.
- **The floor** wants a real reflection (a planar one at half size, of the strips, the jet and the doors); the environment
  is wrong there, so its intensity is 0. `floor_ao.webp` also darkens that reflection: to nothing where things touch, to
  less than half under the belly.
- **States**: a node with a `states` extra is shown in those states alone. In `daylight` each `DOOR_Hangar_*` moves by its
  `travel_m` along x. The lightmaps hold for these two places of the doors.
- **Haze** nodes have `blending: "additive"`; do not let them write depth.
- **Keys** share a geometry for each size: draw them as instances with one material, `emissiveMap` a legends atlas, moved
  for each instance by `legend_uv_offset` (glTF's v, downwards). The GLB itself shows blank keys.
- `KEY_*` go down their parent's y by `travel_m`; `BUTTON_Jet` too; `BUTTON_Jet_Guard` turns about x by `open_deg`;
  `MOUSE_Button_*` about x by `press_deg`; `MOUSE_Wheel` about x.

## The scripts

`layout.py` holds every place and size. `solid.py` makes shapes, `rig.py` joins them into nodes with their finish from
`palette.py` and their lightmap charts. `shell`, `clutter`, `desk`, `monitors`, `keyboard`, `cables` and `panel` are the
parts; `rope.py` lets the cables come to rest on the floor, `hoses.py` hangs them from the belly. `states.py` has the
lamps, `lightmap.py` lays out and bakes, `occlusion.py` makes `floor_ao.webp`, `baked.py` dresses the scene in
its own bake for `environment.py` and `stills.py`.
