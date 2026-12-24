"""`python -m hangar.build --jet <jet.glb>`: models, bakes, captures, stills.

The stages can be run alone with `--only`, each from what the last one saved.
"""

import argparse
import json
import subprocess
import time
from pathlib import Path

import bpy

from . import (
    baked, cables, clutter, desk, environment, export, layout, legends, lightmap, materials, rig,
    shell, states, stations, stills,
)

TOOLS = Path(__file__).resolve().parent.parent
PUBLIC = TOOLS.parent.parent / "apps/portfolio/public"
STAGES = ("model", "export", "bake", "environment", "stills")
THREADS = 2
QUALITY = {"draft": 0.4, "final": 1.0}
WEBP_QUALITY = 90


def _set_up_cycles():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.render.threads_mode, scene.render.threads = "FIXED", THREADS
    scene.cycles.device = "CPU"
    # In a room this dark a third bounce adds nothing
    scene.cycles.max_bounces, scene.cycles.diffuse_bounces = 4, 2
    scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False
    scene.cycles.sample_clamp_indirect = 4
    scene.render.use_persistent_data = True
    world = bpy.data.worlds.new("Dark")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)
    world.light_settings.distance = 1.5
    scene.world = world


def _bake_groups():
    """The nodes each map lights."""
    def lit(root):
        return [n for n in bpy.data.objects[root].children_recursive if n.type == "MESH" and any(
            slot.material.name in baked.BAKED for slot in n.material_slots
        )]
    hangar = lit("ROOT_Hangar")
    return {
        "floor": [n for n in hangar if n.name == "FLOOR_Hangar"],
        "hangar": [n for n in hangar if n.name != "FLOOR_Hangar"],
        "desk": lit("ROOT_Desk"),
        "cables": lit("ROOT_Cables"),
    }


def model(jet, workspace):
    """Everything standing where it belongs, its lightmap laid out, saved."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _set_up_cycles()
    textures = workspace / "textures"
    materials.paint_textures(textures)
    legends.paint(textures)
    shell.paint_haze(textures)
    states.import_jet(jet)
    belly_z = states.belly_height()
    print(f"belly over the panel at {belly_z:.4f} m")
    made = materials.make(textures)

    hangar_root = rig.empty("ROOT_Hangar", floor_y=layout.FLOOR_Z)
    still = rig.Builder()
    shell.build(hangar_root, still, made["Hangar"])
    clutter.build(hangar_root, still, made["Hangar"])
    still.node("HANGAR_Static", made["Hangar"], hangar_root)
    desk.build(rig.empty("ROOT_Desk", matrix=layout.DESK), made["Desk"])
    cables.build(rig.empty("ROOT_Cables"), made["Cable"], belly_z)

    for layout_ in lightmap.MAPS:
        nodes = _bake_groups()[layout_.name]
        if layout_.is_laid_by_hand:
            lightmap.lay_by_hand(nodes)
        else:
            density = lightmap.lay_out(nodes, layout_.width, layout_.height)
            print(f"{layout_.name}: {1000 / density:.1f} mm a texel at density 1")
    lightmap.drop_charts([n for n in bpy.data.objects if n.type == "MESH"])
    states.add_lamps(belly_z)
    bpy.ops.wm.save_as_mainfile(filepath=str(workspace / "hangar.blend"))


def export_models(workspace):
    raw = workspace / "raw"
    raw.mkdir(exist_ok=True)
    states.show("lit")
    for name in ("hangar", "desk", "cables"):
        export.write(bpy.data.objects[f"ROOT_{name.capitalize()}"], raw / f"{name}.glb")
    textures = PUBLIC / "textures/hangar"
    textures.mkdir(parents=True, exist_ok=True)
    stations.write(PUBLIC / "models/stations.json")
    for name in legends.LAYOUTS:
        _save_webp(workspace / f"textures/legends_{name}.png", textures / f"legends_{name}.webp", 84)
    subprocess.run(
        ["node", "pipeline/optimize.js", "--in", raw, "--out", PUBLIC / "models"], cwd=TOOLS, check=True
    )


def _save_webp(source, path, quality=WEBP_QUALITY):
    from PIL import Image

    image = source if isinstance(source, Image.Image) else Image.open(source)
    image.save(path, quality=quality, method=6)


def _glow_for_bake(is_on):
    """The screens and the space under the keys shed a little light of their own."""
    shader = materials.shader_of(bpy.data.materials["Screen"])
    shader.inputs["Emission Color"].default_value = (0.75, 0.88, 1.0, 1)
    shader.inputs["Emission Strength"].default_value = materials.SCREEN_RADIANCE if is_on else 0


def bake(workspace, share):
    """Every map of both states, and the floor's occlusion."""
    from PIL import Image

    textures = PUBLIC / "textures/hangar"
    groups = _bake_groups()
    states.prepare_glowing_meshes()
    states.set_visible("HAZE_", False)
    _glow_for_bake(True)
    manifest = {
        "encoding": "8 bit sRGB WebP; light = srgbToLinear(texel) * scale, the radiance of a white surface",
        "three": "lightMap: SRGBColorSpace, flipY false, channel 1; lightMapIntensity: scale * PI",
        "materials": baked.BAKED,
        "environment_intensity": baked.ENVIRONMENT_INTENSITY,
        "states": {},
    }
    for state in states.STATES:
        states.show(state)
        states.set_visible("HAZE_", False)
        manifest["states"][state] = {
            "doors_travel": 1.0 if state == "daylight" else 0.0,
            "environment": f"{state}_environment.exr",
            "maps": {},
        }
        for each in lightmap.MAPS:
            start = time.time()
            texels, scale = lightmap.encoded(lightmap.bake(groups[each.name], each, share))
            _save_webp(Image.fromarray(texels), textures / f"{state}_{each.name}.webp")
            manifest["states"][state]["maps"][each.name] = {"file": f"{state}_{each.name}.webp", "scale": scale}
            print(f"baked {state} {each.name} in {time.time() - start:.0f} s, scale {scale}", flush=True)
    states.show("lit")
    states.set_visible("HAZE_", False)
    _bake_occlusion(groups["floor"], textures, share)
    manifest["floor_occlusion"] = {
        "file": "floor_ao.webp", "encoding": "8 bit linear, 1 is open; same UVs as the floor's lightmap",
        "reach_m": bpy.context.scene.world.light_settings.distance,
    }
    _glow_for_bake(False)
    (textures / "lighting.json").write_text(json.dumps(manifest, indent=2) + "\n")


def _bake_occlusion(nodes, textures, share):
    from PIL import Image

    layout_ = lightmap.Map("floor_ao", 1024, 2048, 10, True)
    values = lightmap.bake(nodes, layout_, share, kind="AO")[..., 0]
    texels = (values.clip(0, 1) * 255 + 0.5).astype("uint8")[::-1]
    _save_webp(Image.fromarray(texels), textures / "floor_ao.webp", 86)


def _wear(state):
    textures = PUBLIC / "textures/hangar"
    manifest = json.loads((textures / "lighting.json").read_text())
    scales = {
        name: {key: value["scale"] for key, value in each["maps"].items()}
        for name, each in manifest["states"].items()
    }
    states.prepare_glowing_meshes()
    states.show(state)
    baked.wear(state, textures, scales)


def capture_environments(share):
    for state in states.STATES:
        _wear(state)
        states.set_visible("HAZE_", False)
        states.hide_jet(True)
        environment.capture(PUBLIC / f"textures/hangar/{state}_environment.exr", share)
    states.hide_jet(False)


def shoot(workspace, out, names, share):
    out.mkdir(parents=True, exist_ok=True)
    stills.light_screens(workspace / "textures")
    stills.print_legends()
    for label, station, framing, size in stills.wanted(names):
        _wear(station.state)
        start = time.time()
        stills.shoot(framing, out / f"{label}.jpg", size, share)
        print(f"shot {label} in {time.time() - start:.0f} s", flush=True)


def main():
    parser = argparse.ArgumentParser(prog="python -m hangar.build")
    parser.add_argument("--jet", type=Path, default=Path("/tmp/jet/raw/jet-2.glb"))
    parser.add_argument("--quality", choices=QUALITY, default="final")
    parser.add_argument("--only", choices=STAGES, action="append")
    parser.add_argument("--view", action="append", help="a station, or station-wide, station-portrait")
    parser.add_argument("--workspace", type=Path, default=Path("/tmp/hangar/build"))
    parser.add_argument("--stills", type=Path, default=Path("/tmp/hangar"))
    arguments = parser.parse_args()
    stages = arguments.only or STAGES
    share = QUALITY[arguments.quality]
    arguments.workspace.mkdir(parents=True, exist_ok=True)

    if "model" in stages:
        model(arguments.jet.resolve(), arguments.workspace)
    run = {
        "export": lambda: export_models(arguments.workspace),
        "bake": lambda: bake(arguments.workspace, share),
        "environment": lambda: capture_environments(share),
        "stills": lambda: shoot(arguments.workspace, arguments.stills, arguments.view, share),
    }
    for stage in STAGES[1:]:
        if stage not in stages:
            continue
        # Each stage dresses the scene for itself: start from the clean one
        bpy.ops.wm.open_mainfile(filepath=str(arguments.workspace / "hangar.blend"))
        start = time.time()
        run[stage]()
        print(f"{stage} took {time.time() - start:.0f} s", flush=True)


if __name__ == "__main__":
    main()
