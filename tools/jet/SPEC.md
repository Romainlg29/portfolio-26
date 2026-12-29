# The jet

One original sixth-generation European stealth fighter, tailless, built by Blender scripts and exported to glTF in several
levels of detail. It must look real a metre away, and every moving part must work with
[aeronautic](https://github.com/Romainlg29/aeronautic)'s `<Airframe>` without configuration.

## The contract

- aeronautic's own `apps/docs/public/fighter.glb` is the reference rig. Same node names, extras, groups, units, `positive`
  senses, clip names and material names wherever this jet has the part. Its tree is what to compare against. Its geometry
  is only a guide to where things sit: model new, more detailed parts, never copy its meshes.
- What differs: a new outer shape (`jet/shape.py`), and **no fins or rudders**. Yaw is the split drag rudders and the
  nozzles' yaw. Petals and door edges are saw-toothed.
- Frame, in Blender: +Y forward, +Z up, +X the right wing, metres, origin at the centre of gravity. glTF gets −Z forward,
  +Y up. In the reference dump, glTF `[x, y, z]` is Blender `(x, −z, y)`.
- The skeleton is the reference's: pilot's eye (0, 3.74, 1.00); canopy hinge (0, 2.75, 0.82), opening 45° aft-hinged; nose
  gear pivot (0, 6.35, −0.50); main gear pivots (±1.44, −2.55, −0.05); weapon bay x ±0.44, y 3.54 to −2.60, roof z −0.13,
  its doors hinged along x ±0.44; engine axes x ±0.75, z 0.05, nozzle gimbal at y −6.18; engine faces y −1.74; ground
  2.426 below the origin. Where the new skin's height differs, the part follows the skin.
- A part on the skin takes its height from `shape.upper_z`, `lower_z` or `canopy_z`, never a number.
- `rig.control(...)` makes each `HINGE_`/`CTRL_` pair. The moving part is modelled at zero; `rest` is where it is posed.
  Positive about the node's local X must do what `positive` says: check it in a still, both sides.
- Root node: `ROOT_Jet`, extras as `ROOT_Fighter`'s with this jet's numbers.

## Modules

Each has `build(root, detail)` in `jet/<module>.py` (split into files of their own under `jet/<module>/` when long), makes
its parts under `root`, and can be run alone through `python -m jet.<module>` to write its previews to `/tmp/jet/<module>/`.
`detail` is `0` for the hero down to `2`: segment counts and small parts depend on it. `LODs` 3 and 4 are made from 2.

| module | owns |
| --- | --- |
| `airframe` | `shape.py` and the folded tail deck in `tail.py`; skins, chine, intake cowls and lips, wings, elevons, leading-edge flaps, drag rudders, airbrakes, radome, canopy frame and glass (`CTRL_Canopy_C`), every door's skin and hinge (gear, bay, gun, ladder), panel lines, airframe UVs and textures, lights, sensors, the wings' `HP_Wing_*` and the plates over them, the belly's pylon, `FX_Wingtip_*` |
| `cockpit` | everything inside the canopy: tub, seat, consoles, controls, `CKPT_Screen_Main_C`, `CKPT_Screen_Standby_C`, hit meshes, VR anchors |
| `gear` | landing gear, the chocks at its wheels (`GEAR_Chocks_C`, marked `on_ground`: hide it when the jet flies), wheel wells, weapon bay interior, gun, stores (`stores/`, a separate file: see below), the insides of doors, `ANIM_Gear_Retract`, `ANIM_Bay_Open`, `ANIM_Gun_Deploy` |
| `engines` | intake ducts from the cowl aft, engine faces, nozzles, petals, gimbals, flame holders, `FX_Exhaust_*`, `ANIM_Nozzle_*_Open` where used, the tail deck's heat-stained trough |
| `export` | assembling, detail levels, glTF export and compression, checks against aeronautic |

Openings are the airframe's. What fills one meets it at the numbers in `jet/openings.py`, which the airframe module owns and
writes first; until it is there, read the reference tree's numbers.

## The cockpit's switches

Everything on a panel moves by itself, to level 1: `cockpit/panels.py` lists it, and `Item.rest` is how it stands on a cold
jet fed through its cables. A toggle is `CTRL_Toggle_<Name>_<side>`, ±25°, away from the pilot (−25) for on; a knob
`CTRL_Knob_<Name>_<side>`; a key of the keypad `CTRL_Btn_Keypad_L_<key>`. `CTRL_Handle_Eject_C` slides 60 mm up. Paint the
legends again after a change to a panel: `python -m jet.cockpit.textures`. It stops if a legend is cut or lies on another.
`JET_FONT` names the font's file.

A headset draws level 1, whose textures are a quarter as wide as they are painted, with the eyes as near as level 0 has
them. It has the legends apart, `textures/jet/legends_*.avif`: whole, in bold, brighter, and each panel written as much
larger as leaves its words room, up to 16%. After any change to a panel: `python -m jet.cockpit.textures --worn`, which the
whole painting does too, then `node pipeline/legends.js`. The places are the same, so that no model is built again.

A guard is a red cover (`Guard_Red`), one clean satin red, inside a yellow and black frame on its panel. MASTER ARM is
written on its cover, the other guards' names on the panel, on the pilot's side. The jet is a prototype: none of its
panels or switches is worn, guards included. Amber means caution: `ARM`, a lamp that warns, the lit end of a guarded
lever. No amber line goes round a switch. Every other legend is white. What belongs together shares a panel, with a
title: weapons, defence and sensors ahead of the stick; power and engines, then the engines' start, beside the throttle;
emergency apart, under guards. A blank plate keeps the place of a control that does nothing yet: the AOA limiter's
beside the flight controls and the countermeasures' counts beside the sensors. Never put a dead control there.

`CTRL_Compass_C` is the card of the compass on the dash. It turns by the heading itself, 0 to 360, clockwise from above.

## Seams

Seams are drawn in the skin's textures, and the mesh has edges along them close up, or they would waver. The longest, those
of `Joint.is_cut` in `airframe/panels.py`, are real gaps through level 0's skin, 5 mm wide with broken edges, and only a
faint line in the textures, for the levels that have no gap.

Between them run finer joints, `panels.fine`, that are only drawn.

## Sensors

`airframe/fittings.py` places them, and nothing of them stands in the air but the vanes and two faceted windows: `SNS_IRST_C`
ahead of the windscreen and `SNS_EOTS_C`, the one that looks ahead and down, under the nose. The six infrared windows that
see all around (`SNS_DAS_*`), the warners (`SNS_MAWS_*`), the antennas of GPS, satellite and IFF lie flush with the skin.
`markings.aerials` are antennas under the skin itself: only a shade and a joint in the textures. `python -m jet.airframe`
says if one of them lies across a gap.

## Hardpoints and stores

A hardpoint is an empty with the jet's own axes. Whatever hangs there is modelled at the origin with its lugs' tops there,
along −Z and pointing along +Y, so an app gives it the hardpoint's matrix and nothing else. Every hardpoint has `hp_id`,
`hp_kind` and `store_kinds`, the kinds it takes.

| node | where |
| --- | --- |
| `HP_Bay_C_01`…`06` | under the weapon bay's launchers: small stores straight on them |
| `HP_Wing_L_01`, `HP_Wing_R_01` | on the wing's lower skin, inboard, x ±2.60, y −1.20 |
| `HP_Wing_L_02`, `HP_Wing_R_02` | the same, outboard, x ±4.10, y −2.70 |
| `HP_Pylon_C` | in `stores.glb`, 0.30 m under the pylon's origin: where the pylon's store hangs |

A wing's hardpoint takes a `pylon` first, and the store goes on the pylon: `HP_Wing × HP_Pylon`. The pylon's root runs on
45 mm into the wing, as its skin is not level. With none hung, a plate in the skin's textures (`markings.hardpoint_plates`)
shows where it goes. The places are `layout.WING_HARDPOINTS`; the seams and the plates follow them.

`stores.glb` holds one node a kind, by its extra `store_kind`, with `mass_kg`, `length_m` and most often `diameter_m`:

| `store_kind` | node | mass | where |
| --- | --- | --- | --- |
| `aam_long_range` | `STORE_Missile_LongRange` | 160 kg | bay, wing |
| `aam_short_range` | `STORE_Missile_ShortRange` | 90 kg | bay, wing |
| `gbu_small` | `STORE_Bomb_Small` | 130 kg | bay, wing |
| `fuel_tank` | `STORE_Fuel_Tank` | 1,100 kg, full | wing |
| `cruise_missile` | `STORE_Cruise_Missile` | 1,000 kg | wing |
| `pylon` | `STORE_Pylon` | 110 kg | `HP_Wing_*` |
| `trolley` | `STORE_Trolley` | 95 kg | the ground |

The file is at most a 0.3 MB download. The tank, the cruise missile and the pylon have at most 5,000 triangles and 4 materials each,
all of them the small stores' own, so that they need no new pipeline. `stores/surface.py` lays seams, panels and stencils
on them.

## Budgets

| level | triangles | download | where |
| --- | --- | --- | --- |
| 0 | up to 400,000 | 4 MB | the hangar on a desktop, the cockpit |
| 1 | 120,000 | 1.4 MB | the hangar on a phone, a close chase |
| 2 | 34,000 | 260 kB | the opponent, a few lengths away |
| 3 | 6,000 | 110 kB | past 500 m |
| 4 | 600 | 15 kB | a speck, shadows |

Levels 1 and 2 take their skin from what Blender wrote of level 0 (`pipeline/skin.js`), so `jet-0.glb` must be in the raw
folder when they are built.

The download is the file through brotli, as nginx sends it; the file itself is about three times that.

Levels 0 to 2 keep every `CTRL_`, `FX_`, `LIGHT_` and `HP_` node the flight drives, by the same names. 3 keeps the control
surfaces and `FX_`. 4 is one mesh. Fewer draw calls matter more than fewer triangles: join what never moves apart and
shares a material.

## Quality

- Bevelled edges that catch light, real thicknesses, fasteners, seams, hoses that go somewhere. Nothing floats, nothing pokes
  through a skin, no gaps, no z-fighting, normals out, smooth shading without artefacts.
- Finish: matte dark grey absorbent coating, almost black in the hangar. White gear and primer bays.
- No national markings, no real maker's names or logos.
- Python here follows the repository's rules: full names, SI units spelled out, small functions, comments only for why.
