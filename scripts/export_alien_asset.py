"""Export the colored, animated alien from its legacy Blender source.

Run with Blender after opening the source .blend:
  blender --background /path/to/Alien.blend \
    --python scripts/export_alien_asset.py -- \
    --output public/models/alien.glb --scale 20
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import bpy


def parse_arguments() -> argparse.Namespace:
    arguments = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True)
    parser.add_argument("--scale", type=float, default=20.0)
    return parser.parse_args(arguments)


def normalize_materials() -> None:
    """Convert legacy duplicate shader graphs to a glTF-friendly PBR graph."""
    for material in bpy.data.materials:
        source_color = tuple(material.diffuse_color)
        material.use_nodes = True
        nodes = material.node_tree.nodes
        nodes.clear()

        shader = nodes.new("ShaderNodeBsdfPrincipled")
        shader.name = "Principled BSDF"
        shader.inputs["Base Color"].default_value = source_color
        shader.inputs["Metallic"].default_value = 0.0
        shader.inputs["Roughness"].default_value = 0.82

        output = nodes.new("ShaderNodeOutputMaterial")
        output.name = "Material Output"
        material.node_tree.links.new(shader.outputs["BSDF"], output.inputs["Surface"])


def main() -> None:
    arguments = parse_arguments()
    output_path = Path(arguments.output).expanduser().resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    armature = bpy.data.objects.get("AlienArmature")
    if not armature:
        raise RuntimeError("AlienArmature was not found in the open Blender file.")

    normalize_materials()
    armature.scale = (arguments.scale,) * 3

    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    for child in armature.children_recursive:
        child.select_set(True)
    bpy.context.view_layer.objects.active = armature

    bpy.ops.export_scene.gltf(
        filepath=str(output_path),
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_merge_animation="ACTION",
        export_skins=True,
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_apply=False,
        export_materials="EXPORT",
    )
    print(f"ALIEN_GLB={output_path}")


if __name__ == "__main__":
    main()
