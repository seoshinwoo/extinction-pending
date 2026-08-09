"""Render every animation in a GLB as a small PNG frame sequence.

Run with Blender:
  blender --background --factory-startup --python scripts/render_glb_animation_previews.py -- \
    --input public/models/alien.glb --output artifacts/alien-animations
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def parse_arguments() -> argparse.Namespace:
    arguments = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--resolution", type=int, default=360)
    return parser.parse_args(arguments)


def point_camera(camera: bpy.types.Object, target: Vector) -> None:
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()


def animated_meshes(armature: bpy.types.Object) -> list[bpy.types.Object]:
    return [
        obj
        for obj in bpy.context.scene.objects
        if obj.type == "MESH"
        and (
            obj.parent == armature
            or any(
                modifier.type == "ARMATURE" and modifier.object == armature
                for modifier in obj.modifiers
            )
        )
    ]


def evaluated_bounds(meshes: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    dependency_graph = bpy.context.evaluated_depsgraph_get()
    minimum = Vector((math.inf, math.inf, math.inf))
    maximum = Vector((-math.inf, -math.inf, -math.inf))

    for source in meshes:
        evaluated = source.evaluated_get(dependency_graph)
        mesh = evaluated.to_mesh()
        try:
            for vertex in mesh.vertices:
                position = evaluated.matrix_world @ vertex.co
                for axis in range(3):
                    minimum[axis] = min(minimum[axis], position[axis])
                    maximum[axis] = max(maximum[axis], position[axis])
        finally:
            evaluated.to_mesh_clear()

    return minimum, maximum


def configure_preview_scene(
    armature: bpy.types.Object,
    meshes: list[bpy.types.Object],
    actions: list[bpy.types.Action],
    resolution: int,
) -> None:
    for obj in list(bpy.context.scene.objects):
        if obj.type in {"CAMERA", "LIGHT"} or (
            obj.type == "MESH" and obj not in meshes
        ):
            bpy.data.objects.remove(obj, do_unlink=True)

    overall_minimum = Vector((math.inf, math.inf, math.inf))
    overall_maximum = Vector((-math.inf, -math.inf, -math.inf))
    rest_ground_height = 0.0

    for action_index, action in enumerate(actions):
        armature.animation_data.action = action
        start = math.floor(action.frame_range[0])
        end = math.ceil(action.frame_range[1])
        sample_frames = set(range(start, end + 1, 4)) | {start, end}
        for frame in sorted(sample_frames):
            bpy.context.scene.frame_set(frame)
            minimum, maximum = evaluated_bounds(meshes)
            for axis in range(3):
                overall_minimum[axis] = min(overall_minimum[axis], minimum[axis])
                overall_maximum[axis] = max(overall_maximum[axis], maximum[axis])
            if action_index == 0 and frame == start:
                rest_ground_height = minimum.z

    center = (overall_minimum + overall_maximum) * 0.5
    size = overall_maximum - overall_minimum
    subject_span = max(size.x, size.y, size.z)

    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.name = "AnimationPreviewCamera"
    camera.data.lens = 58
    camera.data.sensor_width = 36
    direction = Vector((1.2, -2.2, 0.85)).normalized()
    camera.location = center + direction * subject_span * 2.45
    point_camera(camera, center + Vector((0, 0, size.z * 0.02)))

    scene = bpy.context.scene
    scene.camera = camera
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x = resolution
    scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    scene.render.fps = 24
    scene.render.film_transparent = False
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_shadows = True
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "BOTH"
    scene.display.shading.show_specular_highlight = True
    scene.display.shading.background_type = "WORLD"
    scene.world.color = (0.055, 0.07, 0.085)
    scene.view_settings.look = "AgX - Medium High Contrast"

    preview_colors = {
        "Main": (0.28, 0.68, 0.43, 1.0),
        "Stripe": (0.09, 0.29, 0.2, 1.0),
        "Eyes": (0.015, 0.02, 0.018, 1.0),
        "Nails": (0.72, 0.77, 0.68, 1.0),
        "White": (0.9, 0.93, 0.86, 1.0),
    }
    for material_name, color in preview_colors.items():
        material = bpy.data.materials.get(material_name)
        if material:
            material.diffuse_color = color

    ground_material = bpy.data.materials.new("PreviewGroundMaterial")
    ground_material.diffuse_color = (0.12, 0.15, 0.13, 1.0)
    bpy.ops.mesh.primitive_plane_add(
        size=subject_span * 8,
        location=(center.x, center.y, rest_ground_height - 0.012),
    )
    ground = bpy.context.object
    ground.name = "PreviewGround"
    ground.data.materials.append(ground_material)


def render_actions(
    armature: bpy.types.Object,
    actions: list[bpy.types.Action],
    output_directory: Path,
) -> None:
    output_directory.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.compression = 70
    scene.frame_step = 2

    for action in actions:
        armature.animation_data.action = action
        scene.frame_start = math.floor(action.frame_range[0])
        scene.frame_end = math.ceil(action.frame_range[1])
        scene.frame_set(scene.frame_start)
        frames_directory = output_directory / f"{action.name}-frames"
        frames_directory.mkdir(parents=True, exist_ok=True)
        scene.render.filepath = str(frames_directory / "frame-")
        bpy.ops.render.render(animation=True)
        print(
            f"PREVIEW_FRAMES={action.name}|{scene.frame_start}|{scene.frame_end}|{frames_directory}"
        )


def main() -> None:
    arguments = parse_arguments()
    input_path = Path(arguments.input).expanduser().resolve()
    output_directory = Path(arguments.output).expanduser().resolve()

    bpy.ops.import_scene.gltf(filepath=str(input_path))
    armatures = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
    if not armatures:
        raise RuntimeError("The GLB does not contain an armature.")

    armature = armatures[0]
    if armature.animation_data is None:
        armature.animation_data_create()
    actions = sorted(bpy.data.actions, key=lambda action: action.name)
    if not actions:
        raise RuntimeError("The GLB does not contain animations.")

    meshes = animated_meshes(armature)
    configure_preview_scene(armature, meshes, actions, arguments.resolution)
    render_actions(armature, actions, output_directory)


if __name__ == "__main__":
    main()
