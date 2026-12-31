import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Constants } from "@babylonjs/core/Engines/constants";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { createWarningGround, fitWarning } from "../../GroundWarning";
import type { MapContext } from "../../MapDefinition";
import { smoothstep } from "../../MapLayout";
import type { Player } from "../../Player";
import type { TerrainSurface } from "../../Terrain";
import { onLog } from "./JungleLayout";

const WARNING = 2.5;
const GLOW = 0.65;
const RADIUS = 68;
const PERIOD = 8;

interface Strike {
  age: number; // Relative to impact. The target is locked when the warning starts.
  target: "near" | "far" | "player";
  landing: Vector3;
  roof: boolean;
  warning: Mesh;
  logWarning?: Mesh;
}

export class Lightning {
  private readonly camera: MapContext["camera"];
  private readonly terrain: TerrainSurface;
  private readonly thunder: (landing: Vector3) => void;
  private readonly strikes: Strike[] = [];
  private readonly bolt: Mesh;
  private readonly light: PointLight;

  constructor({ scene, camera }: MapContext, terrain: TerrainSurface, thunder: (landing: Vector3) => void) {
    this.camera = camera;
    this.terrain = terrain;
    this.thunder = thunder;
    // Overlapping warnings, but only one discharge at a time.
    const ring = createRing(scene);
    for (const [time, target] of [[2.5, "far"], [4, "near"], [6, "player"], [8, "far"]] as const) {
      const warning = createWarningGround(scene, ring, RADIUS);
      warning.metadata = { age: 0 };
      warning.setEnabled(false);
      this.strikes.push({ age: -time, target, landing: Vector3.Zero(), roof: false, warning });
    }
    this.bolt = createBolt(scene);
    this.light = new PointLight("lightning-flash", Vector3.Zero(), scene);
    this.light.diffuse.set(0.47, 0.78, 1);
    this.light.specular.copyFrom(this.light.diffuse);
    this.light.range = 300;
    this.light.intensity = 0;
  }

  update(dt: number, player: Player): void {
    const position = player.mesh.position;
    for (const strike of this.strikes) {
      const previous = strike.age;
      strike.age += dt;
      const { age, landing, warning } = strike;
      if (age <= -WARNING) continue;
      if (previous <= -WARNING) this.aim(strike, position);
      warning.metadata.age = age;
      if (age < 0) continue;
      if (previous < 0) {
        const distance = Math.hypot(position.x - landing.x, position.z - landing.z);
        this.thunder(landing);
        this.bolt.position.copyFrom(landing);
        this.bolt.rotation.y = Math.random() * Math.PI * 2;
        this.bolt.setEnabled(true);
        this.light.position.copyFrom(landing);
        this.light.position.y += 52;
        if (!strike.roof && distance <= RADIUS && !this.terrain.isUnderMeteorShelter(position.x, position.z)) {
          player.takeDamage(1);
        }
      }
      this.bolt.metadata.age = age;
      this.light.intensity = 1.4 * (1 - smoothstep(0, GLOW, age));
      if (age >= GLOW) {
        this.bolt.setEnabled(false);
        warning.setEnabled(false);
        strike.logWarning?.setEnabled(false);
        strike.age -= PERIOD;
      }
    }
  }

  private aim(strike: Strike, position: Vector3): void {
    const { landing, warning, target } = strike;
    landing.copyFrom(position);
    if (target !== "player") {
      const near = target === "near";
      const angle = this.camera.alpha + (Math.random() < 0.5 ? -1 : 1)
        * (near ? 0.4 + Math.random() * 0.18 : Math.random() * 0.53);
      const distance = near ? 185 + Math.random() * 130 : 490 + Math.random() * 520;
      const dx = Math.cos(angle) * distance, dz = Math.sin(angle) * distance;
      const { minX, maxX, minZ, maxZ } = this.terrain.playableBounds;
      landing.x += position.x - dx < minX || position.x - dx > maxX ? dx : -dx;
      landing.z += position.z - dz < minZ || position.z - dz > maxZ ? dz : -dz;
    }
    const { x, z } = landing;
    landing.y = Math.max(0, this.terrain.getMeteorImpactHeightAt(x, z));
    strike.roof = landing.y > Math.max(0, this.terrain.getHeightAt(x, z)) + 1;
    if (strike.roof) return;
    if (onLog(x, z, RADIUS)) {
      fitLogWarning(strike, this.terrain);
    } else {
      fitWarning(warning, landing, RADIUS, this.terrain, 0);
      warning.setEnabled(true);
    }
  }
}

// A log is barely wider than one terrain cell. Sample its curved deck and
// the drop to the water separately so a warning stays visible on the crossing.
function fitLogWarning(strike: Strike, terrain: TerrainSurface): void {
  const { landing, warning } = strike;
  if (!strike.logWarning) {
    const mesh = MeshBuilder.CreateGround("log-warning", {
      width: 2, height: 2, subdivisions: 40, updatable: true,
    }, warning.getScene());
    mesh.isPickable = false;
    mesh.material = warning.material;
    mesh.metadata = warning.metadata;
    mesh.scaling.setAll(RADIUS);
    strike.logWarning = mesh;
  }
  const mesh = strike.logWarning;
  mesh.position.copyFrom(landing);
  const points = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  for (let i = 0; i < points.length; i += 3) {
    const height = terrain.getHeightAt(landing.x + points[i] * RADIUS, landing.z + points[i + 2] * RADIUS);
    points[i + 1] = (Math.max(0, height) - landing.y) / RADIUS;
  }
  mesh.updateVerticesData(VertexBuffer.PositionKind, points, true);
  mesh.setEnabled(true);
}

function createRing(scene: Scene): ShaderMaterial {
  const material = new ShaderMaterial("lightning-warning", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec2 offset;
      void main() {
        offset = position.xz;
        vec3 lifted = position + vec3(0., ${0.65 / RADIUS}, 0.);
        gl_Position = worldViewProjection * vec4(lifted, 1.);
      }`,
    fragmentSource: `
      precision highp float;
      varying vec2 offset;
      uniform float age;
      void main() {
        float r = length(offset);
        if (r > 1.) discard;
        if (age < 0.) {
          float remaining = -age / ${WARNING};
          float edge = smoothstep(.92,.98,r);
          float timer = 1. - smoothstep(.01,.047,abs(r - remaining));
          float angle = atan(offset.y, offset.x);
          float arc = .86 + .022 * sin(angle * 21. + age * 9.) + .015 * cos(angle * 34.);
          float spark = 1. - smoothstep(.003,.022,abs(r - arc));
          vec3 color = mix(vec3(.98,.13,.04), vec3(1.,.61,.03), edge);
          color = mix(color, vec3(.65,.95,1.), max(spark, timer));
          float alpha = max(edge, .36 - .19 * remaining + .64 * max(spark, timer));
          gl_FragColor = vec4(color, alpha);
        } else {
          float t = age / ${GLOW};
          float wave = 1. - smoothstep(.01,.18,abs(r - sqrt(t)));
          gl_FragColor = vec4(.38 + .57 * wave,.84,1.,max(wave, .7 - .65 * r) * (1. - t));
        }
      }`,
  }, { attributes: ["position"], uniforms: ["worldViewProjection", "age"], needAlphaBlending: true });
  material.zOffset = -1;
  material.zOffsetUnits = -2;
  material.onBindObservable.add(mesh => material.getEffect().setFloat("age", mesh!.metadata.age));
  return material;
}

function createBolt(scene: Scene): Mesh {
  // Displace midpoints at successive scales, then branch from actual nodes of
  // the channel. All forks and their blue halos render in one additive pass.
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  function channel(start: Vector3, end: Vector3, depth: number, power: number): Vector3[] {
    const path = [start];
    function split(a: Vector3, b: Vector3, steps: number) {
      if (!steps) {
        path.push(b);
        return;
      }
      const mid = Vector3.Center(a, b);
      // Keep the main channel near vertical just above the contact point.
      const spread = Math.abs(b.y - a.y) * (power === 1 && mid.y < 100 ? 0.24 : 0.6);
      mid.x += (Math.random() - 0.5) * spread;
      mid.z += (Math.random() - 0.5) * spread;
      split(a, mid, steps - 1);
      split(mid, b, steps - 1);
    }
    split(start, end, depth);
    path.forEach(({ x, y, z }, i) => {
      const strength = power === 1 ? 1 : power * (1 - i / (path.length - 1));
      const base = positions.length / 3;
      positions.push(x, y, z, x, y, z);
      uvs.push(-1, strength, 1, strength);
      if (i) indices.push(base - 2, base - 1, base, base, base - 1, base + 1);
    });
    return path;
  }
  const trunk = channel(Vector3.Zero(), new Vector3(120, 1400, -80), 8, 1);
  [5, 9, 15, 24, 36, 52, 70, 98, 124, 154, 192, 232].forEach((index, i) => {
    const from = trunk[index];
    const length = Math.min(290, from.y * 0.68);
    const angle = i * 2.4;
    const tip = from.add(new Vector3(Math.cos(angle) * length, -length, Math.sin(angle) * length));
    const fork = channel(from, tip, 4, 0.73);
    channel(fork[7], tip.add(new Vector3(-length * 0.4, length * 0.1, length * 0.36)), 3, 0.41);
  });
  const mesh = new Mesh("lightning", scene);
  const data = new VertexData();
  data.positions = positions;
  data.uvs = uvs;
  data.indices = indices;
  data.applyToMesh(mesh);
  const material = new ShaderMaterial("lightning", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 worldView;
      uniform mat4 projection;
      varying vec2 stroke;
      void main() {
        vec4 p = worldView * vec4(position,1.);
        p.x += uv.x * (23. + .014 * p.z) * max(.22, uv.y);
        stroke = uv;
        gl_Position = projection * p;
      }`,
    fragmentSource: `
      precision highp float;
      varying vec2 stroke;
      uniform float age;
      void main() {
        float x = abs(stroke.x);
        float core = 1. - smoothstep(.02,.1,x);
        float glow = exp(-x*x*7.);
        float fade = 1. - smoothstep(.04,${GLOW},age * (2. - stroke.y));
        vec3 color = mix(vec3(.21,.52,1.),vec3(.98,1.,1.),core);
        gl_FragColor = vec4(color, max(core, .6 * glow) * fade * stroke.y);
      }`,
  }, { attributes: ["position", "uv"], uniforms: ["worldView", "projection", "age"], needAlphaBlending: true });
  material.alphaMode = Constants.ALPHA_ADD;
  material.backFaceCulling = false;
  material.onBindObservable.add(() => material.getEffect().setFloat("age", mesh.metadata.age));
  mesh.material = material;
  mesh.metadata = { age: 0 };
  mesh.isPickable = false;
  mesh.setEnabled(false);
  return mesh;
}
