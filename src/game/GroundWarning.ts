import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Material } from "@babylonjs/core/Materials/material";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Scene } from "@babylonjs/core/scene";
import { TERRAIN_GRID_STEP, type TerrainSurface } from "./Terrain";

export function createWarningGround(scene: Scene, material: Material, maxRadius: number): Mesh {
  const subdivisions = 2 * Math.ceil(maxRadius / TERRAIN_GRID_STEP + 0.5);
  const width = TERRAIN_GRID_STEP * subdivisions;
  const mesh = MeshBuilder.CreateGround(material.name, {
    width, height: width, subdivisions, updatable: true,
  }, scene);
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}

// Snap to the terrain grid so the radius in the shader matches the damage test on slopes.
export function fitWarning(
  mesh: Mesh, landing: Vector3, radius: number, terrain: TerrainSurface, waterLevel = -Infinity,
): void {
  const step = TERRAIN_GRID_STEP;
  const x0 = Math.round(landing.x / step) * step;
  const z0 = Math.round(landing.z / step) * step;
  mesh.position.copyFrom(landing);
  mesh.scaling.setAll(radius);
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const side = Math.sqrt(positions.length / 3);
  for (let i = 0; i < positions.length / 3; i++) {
    const x = x0 + (i % side - (side - 1) / 2) * step;
    const z = z0 + ((side - 1) / 2 - Math.floor(i / side)) * step;
    positions[i * 3] = (x - landing.x) / radius;
    positions[i * 3 + 1] = (Math.max(waterLevel, terrain.getHeightAt(x, z)) - landing.y) / radius;
    positions[i * 3 + 2] = (z - landing.z) / radius;
  }
  mesh.updateVerticesData(VertexBuffer.PositionKind, positions, true);
}
