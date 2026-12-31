import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Scene } from "@babylonjs/core/scene";
import { gameAudio } from "../../GameAudio";
import { createWarningGround, fitWarning } from "../../GroundWarning";
import type { Player } from "../../Player";
import type { TerrainSurface } from "../../Terrain";

const WARNING = 2.5;
const BURN = 1.1;
const FADE = 0.45;
const MAX_RADIUS = 70;
const SCATTERED = 6;

interface Beam {
  column: Mesh;
  warning: Mesh;
  landing: Vector3;
  age: number;
  radius: number;
  blocked: boolean;
  hit: boolean;
}

export class Sunbeams {
  private readonly beams: Beam[] = [];
  private readonly camera: ArcRotateCamera;
  private readonly terrain: TerrainSurface;

  constructor(scene: Scene, camera: ArcRotateCamera, terrain: TerrainSurface) {
    this.camera = camera;
    this.terrain = terrain;
    const rays = createRays(scene, camera);
    const ring = createRing(scene);
    for (let i = 0; i <= SCATTERED; i++) {
      const column = MeshBuilder.CreatePlane("sunbeam", { size: 2 }, scene);
      column.isPickable = false;
      column.alwaysSelectAsActiveMesh = true;
      column.material = rays;
      const warning = createWarningGround(scene, ring, MAX_RADIUS);
      column.metadata = warning.metadata = { age: 0 };
      column.setEnabled(false);
      warning.setEnabled(false);
      this.beams.push({
        column, warning, landing: Vector3.Zero(), radius: MAX_RADIUS,
        age: i === 0 ? BURN + FADE : Infinity, blocked: false, hit: false,
      });
    }
  }

  update(dt: number, player: Player): void {
    const position = player.mesh.position;
    for (const [i, beam] of this.beams.entries()) {
      const previousAge = beam.age;
      beam.age += dt;
      const cooldown = i === 0 ? 3.6 : 0.55;
      if (beam.age >= BURN + FADE + cooldown) this.aim(beam, i, position);
      const { column, warning, age, landing, radius } = beam;
      if (age >= BURN + FADE) {
        column.setEnabled(false);
        warning.setEnabled(false);
        continue;
      }
      column.metadata.age = age;
      column.rotation.y = Math.atan2(this.camera.position.x - landing.x, this.camera.position.z - landing.z);
      if (age < 0 || age >= BURN || beam.blocked) continue;
      if (previousAge < 0) gameAudio.play("meteorImpact", landing);
      if (!beam.hit && Math.hypot(position.x - landing.x, position.z - landing.z) <= radius
        && Math.abs(position.y - landing.y) <= radius
        && !this.terrain.isUnderMeteorShelter(position.x, position.z)) {
        beam.hit = true;
        player.takeDamage(1);
      }
    }
  }

  private aim(beam: Beam, index: number, position: Vector3): void {
    const { column, warning, landing } = beam;
    landing.copyFrom(position);
    if (index !== 0) {
      // Keep a few distant shafts in view while a closer one cuts across the player's path.
      const angle = this.camera.alpha + (Math.random() - 0.5) * (index <= 4 ? 1.36 : 2 * Math.PI);
      const distance = index === 1 ? 220 + Math.random() * 170 : 490 + Math.random() * 1150;
      const dx = Math.cos(angle) * distance, dz = Math.sin(angle) * distance;
      const { minX, minZ, maxX, maxZ } = this.terrain.playableBounds;
      landing.x += position.x - dx < minX || position.x - dx > maxX ? dx : -dx;
      landing.z += position.z - dz < minZ || position.z - dz > maxZ ? dz : -dz;
    }
    const floor = this.terrain.getHeightAt(landing.x, landing.z);
    const impact = this.terrain.getMeteorImpactHeightAt(landing.x, landing.z);
    beam.blocked = impact > floor + 1;
    landing.y = Math.max(0, impact);
    beam.age = beam.age === Infinity ? -WARNING + (index - 1) * (WARNING + BURN) / SCATTERED : -WARNING;
    beam.hit = false;
    beam.radius = MAX_RADIUS * (0.77 + Math.random() * 0.23);
    column.position.copyFrom(landing);
    column.scaling.setAll(beam.radius);
    column.setEnabled(true);
    warning.setEnabled(!beam.blocked);
    if (!beam.blocked) fitWarning(warning, landing, beam.radius, this.terrain, 0);
  }
}

function createRays(scene: Scene, camera: ArcRotateCamera): ShaderMaterial {
  const material = new ShaderMaterial("sun-shaft", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      uniform mat4 world;
      uniform mat4 viewProjection;
      uniform float targetDistance;
      varying float depth;
      varying vec2 offset;
      void main() {
        float h = mix(-.42, 72., position.y * .5 + .5);
        float x = position.x * (1.6 + .038 * h);
        vec4 p = world * vec4(x,h,0.,1.);
        p.xz += vec2(.105,.06) * (p.y - world[3].y);
        offset = vec2(position.x, h);
        gl_Position = viewProjection * p;
        depth = gl_Position.w - targetDistance;
      }`,
    fragmentSource: `
      precision highp float;
      varying vec2 offset;
      varying float depth;
      uniform float age;
      void main() {
        float x = offset.x, h = offset.y;
        float charge = smoothstep(-${WARNING},0.,age);
        float flash = 1. - smoothstep(.0,.29,abs(age));
        float fade = 1. - smoothstep(${BURN},${BURN + FADE},age);
        float power = smoothstep(-.14,.03,age) * fade;
        float edge = abs(x) / (.53 + .47 * power + .26 * flash);
        float core = exp(-edge * edge * 22.);
        float glow = exp(-edge * edge * 4.4);
        float streak = pow(.5 + .5 * sin(97. * x + sin(x * 52. + age * 2.) + h * .13 + age * 7.), 6.);
        float base = exp(-abs(h) * 2.9) * power;
        float intensity = (.12 + charge * .18 + power * .67) * (glow + core + .39 * streak * glow);
        intensity += (flash * .52 + base) * (1. - smoothstep(.18, .93, abs(x)));
        vec3 color = mix(vec3(1.,.57,.045),vec3(1.,1.,.84),clamp(.21 + core + flash + base,0.,1.));
        // Keep the dinosaur visible through the foot of a nearby column.
        float visibility = mix(.32, 1., max(smoothstep(0.,115.,depth), smoothstep(.45,1.8,h)));
        float opacity = min(.98, intensity) * smoothstep(-.42,.0,h) * fade * visibility;
        gl_FragColor = vec4(color,opacity);
      }`,
  }, { attributes: ["position"], uniforms: ["world", "viewProjection", "targetDistance", "age"], needAlphaBlending: true });
  material.backFaceCulling = false;
  material.onBindObservable.add(mesh => {
    material.getEffect().setFloat("age", mesh!.metadata.age);
    material.getEffect().setFloat("targetDistance", camera.radius);
  });
  return material;
}

function createRing(scene: Scene): ShaderMaterial {
  const material = new ShaderMaterial("sun-warning", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec3 offset;
      void main() {
        offset = position;
        gl_Position = worldViewProjection * vec4(position,1.);
      }`,
    fragmentSource: `
      precision highp float;
      varying vec3 offset;
      uniform float age;
      void main() {
        float r = length(offset.xz);
        if (r > 1. || abs(offset.y) > 1.) discard;
        float spokes = pow(.5 + .5 * cos(16. * atan(offset.z,offset.x) - age * 2.), 4.);
        float rim = smoothstep(.91 - .14 * spokes, .96 - .14 * spokes,r);
        float countdown = 1. - smoothstep(.012,.045,abs(r + age / ${WARNING}));
        float pulse = .5 + .5 * sin(age * 13.);
        vec3 amber = mix(vec3(.97,.17,.015),vec3(1.,.81,.17),countdown);
        float burn = smoothstep(-.08,.03,age);
        vec3 color = mix(amber,vec3(1.,.93,.4),burn * (1. - r * .77));
        float opacity = max(rim, .24 + .14 * pulse + .45 * countdown + .45 * burn);
        gl_FragColor = vec4(color,opacity * (1. - smoothstep(${BURN},${BURN + FADE},age)));
      }`,
  }, { attributes: ["position"], uniforms: ["worldViewProjection", "age"], needAlphaBlending: true });
  material.zOffset = -1;
  material.zOffsetUnits = -2;
  material.onBindObservable.add(mesh => material.getEffect().setFloat("age", mesh!.metadata.age));
  return material;
}
