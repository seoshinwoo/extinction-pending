import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Matrix } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";

export interface CollisionSurfaceExtractionOptions {
  applySkeleton?: boolean;
  maximumLocalY?: number;
}

interface CollisionMeshSource {
  positions: ArrayLike<number>;
  indices?: ArrayLike<number>;
  worldMatrix: Matrix;
  triangleIndexCount: number;
}

/**
 * Extracts render-mesh triangles into a world-space collision triangle soup.
 * A correctly sized target is reused so moving collision surfaces can update
 * without allocating a new buffer every frame.
 */
export function extractWorldCollisionSurface(
  meshes: readonly AbstractMesh[],
  options: CollisionSurfaceExtractionOptions = {},
  target?: Float32Array,
): Float32Array {
  const sources: CollisionMeshSource[] = [];
  let outputLength = 0;

  for (const abstractMesh of meshes) {
    if (!(abstractMesh instanceof Mesh) || abstractMesh.getTotalVertices() === 0) {
      continue;
    }

    const positions = abstractMesh.getPositionData(
      options.applySkeleton === true,
      true,
    );
    if (!positions || positions.length < 9) {
      continue;
    }

    const indices = abstractMesh.getIndices() ?? undefined;
    const triangleIndexCount = indices?.length ?? positions.length / 3;
    const source: CollisionMeshSource = {
      positions,
      indices,
      worldMatrix: abstractMesh.computeWorldMatrix(true),
      triangleIndexCount,
    };
    sources.push(source);

    for (
      let indexOffset = 0;
      indexOffset + 2 < triangleIndexCount;
      indexOffset += 3
    ) {
      if (shouldIncludeTriangle(source, indexOffset, options.maximumLocalY)) {
        outputLength += 9;
      }
    }
  }

  const output =
    target?.length === outputLength ? target : new Float32Array(outputLength);
  const transformed = new Vector3();
  let outputOffset = 0;

  for (const source of sources) {
    for (
      let indexOffset = 0;
      indexOffset + 2 < source.triangleIndexCount;
      indexOffset += 3
    ) {
      if (!shouldIncludeTriangle(source, indexOffset, options.maximumLocalY)) {
        continue;
      }

      for (let corner = 0; corner < 3; corner += 1) {
        const vertexIndex = getVertexIndex(source, indexOffset + corner);
        const positionOffset = vertexIndex * 3;
        Vector3.TransformCoordinatesFromFloatsToRef(
          source.positions[positionOffset],
          source.positions[positionOffset + 1],
          source.positions[positionOffset + 2],
          source.worldMatrix,
          transformed,
        );
        output[outputOffset] = transformed.x;
        output[outputOffset + 1] = transformed.y;
        output[outputOffset + 2] = transformed.z;
        outputOffset += 3;
      }
    }
  }

  return output;
}

function shouldIncludeTriangle(
  source: CollisionMeshSource,
  indexOffset: number,
  maximumLocalY: number | undefined,
): boolean {
  const firstPositionOffset = getVertexIndex(source, indexOffset) * 3;
  const secondPositionOffset = getVertexIndex(source, indexOffset + 1) * 3;
  const thirdPositionOffset = getVertexIndex(source, indexOffset + 2) * 3;
  if (
    firstPositionOffset < 0 ||
    secondPositionOffset < 0 ||
    thirdPositionOffset < 0 ||
    firstPositionOffset + 2 >= source.positions.length ||
    secondPositionOffset + 2 >= source.positions.length ||
    thirdPositionOffset + 2 >= source.positions.length
  ) {
    return false;
  }

  return (
    maximumLocalY === undefined ||
    (source.positions[firstPositionOffset + 1] <= maximumLocalY &&
      source.positions[secondPositionOffset + 1] <= maximumLocalY &&
      source.positions[thirdPositionOffset + 1] <= maximumLocalY)
  );
}

function getVertexIndex(
  source: CollisionMeshSource,
  indexOffset: number,
): number {
  return source.indices ? Number(source.indices[indexOffset]) : indexOffset;
}
