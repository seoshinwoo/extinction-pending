import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { GroundMesh } from "@babylonjs/core/Meshes/groundMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { HazardWorld } from "../../HazardWorld";
import { createRandom, fractalNoise, mix, smoothstep } from "../../MapLayout";
import { Terrain } from "../../Terrain";
import { basinHeight, lavaDistance, routeX } from "./Layout";

function basalt(scene: Scene) {
  const rock = new StandardMaterial("ash-basalt", scene);
  rock.specularColor.setAll(0.035);
  const texture = new DynamicTexture("wind-scoured-ash", 1024, scene, true);
  const ctx = texture.getContext();
  const random = createRandom(15431);
  ctx.fillStyle = "#dad8d8";
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 18000; i++) {
    const x = random() * 1024, y = random() * 1024;
    const length = 1 + 55 * random() ** 12;
    const width = 0.6 + 2.5 * random() ** 3;
    ctx.fillStyle = i % 3 === 0 ? "#43384046" : "#ffffff98";
    ctx.beginPath();
    ctx.moveTo(x - length, y + length * 0.46);
    ctx.lineTo(x, y - width);
    ctx.lineTo(x + length * 0.33, y - length * 0.18);
    ctx.lineTo(x + width, y + width);
    ctx.fill();
  }
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.uScale = texture.vScale = 11;
  texture.update();
  rock.diffuseTexture = texture;
  return rock;
}

function writeBasalt(colors: Float32Array, offset: number, x: number, z: number, y: number, up: number) {
  const chips = fractalNoise(x / 89, z / 103, 2);
  const drifts = fractalNoise((x - z * 0.5) / 460, (z + x * 0.5) / 165, 3);
  const trail = 1 - smoothstep(16, 78, Math.abs(x - routeX(z)) + (chips - 0.5) * 40);
  const powder = smoothstep(0.33, 0.73, drifts + 0.16 * trail - 0.00016 * y) * smoothstep(0.87, 1, up);
  const value = 0.14 + 0.13 * chips + 0.25 * powder + 0.069 * trail;
  const heat = 1 - smoothstep(-8, 48, lavaDistance(x, z));
  colors[offset] = value + 0.32 * heat;
  colors[offset + 1] = value * (0.98 - 0.41 * heat);
  colors[offset + 2] = value * (1.04 - 0.55 * heat);
  colors[offset + 3] = 1;
}

type Sample = { x: number; y: number; z: number; edge: number };

export function createBasinGround(scene: Scene) {
  const positions: number[] = [], uvs: number[] = [];
  function emit(p: Sample) {
    positions.push(p.x, p.y, p.z);
    uvs.push(Math.max(0, 1 + p.edge / 35), 0);
  }

  // Cut the lava out of the actual ground triangles, including their slope.
  // Rendering and contact tests below share this exact set of triangles.
  function cutChannels(chunk: GroundMesh) {
    const vertices = chunk.getVerticesData(VertexBuffer.PositionKind)!;
    const indices = chunk.getIndices()!;
    const edges = new Float32Array(vertices.length / 3);
    for (let i = 0; i < edges.length; i++) {
      edges[i] = lavaDistance(vertices[i * 3] + chunk.position.x, vertices[i * 3 + 2] + chunk.position.z);
    }
    const sample = (i: number): Sample => ({
      x: vertices[i * 3] + chunk.position.x, y: vertices[i * 3 + 1],
      z: vertices[i * 3 + 2] + chunk.position.z, edge: edges[i],
    });
    for (let i = 0; i < indices.length; i += 3) {
      if (edges[indices[i]] >= 0 && edges[indices[i + 1]] >= 0 && edges[indices[i + 2]] >= 0) continue;
      const polygon: Sample[] = [];
      let a = sample(indices[i + 2]);
      for (let j = 0; j < 3; j++) {
        const b = sample(indices[i + j]);
        if ((a.edge < 0) !== (b.edge < 0)) {
          const t = a.edge / (a.edge - b.edge);
          polygon.push({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t), edge: 0 });
        }
        if (b.edge < 0) polygon.push(b);
        a = b;
      }
      for (let j = 2; j < polygon.length; j++) {
        emit(polygon[0]);
        emit(polygon[j - 1]);
        emit(polygon[j]);
      }
    }
  }

  const terrain = Terrain.createGround(scene, basalt(scene), basinHeight, writeBasalt, cutChannels);
  const lava = new Mesh("basin-channels", scene);
  const data = new VertexData();
  data.positions = Float32Array.from(positions);
  data.indices = Array.from({ length: positions.length / 3 }, (_, index) => index);
  data.uvs = uvs;
  data.applyToMesh(lava);
  lava.isPickable = false;
  lava.freezeWorldMatrix();
  const hazards = new HazardWorld();
  const batch = 9 * 64;
  for (let i = 0; i < positions.length; i += batch) {
    hazards.add({
      kind: "lava", source: "volcano-flow",
      shape: { type: "triangle-soup", positions: data.positions.subarray(i, i + batch), thickness: 0.5 },
    });
  }
  return { terrain, lava, hazards };
}
