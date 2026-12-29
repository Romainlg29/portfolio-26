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
    baked, cables, clutter, desk, environment, export, layout, legends, lightmap, materials,
    occlusion, rig, services, shell, states, stations, stills, tunnel, tunnel_art, worklights,
)

TOOLS = Path(__file__).resolve().parent.parent
PUBLIC = TOOLS.parent.parent / "apps/portfolio/public"
STAGES = ("model", "export", "bake", "environment", "stills")
THREADS = 2
QUALITY = {"draft": 0.4, "final": 1.0}
WEBP_QUALITY = 90
MAP_NAMES = (*(each.name for each in lightmap.MAPS), occlusion.NAME)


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
    services.build(still, shell.truss_places())
    worklights.build(hangar_root, still, made["Hangar"])
    still.node("HANGAR_Static", made["Hangar"], hangar_root)
    clutter.build(hangar_root, made["Hangar"])
    tunnel.build(hangar_root, made["Hangar"])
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


def _without_floor_waves():
    """The page makes the floor's waves itself: its normal map would be bytes for nothing."""
    normal = materials.shader_of(bpy.data.materials["Floor"]).inputs["Normal"]
    for link in list(normal.links):
        bpy.data.materials["Floor"].node_tree.links.remove(link)


def export_models(workspace, public):
    raw = workspace / "raw"
    raw.mkdir(exist_ok=True)
    _without_floor_waves()
    states.show("lit")
    for name in ("hangar", "desk", "cables"):
        export.write(bpy.data.objects[f"ROOT_{name.capitalize()}"], raw / f"{name}.glb")
    textures = public / "textures/hangar"
    for directory in (textures, public / "models"):
        directory.mkdir(parents=True, exist_ok=True)
    stations.write(public / "models/stations.json")
    for name in legends.LAYOUTS:
        _save_webp(workspace / f"textures/legends_{name}.png", textures / f"legends_{name}.webp", 84)
    tunnel_art.paint(textures / f"{tunnel_art.NAME}.webp")
    subprocess.run(
        ["node", "pipeline/optimize.js", "--in", raw, "--out", public / "models"], cwd=TOOLS, check=True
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


def _manifest(path, is_whole):
    """What the page reads. Baking a few maps keeps what it says of the others."""
    about = {
        "encoding": "8 bit sRGB WebP; light = srgbToLinear(texel) * scale, the radiance of a white surface",
        "three": "lightMap: SRGBColorSpace, flipY false, channel 1; lightMapIntensity: scale * PI",
        "materials": baked.BAKED,
        "environment_intensity": baked.ENVIRONMENT_INTENSITY,
        "states": {
            state: {
                "doors_travel": 1.0 if state == "daylight" else 0.0,
                "environment": f"{state}_environment.exr",
                "maps": {},
            }
            for state in states.STATES
        },
        "floor_occlusion": occlusion.manifest(),
    }
    if not is_whole:
        before = json.loads(path.read_text())
        for state, each in about["states"].items():
            each["maps"] = before["states"][state]["maps"]
    return about


def bake(public, share, names):
    """Maps in both states, and the floor's occlusion: all of them, or those named."""
    from PIL import Image

    textures = public / "textures/hangar"
    groups = _bake_groups()
    states.prepare_glowing_meshes()
    _glow_for_bake(True)
    manifest = _manifest(textures / "lighting.json", is_whole=not names)
    names = names or MAP_NAMES
    for state in states.STATES:
        states.show(state)
        states.set_visible("HAZE_", False)
        for each in lightmap.MAPS:
            if each.name not in names:
                continue
            start = time.time()
            texels, scale = lightmap.encoded(lightmap.bake(groups[each.name], each, share))
            _save_webp(Image.fromarray(texels), textures / f"{state}_{each.name}.webp")
            manifest["states"][state]["maps"][each.name] = {"file": f"{state}_{each.name}.webp", "scale": scale}
            print(f"baked {state} {each.name} in {time.time() - start:.0f} s, scale {scale}", flush=True)
    if occlusion.NAME in names:
        states.show("lit")
        states.set_visible("HAZE_", False)
        texels = occlusion.bake(groups["floor"], share)
        _save_webp(Image.fromarray(texels), textures / f"{occlusion.NAME}.webp", 86)
    _glow_for_bake(False)
    (textures / "lighting.json").write_text(json.dumps(manifest, indent=2) + "\n")


def _wear(state, public):
    textures = public / "textures/hangar"
    manifest = json.loads((textures / "lighting.json").read_text())
    scales = {
        name: {key: value["scale"] for key, value in each["maps"].items()}
        for name, each in manifest["states"].items()
    }
    states.prepare_glowing_meshes()
    states.show(state)
    baked.wear(state, textures, scales)


def capture_environments(public, share):
    for state in states.STATES:
        _wear(state, public)
        states.set_visible("HAZE_", False)
        states.hide_jet(True)
        environment.capture(public / f"textures/hangar/{state}_environment.exr", share)
    states.hide_jet(False)


def shoot(workspace, public, out, names, share):
    out.mkdir(parents=True, exist_ok=True)
    stills.light_screens(workspace / "textures")
    stills.print_legends()
    for label, station, framing, size in stills.wanted(names):
        _wear(station.state, public)
        start = time.time()
        stills.shoot(framing, out / f"{label}.jpg", size, share)
        print(f"shot {label} in {time.time() - start:.0f} s", flush=True)


def main():
    parser = argparse.ArgumentParser(prog="python -m hangar.build")
    parser.add_argument("--jet", type=Path, default=Path("/tmp/jet/raw/jet-2.glb"))
    parser.add_argument("--quality", choices=QUALITY, default="final")
    parser.add_argument("--only", choices=STAGES, action="append")
    parser.add_argument("--map", choices=MAP_NAMES, action="append", help="bake these alone")
    parser.add_argument("--public", type=Path, default=PUBLIC, help="where the page's files go; elsewhere for a draft")
    parser.add_argument("--view", action="append", help="a station, or station-wide, station-portrait")
    parser.add_argument("--workspace", type=Path, default=Path("/tmp/hangar/build"))
    parser.add_argument("--stills", type=Path, default=Path("/tmp/hangar"))
    parser.add_argument("--threads", type=int, default=THREADS)
    arguments = parser.parse_args()
    stages = arguments.only or STAGES
    share, public = QUALITY[arguments.quality], arguments.public.resolve()
    arguments.workspace.mkdir(parents=True, exist_ok=True)

    if "model" in stages:
        model(arguments.jet.resolve(), arguments.workspace)
    run = {
        "export": lambda: export_models(arguments.workspace, public),
        "bake": lambda: bake(public, share, arguments.map),
        "environment": lambda: capture_environments(public, share),
        "stills": lambda: shoot(arguments.workspace, public, arguments.stills, arguments.view, share),
    }
    for stage in STAGES[1:]:
        if stage not in stages:
            continue
        # Each stage dresses the scene for itself: start from the clean one
        bpy.ops.wm.open_mainfile(filepath=str(arguments.workspace / "hangar.blend"))
        bpy.context.scene.render.threads = arguments.threads
        start = time.time()
        run[stage]()
        print(f"{stage} took {time.time() - start:.0f} s", flush=True)


if __name__ == "__main__":
    main()
