import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { gameAudio } from "../GameAudio";
import type { Player } from "../Player";
import { TERRAIN_GRID_STEP, type TerrainSurface } from "../Terrain";

const FALL_SECONDS = 3.2;
const AIMED_COOLDOWN = 5.5;
const AMBIENT_COUNT = 8;
const MAX_RADIUS = 64;

interface Drop {
  body: Mesh;
  spray: Mesh;
  warning: Mesh;
  landing: Vector3;
  hitsRoof: boolean;
  radius: number;
  age: number; // Seconds relative to impact.
}

export class Icefall {
  private readonly terrain: TerrainSurface;
  private readonly drops: Drop[] = [];

  constructor(scene: Scene, terrain: TerrainSurface, shadows: ShadowGenerator) {
    this.terrain = terrain;
    const ice = createIce(scene);
    const debris = createSpray(scene);
    const ring = createWarningMaterial(scene);
    const subdivisions = 2 * Math.ceil(MAX_RADIUS / TERRAIN_GRID_STEP + 0.5);
    const width = TERRAIN_GRID_STEP * subdivisions;

    // One occasional targeted fall, plus a staggered field of nearby impacts.
    for (let i = 0; i <= AMBIENT_COUNT; i++) {
      const body = i === 0 ? ice : ice.clone("falling-ice");
      const spray = i === 0 ? debris : debris.clone("ice-spray");
      const warning = MeshBuilder.CreateGround("ice-warning", {
        width, height: width, subdivisions, updatable: true,
      }, scene);
      warning.material = ring;
      warning.isPickable = false;
      spray.metadata = warning.metadata = { age: 0 };
      spray.alwaysSelectAsActiveMesh = true;
      shadows.addShadowCaster(body);
      body.setEnabled(false);
      spray.setEnabled(false);
      warning.setEnabled(false);
      this.drops.push({
        body, spray, warning,
        landing: Vector3.Zero(),
        hitsRoof: false,
        radius: 0,
        age: i === 0 ? AIMED_COOLDOWN - 3.5 : Infinity,
      });
    }
  }

  update(deltaSeconds: number, player: Player): void {
    const dt = Math.min(deltaSeconds, 0.1);
    for (const [index, drop] of this.drops.entries()) {
      const previousAge = drop.age;
      drop.age += dt;
      if (drop.age >= (index === 0 ? AIMED_COOLDOWN : 1)) {
        this.launch(drop, index, player.mesh.position);
      }
      const { body, spray, warning, landing, radius, age } = drop;
      spray.metadata.age = age;
      if (age < 0) {
        const remaining = -age / FALL_SECONDS;
        body.position.y = landing.y + radius * 0.65 + 840 * remaining * (1.5 - 0.5 * remaining);
        body.rotation.x += dt * 0.82;
        body.rotation.z += dt * 0.56;
        spray.position.copyFrom(body.position);
      } else if (previousAge < 0) {
        body.setEnabled(false);
        spray.position.copyFrom(landing);
        gameAudio.play("meteorImpact", landing);
        const { x, y, z } = player.mesh.position;
        if (
          !drop.hitsRoof &&
          Math.abs(y - landing.y) <= radius &&
          Math.hypot(x - landing.x, z - landing.z) <= radius &&
          !this.terrain.isUnderMeteorShelter(x, z)
        ) {
          player.takeDamage(1);
        }
        warning.setEnabled(false);
      } else if (previousAge < 1 && age >= 1) {
        spray.setEnabled(false);
      }
    }
  }

  private launch(drop: Drop, index: number, position: Vector3): void {
    const { body, spray, warning, landing } = drop;
    landing.copyFrom(position);
    if (index !== 0) {
      const camera = body.getScene().activeCamera;
      const angle = index <= AMBIENT_COUNT / 2 && camera instanceof ArcRotateCamera
        ? camera.alpha + (Math.random() - 0.5) * 1.25
        : Math.random() * Math.PI * 2;
      const distance = index === 1 ? 180 + Math.random() * 130 : 360 + Math.random() * 900;
      const { minX, maxX, minZ, maxZ } = this.terrain.playableBounds;
      const dx = Math.cos(angle) * distance;
      const dz = Math.sin(angle) * distance;
      landing.x += position.x - dx < minX || position.x - dx > maxX ? dx : -dx;
      landing.z += position.z - dz < minZ || position.z - dz > maxZ ? dz : -dz;
    }
    landing.y = this.terrain.getMeteorImpactHeightAt(landing.x, landing.z);
    drop.age = drop.age === Infinity ? -FALL_SECONDS * index / AMBIENT_COUNT : -FALL_SECONDS;
    drop.radius = MAX_RADIUS * (0.72 + Math.random() * 0.28);
    body.position.copyFrom(landing);
    body.rotation.y = Math.random() * Math.PI * 2;
    body.scaling.setAll(drop.radius * 0.78);
    spray.scaling.copyFrom(body.scaling);
    body.setEnabled(true);
    spray.setEnabled(true);
    drop.hitsRoof = landing.y > this.terrain.getHeightAt(landing.x, landing.z) + 1;
    warning.setEnabled(!drop.hitsRoof);
    if (!drop.hitsRoof) this.fitWarning(drop);
  }

  // Snap to the ground's triangle grid. In radius units the ring boundary
  // and vertical cutoff exactly match the damage test, even at a cliff.
  private fitWarning({ warning, landing, radius }: Drop): void {
    const step = TERRAIN_GRID_STEP;
    const x0 = Math.round(landing.x / step) * step;
    const z0 = Math.round(landing.z / step) * step;
    warning.position.copyFrom(landing);
    warning.scaling.setAll(radius);
    const positions = warning.getVerticesData(VertexBuffer.PositionKind)!;
    const side = Math.sqrt(positions.length / 3);
    for (let i = 0; i < positions.length / 3; i++) {
      const x = x0 + (i % side - (side - 1) / 2) * step;
      const z = z0 + ((side - 1) / 2 - Math.floor(i / side)) * step;
      positions[i * 3] = (x - landing.x) / radius;
      positions[i * 3 + 1] = (this.terrain.getHeightAt(x, z) - landing.y) / radius;
      positions[i * 3 + 2] = (z - landing.z) / radius;
    }
    warning.updateVerticesData(VertexBuffer.PositionKind, positions, true);
  }
}

function createIce(scene: Scene): Mesh {
  const data = VertexData.CreateIcoSphere({ subdivisions: 2, flat: true });
  const positions = data.positions!;
  const colors: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    // Flatten faces into a broken, bevelled block. Shared vertices deform alike.
    const scale = (1 + 0.11 * Math.sin(x * 8 + y * 4 - z * 5)) /
      (0.39 + 0.61 * Math.max(Math.abs(x), Math.abs(y), Math.abs(z)));
    positions[i] = (x + 0.16 * y) * scale;
    positions[i + 1] = 1.13 * y * scale;
    positions[i + 2] = 0.86 * z * scale;
    const frost = Math.min(1, Math.max(0, y * 0.64 + 0.4 + 0.2 * Math.sin(Math.floor(i / 9) * 42)));
    colors.push(0.025 + frost ** 3 * 0.87, 0.32 + frost * 0.66, 0.74 + frost * 0.26, 1);
  }
  data.colors = colors;
  VertexData.ComputeNormals(positions, data.indices!, data.normals!);
  const mesh = new Mesh("falling-ice", scene);
  data.applyToMesh(mesh);
  const material = new StandardMaterial("glacial-ice", scene);
  material.emissiveColor.set(0.015, 0.085, 0.19);
  material.specularPower = 24;
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}

function createWarningMaterial(scene: Scene): ShaderMaterial {
  const material = new ShaderMaterial("ice-warning", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec3 offset;
      void main() {
        offset = position;
        gl_Position = worldViewProjection * vec4(position, 1.);
      }`,
    fragmentSource: `
      precision highp float;
      varying vec3 offset;
      uniform float age;
      void main() {
        float r = length(offset.xz);
        if (r > 1.04 || abs(offset.y) > 1.) discard;
        float urgency = smoothstep(-2.5, 0., age);
        float pulse = .5 + .5 * cos(age * 10.);
        float rim = 1. - smoothstep(.02, .065, abs(r - .97));
        float countdown = 1. - smoothstep(.01, .045, abs(r + age * .3));
        vec3 red = vec3(.88, .085, .055);
        vec3 color = mix(red, vec3(1., .51, .085), max(rim * pulse, countdown));
        float alpha = max(.95 * rim, .2 + .24 * urgency + .46 * countdown);
        gl_FragColor = vec4(color, alpha);
      }`,
  }, {
    attributes: ["position"],
    uniforms: ["worldViewProjection", "age"],
    needAlphaBlending: true,
  });
  material.onBindObservable.add(mesh => material.getEffect().setFloat("age", mesh!.metadata.age));
  material.zOffset = -1;
  material.zOffsetUnits = -2;
  return material;
}

// The frosty wake and the shattering fragments use one draw call per drop.
function createSpray(scene: Scene): Mesh {
  const material = new ShaderMaterial("ice-spray", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 worldViewProjection;
      uniform float age;
      varying vec4 color;
      void main() {
        vec2 dir = vec2(cos(uv.x * 2.4), sin(uv.x * 2.4));
        float k = uv.y;
        vec3 p = position;
        if (age < 0.) {
          float t = fract(age * 1.8 + k);
          p *= vec3(.047, .25, .047);
          p += vec3(dir.x * (1. + t), t * 4., dir.y * (1. + t));
          color = vec4(.68, .97, 1., .86 * (1. - t));
        } else if (uv.x < 12.) {
          float r = (.3 + 2.1 * age) * (1. + k);
          p *= (.55 + k * .6) * (1. + age);
          p += vec3(dir.x * r, .25 + age * (1. + k), dir.y * r);
          color = vec4(.84, .98, 1., .72 * (1. - smoothstep(0., .72, age)));
        } else {
          float r = .22 + (1. + k * 4.) * age;
          float h = .4 + (4. + fract(k * 6.) * 5.) * age - 10. * age * age;
          p *= vec3(.18, .46, .18) * (.25 + k);
          float a = age * 10. + k * 6.;
          p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy;
          p += vec3(dir.x * r, h, dir.y * r);
          color = vec4(mix(vec3(.03, .52, .97), vec3(.88, 1., 1.), position.y * .5 + .5),
                       smoothstep(-.1, .2, h) * (1. - smoothstep(.65, 1., age)));
        }
        gl_Position = worldViewProjection * vec4(p, 1.);
        color.a *= smoothstep(45., 165., gl_Position.w);
      }`,
    fragmentSource: `
      precision highp float;
      varying vec4 color;
      void main() { gl_FragColor = color; }`,
  }, {
    attributes: ["position", "uv"],
    uniforms: ["worldViewProjection", "age"],
    needAlphaBlending: true,
  });
  material.onBindObservable.add(mesh => material.getEffect().setFloat("age", mesh!.metadata.age));
  const chip = VertexData.CreateIcoSphere({ subdivisions: 1, flat: true });
  const data = new VertexData();
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let i = 0; i < 42; i++) {
    const offset = positions.length / 3;
    const seed = Math.random();
    positions.push(...chip.positions!);
    for (const index of chip.indices!) indices.push(index + offset);
    for (let vertex = offset; vertex < positions.length / 3; vertex++) uvs.push(i, seed);
  }
  data.positions = positions;
  data.indices = indices;
  data.uvs = uvs;
  const mesh = new Mesh("ice-spray", scene);
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}
