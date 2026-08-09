"""Create the original low-poly mammoth model used by Extinction Pending.

Run with Blender, not the system Python:
  blender --background --factory-startup --python scripts/create_mammoth_asset.py -- \
    --output public/models/mammoth.glb --preview /tmp/mammoth-preview.png
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


MODEL_SCALE = 12.0
TAU = math.pi * 2.0


def scaled(values: tuple[float, float, float]) -> tuple[float, float, float]:
    return tuple(value * MODEL_SCALE for value in values)


def reset_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for collection in (
        bpy.data.meshes,
        bpy.data.curves,
        bpy.data.armatures,
        bpy.data.materials,
        bpy.data.cameras,
        bpy.data.lights,
    ):
        for block in list(collection):
            collection.remove(block)


def create_material(
    name: str,
    color: tuple[float, float, float, float],
    roughness: float = 0.88,
) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.diffuse_color = color
    material.use_nodes = True
    principled = material.node_tree.nodes.get("Principled BSDF")
    principled.inputs["Base Color"].default_value = color
    principled.inputs["Metallic"].default_value = 0.0
    principled.inputs["Roughness"].default_value = roughness
    return material


def activate(obj: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def bake_transform(obj: bpy.types.Object) -> None:
    activate(obj)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def finish_mesh(
    obj: bpy.types.Object,
    material: bpy.types.Material,
) -> bpy.types.Object:
    if not obj.data.materials:
        obj.data.materials.append(material)
    for polygon in obj.data.polygons:
        polygon.use_smooth = False
    bake_transform(obj)
    obj["low_poly"] = True
    return obj


def make_ico(
    name: str,
    location: tuple[float, float, float],
    scale_xyz: tuple[float, float, float],
    material: bpy.types.Material,
    bone: str,
    subdivisions: int = 2,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> tuple[bpy.types.Object, str]:
    bpy.ops.mesh.primitive_ico_sphere_add(
        subdivisions=subdivisions,
        radius=1.0,
        location=scaled(location),
        rotation=rotation,
    )
    obj = bpy.context.object
    obj.name = name
    obj.scale = scaled(scale_xyz)
    return finish_mesh(obj, material), bone


def make_cone_between(
    name: str,
    start: tuple[float, float, float],
    end: tuple[float, float, float],
    start_radius: float,
    end_radius: float,
    material: bpy.types.Material,
    bone: str,
    vertices: int = 7,
) -> tuple[bpy.types.Object, str]:
    start_vector = Vector(scaled(start))
    end_vector = Vector(scaled(end))
    direction = end_vector - start_vector
    midpoint = (start_vector + end_vector) * 0.5
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices,
        radius1=start_radius * MODEL_SCALE,
        radius2=end_radius * MODEL_SCALE,
        depth=direction.length,
        location=midpoint,
    )
    obj = bpy.context.object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("Z", "Y")
    return finish_mesh(obj, material), bone


def make_tube(
    name: str,
    points: list[tuple[float, float, float]],
    radii: list[float],
    material: bpy.types.Material,
    bone: str,
    sides: int = 7,
) -> tuple[bpy.types.Object, str]:
    world_points = [Vector(scaled(point)) for point in points]
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, ...]] = []

    for point_index, point in enumerate(world_points):
        if point_index == 0:
            tangent = world_points[1] - point
        elif point_index == len(world_points) - 1:
            tangent = point - world_points[point_index - 1]
        else:
            tangent = world_points[point_index + 1] - world_points[point_index - 1]
        tangent.normalize()
        side = Vector((1.0, 0.0, 0.0))
        if abs(tangent.dot(side)) > 0.92:
            side = Vector((0.0, 0.0, 1.0))
        side = (side - tangent * tangent.dot(side)).normalized()
        up = tangent.cross(side).normalized()
        ring_rotation = (point_index % 2) * math.pi / sides
        radius = radii[point_index] * MODEL_SCALE
        for side_index in range(sides):
            angle = TAU * side_index / sides + ring_rotation
            vertex = point + radius * (
                side * math.cos(angle) + up * math.sin(angle)
            )
            vertices.append(tuple(vertex))

    for ring_index in range(len(world_points) - 1):
        for side_index in range(sides):
            current = ring_index * sides + side_index
            following = ring_index * sides + (side_index + 1) % sides
            next_current = (ring_index + 1) * sides + side_index
            next_following = (ring_index + 1) * sides + (side_index + 1) % sides
            if (ring_index + side_index) % 2 == 0:
                faces.extend(
                    [
                        (current, following, next_following),
                        (current, next_following, next_current),
                    ]
                )
            else:
                faces.extend(
                    [
                        (current, following, next_current),
                        (following, next_following, next_current),
                    ]
                )
    faces.append(tuple(reversed(range(sides))))
    last_start = (len(world_points) - 1) * sides
    faces.append(tuple(last_start + index for index in range(sides)))

    mesh = bpy.data.meshes.new(f"{name}-mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return finish_mesh(obj, material), bone


def make_organic_limb(
    name: str,
    centers: list[tuple[float, float, float]],
    radii: list[tuple[float, float]],
    material: bpy.types.Material,
    bone: str,
    sides: int = 7,
) -> tuple[bpy.types.Object, str]:
    vertices: list[tuple[float, float, float]] = []
    faces: list[tuple[int, ...]] = []

    for ring_index, (center, (radius_x, radius_y)) in enumerate(zip(centers, radii)):
        center_vector = Vector(scaled(center))
        ring_rotation = (ring_index % 2) * math.pi / sides
        for side_index in range(sides):
            angle = TAU * side_index / sides + ring_rotation
            vertices.append(
                tuple(
                    center_vector
                    + Vector(
                        (
                            math.cos(angle) * radius_x * MODEL_SCALE,
                            math.sin(angle) * radius_y * MODEL_SCALE,
                            0,
                        )
                    )
                )
            )

    for ring_index in range(len(centers) - 1):
        for side_index in range(sides):
            current = ring_index * sides + side_index
            following = ring_index * sides + (side_index + 1) % sides
            next_current = (ring_index + 1) * sides + side_index
            next_following = (ring_index + 1) * sides + (side_index + 1) % sides
            faces.extend(
                [
                    (current, following, next_following),
                    (current, next_following, next_current),
                ]
            )

    faces.append(tuple(reversed(range(sides))))
    last_start = (len(centers) - 1) * sides
    faces.append(tuple(last_start + index for index in range(sides)))
    mesh = bpy.data.meshes.new(f"{name}-mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return finish_mesh(obj, material), bone


def carve_eye_socket(
    target: bpy.types.Object,
    name: str,
    location: tuple[float, float, float],
    scale_xyz: tuple[float, float, float],
) -> None:
    bpy.ops.mesh.primitive_ico_sphere_add(
        subdivisions=2,
        radius=1.0,
        location=scaled(location),
    )
    cutter = bpy.context.object
    cutter.name = f"{name}-cutter"
    cutter.scale = scaled(scale_xyz)
    bake_transform(cutter)

    activate(target)
    modifier = target.modifiers.new(name=name, type="BOOLEAN")
    modifier.operation = "DIFFERENCE"
    modifier.solver = "EXACT"
    modifier.object = cutter
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    for polygon in target.data.polygons:
        polygon.use_smooth = False
    bpy.data.objects.remove(cutter, do_unlink=True)


def create_armature() -> bpy.types.Object:
    armature_data = bpy.data.armatures.new("MammothRig")
    armature = bpy.data.objects.new("MammothRig", armature_data)
    bpy.context.collection.objects.link(armature)
    armature.show_in_front = True
    armature["asset_name"] = "Low Poly Mammoth"
    armature["authoring"] = "Original procedural model for Extinction Pending"
    armature["forward_axis"] = "+Z after glTF export"
    armature["animation_clips"] = "Walk, Attack, Death"

    activate(armature)
    bpy.ops.object.mode_set(mode="EDIT")

    def add_bone(
        name: str,
        head: tuple[float, float, float],
        tail: tuple[float, float, float],
        parent: str | None = None,
        deform: bool = True,
    ) -> bpy.types.EditBone:
        bone = armature_data.edit_bones.new(name)
        bone.head = scaled(head)
        bone.tail = scaled(tail)
        bone.use_deform = deform
        if parent:
            bone.parent = armature_data.edit_bones[parent]
        return bone

    add_bone("Root", (0, 0, 0), (0, -1, 0), deform=False)
    add_bone("Body", (0, 0, 2.25), (0, 0, 4.2), "Root")
    add_bone("Head", (0, -1.55, 4.05), (0, -3.35, 3.75), "Body")
    add_bone("Trunk_1", (0, -3.45, 3.45), (0, -3.82, 2.55), "Head")
    add_bone("Trunk_2", (0, -3.82, 2.55), (0, -3.98, 1.62), "Trunk_1")
    add_bone("Trunk_3", (0, -3.98, 1.62), (0, -3.92, 0.75), "Trunk_2")
    add_bone("Trunk_4", (0, -3.92, 0.75), (0, -4.18, 0.37), "Trunk_3")
    add_bone("Tail", (0, 2.35, 3.45), (0, 3.25, 2.5), "Body")

    leg_locations = {
        "Front_L": (1.08, -1.42),
        "Front_R": (-1.08, -1.42),
        "Back_L": (1.08, 1.55),
        "Back_R": (-1.08, 1.55),
    }
    for leg_name, (x, y) in leg_locations.items():
        is_front = "Front" in leg_name
        knee_y = y - 0.05 if is_front else y + 0.04
        ankle_y = y - 0.2 if is_front else y - 0.08
        add_bone(
            f"{leg_name}_Upper",
            (x, y, 2.75),
            (x, knee_y, 1.42),
            "Body",
        )
        add_bone(
            f"{leg_name}_Lower",
            (x, knee_y, 1.42),
            (x, ankle_y, 0.28),
            f"{leg_name}_Upper",
        )

    bpy.ops.object.mode_set(mode="POSE")
    for pose_bone in armature.pose.bones:
        pose_bone.rotation_mode = "XYZ"
    bpy.ops.object.mode_set(mode="OBJECT")
    return armature


def bind_meshes(
    armature: bpy.types.Object,
    parts: list[tuple[bpy.types.Object, str]],
) -> None:
    for obj, bone_name in parts:
        vertex_group = obj.vertex_groups.new(name=bone_name)
        vertex_group.add(range(len(obj.data.vertices)), 1.0, "REPLACE")
        modifier = obj.modifiers.new(name="MammothRig", type="ARMATURE")
        modifier.object = armature
        obj.parent = armature
        obj.matrix_parent_inverse = armature.matrix_world.inverted()


def create_model(armature: bpy.types.Object) -> list[tuple[bpy.types.Object, str]]:
    fur = create_material("Fur", (0.25, 0.075, 0.025, 1.0))
    fur_light = create_material("Fur Light", (0.42, 0.14, 0.045, 1.0))
    fur_dark = create_material("Fur Dark", (0.105, 0.028, 0.012, 1.0))
    tusk = create_material("Warm Ivory", (0.84, 0.66, 0.36, 1.0), 0.72)
    eye_socket = create_material("Eye Sockets", (0.055, 0.012, 0.006, 1.0))
    eye = create_material("Eyes", (0.012, 0.008, 0.004, 1.0), 0.42)
    feet = create_material("Feet", (0.16, 0.045, 0.018, 1.0))
    toenail = create_material("Toenails", (0.34, 0.255, 0.15, 1.0), 0.8)
    parts: list[tuple[bpy.types.Object, str]] = []

    head_part = make_ico(
        "Head",
        (0, -2.88, 3.75),
        (1.28, 1.12, 1.42),
        fur_light,
        "Head",
        2,
    )
    parts.extend(
        [
            make_ico("Body", (0, 0.15, 3.45), (1.78, 2.55, 2.05), fur, "Body", 2),
            make_ico("ShoulderHump", (0, -1.25, 4.35), (1.7, 1.55, 1.42), fur_light, "Body", 2),
            make_ico("Rump", (0, 1.55, 3.55), (1.67, 1.42, 1.8), fur, "Body", 2),
            head_part,
            make_ico("Forehead", (0, -3.12, 4.58), (1.02, 0.68, 0.82), fur_light, "Head", 1),
            make_ico("Muzzle", (0, -3.58, 3.18), (0.93, 0.7, 0.83), fur, "Head", 1),
            make_ico("Ear.L", (1.2, -2.72, 3.92), (0.55, 0.22, 0.82), fur, "Head", 1, (0.05, -0.22, 0.14)),
            make_ico("Ear.R", (-1.2, -2.72, 3.92), (0.55, 0.22, 0.82), fur, "Head", 1, (-0.05, 0.22, -0.14)),
            make_ico("EarInner.L", (1.27, -2.89, 3.91), (0.34, 0.1, 0.55), fur_dark, "Head", 1, (0.05, -0.22, 0.14)),
            make_ico("EarInner.R", (-1.27, -2.89, 3.91), (0.34, 0.1, 0.55), fur_dark, "Head", 1, (-0.05, 0.22, -0.14)),
        ]
    )

    for side, suffix in ((1, "L"), (-1, "R")):
        carve_eye_socket(
            head_part[0],
            f"EyeSocket.{suffix}",
            (0.67 * side, -3.82, 4.08),
            (0.31, 0.19, 0.25),
        )
        parts.extend(
            [
                make_ico(
                    f"EyeSocket.{suffix}",
                    (0.67 * side, -3.67, 4.08),
                    (0.245, 0.045, 0.175),
                    eye_socket,
                    "Head",
                    1,
                ),
                make_ico(
                    f"Eye.{suffix}",
                    (0.67 * side, -3.73, 4.08),
                    (0.095, 0.035, 0.065),
                    eye,
                    "Head",
                    1,
                ),
                make_ico(
                    f"Brow.{suffix}",
                    (0.58 * side, -3.72, 4.3),
                    (0.45, 0.18, 0.145),
                    fur_light,
                    "Head",
                    1,
                    (0, 0.2 * side, 0),
                ),
            ]
        )

    trunk_segments = [
        ("Trunk01", (0, -3.68, 3.38), (0, -3.88, 2.52), 0.55, 0.47, "Trunk_1"),
        ("Trunk02", (0, -3.88, 2.57), (0, -4.02, 1.64), 0.48, 0.39, "Trunk_2"),
        ("Trunk03", (0, -4.02, 1.68), (0, -3.94, 0.78), 0.4, 0.3, "Trunk_3"),
        ("TrunkTip", (0, -3.94, 0.82), (0, -4.2, 0.4), 0.31, 0.22, "Trunk_4"),
    ]
    for name, start, end, radius_a, radius_b, bone in trunk_segments:
        parts.append(
            make_cone_between(
                name,
                start,
                end,
                radius_a,
                radius_b,
                fur,
                bone,
                7,
            )
        )

    for side, suffix in ((1, "L"), (-1, "R")):
        tusk_segment_count = 14
        tusk_points: list[tuple[float, float, float]] = []
        tusk_radii: list[float] = []
        for point_index in range(tusk_segment_count):
            progress = point_index / (tusk_segment_count - 1)
            arch = math.sin(math.pi * progress)
            tusk_points.append(
                (
                    side * (0.6 + 1.15 * progress + 0.32 * arch),
                    -3.62 - 1.55 * progress - 0.22 * arch,
                    3.05 - 1.95 * arch + 0.5 * progress,
                )
            )
            tusk_radii.append(0.012 + 0.255 * (1 - progress) ** 0.68)
        parts.append(
            make_tube(
                f"Tusk.{suffix}",
                tusk_points,
                tusk_radii,
                tusk,
                "Head",
                7,
            )
        )

    leg_specs = {
        "Front_L": (1.08, -1.42),
        "Front_R": (-1.08, -1.42),
        "Back_L": (1.08, 1.55),
        "Back_R": (-1.08, 1.55),
    }
    for leg_name, (x, y) in leg_specs.items():
        side = 1 if x > 0 else -1
        is_front = "Front" in leg_name
        knee_y = y - 0.05 if is_front else y + 0.04
        ankle_y = y - 0.2 if is_front else y - 0.08
        parts.append(
            make_ico(
                f"{leg_name}.Hip",
                (x, y, 2.6),
                (0.73, 0.78, 0.82),
                fur,
                f"{leg_name}_Upper",
                2,
            )
        )
        parts.append(
            make_organic_limb(
                f"{leg_name}.Upper",
                [
                    (x, y, 2.82),
                    (x + 0.04 * side, y, 2.35),
                    (x + 0.03 * side, knee_y, 1.86),
                    (x, knee_y, 1.38),
                ],
                [(0.59, 0.65), (0.69, 0.72), (0.6, 0.61), (0.47, 0.49)],
                fur,
                f"{leg_name}_Upper",
                7,
            )
        )
        parts.append(
            make_organic_limb(
                f"{leg_name}.Lower",
                [
                    (x, knee_y, 1.46),
                    (x - 0.025 * side, knee_y - 0.02, 1.08),
                    (x - 0.035 * side, ankle_y, 0.68),
                    (x, ankle_y, 0.3),
                ],
                [(0.48, 0.5), (0.43, 0.45), (0.38, 0.41), (0.35, 0.39)],
                fur,
                f"{leg_name}_Lower",
                7,
            )
        )
        foot_center_y = ankle_y - 0.26
        parts.append(
            make_organic_limb(
                f"{leg_name}.Foot",
                [
                    (x, ankle_y, 0.5),
                    (x, foot_center_y + 0.08, 0.25),
                    (x, foot_center_y, 0.04),
                ],
                [(0.36, 0.4), (0.56, 0.64), (0.66, 0.76)],
                feet,
                f"{leg_name}_Lower",
                9,
            )
        )
        for toe_index, toe_offset in enumerate((-0.32, 0.0, 0.32)):
            parts.append(
                make_ico(
                    f"{leg_name}.Toenail.{toe_index + 1}",
                    (x + toe_offset, foot_center_y - 0.72, 0.17),
                    (0.145, 0.07, 0.09),
                    toenail,
                    f"{leg_name}_Lower",
                    2,
                )
            )

    parts.append(
        make_tube(
            "Tail",
            [(0, 2.18, 3.58), (0, 2.78, 3.05), (0, 3.18, 2.48), (0, 3.3, 2.03)],
            [0.22, 0.18, 0.13, 0.07],
            fur_dark,
            "Tail",
            6,
        )
    )
    parts.append(make_ico("TailTuft", (0, 3.31, 1.94), (0.28, 0.24, 0.42), fur_dark, "Tail", 1))

    tuft_locations = [
        (-1.5, -0.95, 2.2),
        (1.5, -0.75, 2.18),
        (-1.62, 0.05, 2.0),
        (1.6, 0.28, 1.98),
        (-1.45, 1.08, 2.05),
        (1.42, 1.34, 2.04),
        (-0.72, 2.28, 2.25),
        (0.7, 2.3, 2.23),
    ]
    for index, (x, y, z) in enumerate(tuft_locations):
        parts.append(
            make_cone_between(
                f"FurTuft.{index:02d}",
                (x, y, z + 0.28),
                (x * 1.04, y + 0.04, z - 0.38),
                0.29,
                0.045,
                fur_dark if index % 2 else fur,
                "Body",
                5,
            )
        )

    bind_meshes(armature, parts)
    return parts


def clear_pose(armature: bpy.types.Object) -> None:
    for bone in armature.pose.bones:
        bone.location = (0.0, 0.0, 0.0)
        bone.rotation_euler = (0.0, 0.0, 0.0)
        bone.scale = (1.0, 1.0, 1.0)


def key_bone(
    armature: bpy.types.Object,
    bone_name: str,
    frame: int,
    rotation_degrees: tuple[float, float, float] = (0.0, 0.0, 0.0),
    location: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> None:
    bone = armature.pose.bones[bone_name]
    bone.rotation_euler = tuple(math.radians(value) for value in rotation_degrees)
    bone.location = scaled(location)
    bone.keyframe_insert(data_path="rotation_euler", frame=frame, group=bone_name)
    bone.keyframe_insert(data_path="location", frame=frame, group=bone_name)


def finish_action(
    action: bpy.types.Action,
    interpolation: str = "BEZIER",
    clamp_handles: bool = False,
) -> None:
    action.use_fake_user = True
    for layer in action.layers:
        for strip in layer.strips:
            for channelbag in strip.channelbags:
                for fcurve in channelbag.fcurves:
                    for keyframe in fcurve.keyframe_points:
                        keyframe.interpolation = interpolation
                        if clamp_handles:
                            keyframe.handle_left_type = "AUTO_CLAMPED"
                            keyframe.handle_right_type = "AUTO_CLAMPED"


def new_action(armature: bpy.types.Object, name: str) -> bpy.types.Action:
    clear_pose(armature)
    action = bpy.data.actions.new(name=name)
    action.use_fake_user = True
    armature.animation_data_create()
    armature.animation_data.action = action
    return action


def create_walk_action(armature: bpy.types.Object) -> bpy.types.Action:
    action = new_action(armature, "Walk")
    frames = [1, 7, 13, 19, 25]
    forward_cycle = [24, 4, -24, -4, 24]
    backward_cycle = [-24, -4, 24, 4, -24]
    bent_cycle = [4, 16, 29, 13, 4]
    opposite_bent_cycle = [29, 13, 4, 16, 29]

    for index, frame in enumerate(frames):
        key_bone(armature, "Root", frame, location=(0, 0, 0.055 if index % 2 else 0))
        key_bone(armature, "Body", frame, (0, 0, 1.8 if index in (1, 3) else -1.2))
        key_bone(armature, "Head", frame, (2.5 if index % 2 == 0 else -2.0, 0, 0))
        key_bone(armature, "Tail", frame, (0, 0, 7 if index % 2 else -7))

        for leg_name in ("Front_L", "Back_R"):
            key_bone(armature, f"{leg_name}_Upper", frame, (forward_cycle[index], 0, 0))
            key_bone(armature, f"{leg_name}_Lower", frame, (-bent_cycle[index], 0, 0))
        for leg_name in ("Front_R", "Back_L"):
            key_bone(armature, f"{leg_name}_Upper", frame, (backward_cycle[index], 0, 0))
            key_bone(armature, f"{leg_name}_Lower", frame, (-opposite_bent_cycle[index], 0, 0))

        trunk_sway = 3.0 if index in (1, 3) else -1.5
        key_bone(armature, "Trunk_1", frame, (trunk_sway, 0, 0))
        key_bone(armature, "Trunk_2", frame, (-trunk_sway * 0.8, 0, 0))
        key_bone(armature, "Trunk_3", frame, (trunk_sway * 0.6, 0, 0))
        key_bone(armature, "Trunk_4", frame, (-trunk_sway * 0.45, 0, 0))

    finish_action(action, "BEZIER")
    return action


def create_attack_action(armature: bpy.types.Object) -> bpy.types.Action:
    action = new_action(armature, "Attack")
    frames = [1, 8, 14, 21, 32]
    root_forward = [0.0, 0.0, 0.38, 0.5, 0.0]
    head_pitch = [0, 16, -34, -22, 0]
    body_pitch = [0, 3, -7, -3, 0]
    trunk_1 = [0, -8, 22, 14, 0]
    trunk_2 = [0, 10, -26, -16, 0]
    trunk_3 = [0, 7, -18, -10, 0]

    for index, frame in enumerate(frames):
        key_bone(armature, "Root", frame, location=(0, root_forward[index], 0))
        key_bone(armature, "Body", frame, (body_pitch[index], 0, 0))
        key_bone(armature, "Head", frame, (head_pitch[index], 0, 0))
        key_bone(armature, "Trunk_1", frame, (trunk_1[index], 0, 0))
        key_bone(armature, "Trunk_2", frame, (trunk_2[index], 0, 0))
        key_bone(armature, "Trunk_3", frame, (trunk_3[index], 0, 0))
        key_bone(armature, "Trunk_4", frame, (-trunk_3[index] * 0.65, 0, 0))
        brace = -10 if index in (2, 3) else 0
        for leg_name in ("Front_L", "Front_R"):
            key_bone(armature, f"{leg_name}_Upper", frame, (brace, 0, 0))
            key_bone(armature, f"{leg_name}_Lower", frame, (-brace * 0.55, 0, 0))

    finish_action(action, "BEZIER", clamp_handles=True)
    return action


def create_death_action(armature: bpy.types.Object) -> bpy.types.Action:
    action = new_action(armature, "Death")
    frames = [1, 12, 25, 42, 56]
    fall_angles = [0, 9, 48, 84, 84]
    drop = [0.0, 0.0, -0.38, -0.82, -0.82]

    for index, frame in enumerate(frames):
        key_bone(
            armature,
            "Root",
            frame,
            (0, fall_angles[index], 0),
            (0.16 * index, 0, drop[index]),
        )
        key_bone(armature, "Body", frame, (min(index * 3, 10), 0, 0))
        key_bone(armature, "Head", frame, (min(index * 8, 30), 0, -min(index * 2, 7)))
        key_bone(armature, "Trunk_1", frame, (min(index * 7, 27), 0, 0))
        key_bone(armature, "Trunk_2", frame, (-min(index * 6, 23), 0, 0))
        key_bone(armature, "Trunk_3", frame, (min(index * 5, 19), 0, 0))
        key_bone(armature, "Trunk_4", frame, (-min(index * 4, 15), 0, 0))
        fold = min(index * 11, 38)
        for leg_name in ("Front_L", "Front_R", "Back_L", "Back_R"):
            direction = 1 if "Front" in leg_name else -1
            key_bone(armature, f"{leg_name}_Upper", frame, (direction * fold, 0, 0))
            key_bone(armature, f"{leg_name}_Lower", frame, (-direction * fold * 0.72, 0, 0))

    finish_action(action, "BEZIER")
    return action


def create_animations(armature: bpy.types.Object) -> None:
    create_walk_action(armature)
    create_attack_action(armature)
    create_death_action(armature)
    armature.animation_data.action = None
    clear_pose(armature)
    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = 56
    bpy.context.scene.render.fps = 24


def export_glb(
    output_path: Path,
    armature: bpy.types.Object,
    parts: list[tuple[bpy.types.Object, str]],
) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    armature.select_set(True)
    for obj, _ in parts:
        obj.select_set(True)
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
        export_extras=True,
        export_copyright="Original asset created for Extinction Pending",
    )


def point_camera(camera: bpy.types.Object, target: Vector) -> None:
    direction = target - camera.location
    camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def setup_preview_scene(
    armature: bpy.types.Object,
    action_name: str | None = None,
    frame: int = 1,
) -> bpy.types.Scene:
    clear_pose(armature)
    if armature.animation_data:
        armature.animation_data.action = (
            bpy.data.actions.get(action_name) if action_name else None
        )
    bpy.context.scene.frame_set(frame)

    ground_material = create_material("Preview Ground", (0.56, 0.48, 0.34, 1.0))
    bpy.ops.mesh.primitive_plane_add(size=32 * MODEL_SCALE, location=(0, 0, -0.02 * MODEL_SCALE))
    ground = bpy.context.object
    ground.name = "PreviewGround"
    ground.data.materials.append(ground_material)

    bpy.ops.object.camera_add(location=scaled((17.0, -13.0, 8.0)))
    camera = bpy.context.object
    camera.data.lens = 60
    point_camera(camera, Vector(scaled((0, -0.7, 2.8))))
    bpy.context.scene.camera = camera

    bpy.ops.object.light_add(type="AREA", location=scaled((-4.5, -7.0, 10.0)))
    key_light = bpy.context.object
    key_light.data.energy = 1800 * MODEL_SCALE
    key_light.data.shape = "DISK"
    key_light.data.size = 6 * MODEL_SCALE
    point_camera(key_light, Vector(scaled((0, 0, 3))))

    bpy.ops.object.light_add(type="AREA", location=scaled((7.0, 2.0, 6.0)))
    fill_light = bpy.context.object
    fill_light.data.energy = 900 * MODEL_SCALE
    fill_light.data.size = 5 * MODEL_SCALE
    point_camera(fill_light, Vector(scaled((0, 0, 3))))

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.world.color = (0.12, 0.1, 0.075)
    scene.view_settings.look = "AgX - Medium High Contrast"
    return scene


def render_preview(
    preview_path: Path,
    armature: bpy.types.Object,
    action_name: str | None = None,
    frame: int = 1,
) -> None:
    preview_path.parent.mkdir(parents=True, exist_ok=True)
    scene = setup_preview_scene(armature, action_name, frame)
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(preview_path)
    bpy.ops.render.render(write_still=True)


def render_animation_frames(
    frames_directory: Path,
    armature: bpy.types.Object,
    action_name: str,
) -> None:
    frames_directory.mkdir(parents=True, exist_ok=True)
    action = bpy.data.actions[action_name]
    start_frame = int(action.frame_range[0])
    end_frame = int(action.frame_range[1])
    scene = setup_preview_scene(armature, action_name, start_frame)

    if action_name == "Walk":
        for layer in action.layers:
            for strip in layer.strips:
                for channelbag in strip.channelbags:
                    for fcurve in channelbag.fcurves:
                        fcurve.modifiers.new("CYCLES")
        end_frame = start_frame + 48
    else:
        end_frame += 8

    scene.frame_start = start_frame
    scene.frame_end = end_frame
    scene.render.fps = 24
    scene.render.resolution_x = 448
    scene.render.resolution_y = 448
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(frames_directory / "frame-")
    bpy.ops.render.render(animation=True)


def parse_arguments() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True)
    parser.add_argument("--preview")
    parser.add_argument("--preview-action", choices=("Walk", "Attack", "Death"))
    parser.add_argument("--preview-frame", type=int, default=1)
    parser.add_argument("--preview-frames-dir")
    return parser.parse_args(argv)


def main() -> None:
    arguments = parse_arguments()
    output_path = Path(arguments.output).expanduser().resolve()
    preview_path = Path(arguments.preview).expanduser().resolve() if arguments.preview else None
    frames_directory = (
        Path(arguments.preview_frames_dir).expanduser().resolve()
        if arguments.preview_frames_dir
        else None
    )

    reset_scene()
    armature = create_armature()
    parts = create_model(armature)
    create_animations(armature)
    export_glb(output_path, armature, parts)
    if preview_path:
        render_preview(
            preview_path,
            armature,
            arguments.preview_action,
            arguments.preview_frame,
        )
    if frames_directory:
        if not arguments.preview_action:
            raise ValueError("--preview-frames-dir requires --preview-action")
        render_animation_frames(
            frames_directory,
            armature,
            arguments.preview_action,
        )

    print(f"MAMMOTH_GLB={output_path}")
    if preview_path:
        print(f"MAMMOTH_PREVIEW={preview_path}")
    if frames_directory:
        print(f"MAMMOTH_FRAMES={frames_directory}")


if __name__ == "__main__":
    main()
