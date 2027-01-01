import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { MapContext } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import type { Terrain } from "../../Terrain";
import { START, VOLCANO_POSITION } from "./Layout";

type SmokeSite = { x: number; y: number; z: number };

// Shared by the overcast sky and the edges of each rolling smoke puff.
const cloudNoise = `
  uniform sampler2D noiseMap;
  float billow(vec2 p) {
    mat2 turn = mat2(1.63, 1.28, -1.28, 1.63);
    p += texture2D(noiseMap, p * .004).rg * .7;
    float cloud = 0.;
    float amplitude = .46;
    for (int i = 0; i < 5; ++i) {
      cloud += amplitude * texture2D(noiseMap, p / 128.).r;
      p = turn * p;
      amplitude *= .56;
    }
    return cloud;
  }`;

function createSky(scene: Scene, noise: RawTexture) {
  const dome = MeshBuilder.CreateSphere("ash-clouds", {
    diameter: 78000, segments: 24, sideOrientation: Mesh.BACKSIDE,
  }, scene);
  dome.infiniteDistance = true;
  dome.alwaysSelectAsActiveMesh = true;
  dome.applyFog = false;
  dome.isPickable = false;
  const sky = new ShaderMaterial("ash-daylight", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = worldViewProjection * vec4(position, 1.);
      }`,
    fragmentSource: `
      precision highp float;
      varying vec3 ray;
      uniform vec3 horizon, sun;
      uniform float time;
      ${cloudNoise}
      void main() {
        vec3 dir = normalize(ray);
        float h = max(0., dir.y);
        vec2 p = dir.xz * 2.5 / (.24 + h) - vec2(.024, -.014) * time;
        float density = billow(p);
        float bank = billow(p * .54 + vec2(19., time * .009));
        float cover = smoothstep(.26, .78, .66 * density + .34 * bank);
        float angle = distance(dir, sun);
        float light = exp(-5. * angle);
        vec3 clouds = mix(vec3(.81, .80, .79), vec3(.22, .215, .24), cover);
        clouds += vec3(.4, .36, .29) * light * (1. - .42 * cover);
        vec3 color = mix(horizon, clouds, smoothstep(.0, .165, h));
        float disk = 1. - smoothstep(.016, .019, angle);
        color = mix(color, vec3(1., .97, .92), disk * (.98 - .22 * cover));
        gl_FragColor = vec4(color, 1.);
      }`,
  }, { attributes: ["position"], uniforms: ["worldViewProjection", "time", "horizon", "sun"], samplers: ["noiseMap"] });
  const yaw = START.yaw - .32;
  sky.setVector3("sun", new Vector3(Math.sin(yaw), .135, Math.cos(yaw)).normalize());
  sky.setTexture("noiseMap", noise);
  sky.disableDepthWrite = true;
  dome.material = sky;
  return sky;
}

// All the plumes and drifting ash share a single draw. Each particle has a
// stable seed and time offset, so even distant fires are active at first sight.
function createAirborneAsh(scene: Scene, noise: RawTexture, sites: SmokeSite[], crater: SmokeSite) {
  const mesh = new Mesh("windblown-ash", scene);
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isPickable = false;
  const random = createRandom(13027);
  const positions: number[] = [], uvs: number[] = [], phases: number[] = [], indices: number[] = [];
  function quad(origin: SmokeSite, height: number, phase: number) {
    const base = positions.length / 3;
    for (let k = 0; k < 4; k++) {
      positions.push(origin.x, origin.y, origin.z);
      phases.push(height, phase);
    }
    uvs.push(-1, -1, 1, -1, 1, 1, -1, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  function plume(origin: SmokeSite, height: number, count: number) {
    const phase = random();
    for (let i = 0; i < count; i++) quad(origin, height, (phase + i / count) % 1);
  }
  plume(crater, 3300, 36);
  for (const site of sites) {
    const nearby = Math.hypot(site.x - START.x, site.z - START.z) < 500;
    plume(site, nearby ? 140 : 450 + 310 * random(), 22);
  }
  for (let i = 0; i < 3000; i++) quad({ x: random(), y: random(), z: random() }, 0, random());
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.uvs = uvs;
  data.uvs2 = phases;
  data.applyToMesh(mesh);
  const ash = new ShaderMaterial("airborne-ash", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv, uv2;
      uniform mat4 view, projection;
      uniform vec3 eye, horizon;
      uniform float time, fogEnd;
      varying vec4 tint;
      varying vec2 corner;
      varying float height, phase;
      void main() {
        height = uv2.x;
        phase = uv2.y;
        vec3 center;
        vec2 size;
        float angle;
        if (height > 0.) {
          bool crater = height > 1000.;
          float age = fract(phase + time * (crater ? .044 : .086));
          float seed = 279. * phase;
          float radius = height * (crater ? .049 + .38 * age : .025 + .23 * age);
          vec2 jitter = vec2(sin(seed + age * 9.), cos(seed)) * radius * .32;
          vec2 wind = vec2(.74, -.42) * age * age * height;
          center = position + vec3(wind.x + jitter.x, height * age, wind.y + jitter.y);
          float d = distance(center, eye);
          float fog = clamp(d / fogEnd, 0., 1.);
          float alpha = .80 * smoothstep(.0, .055, age) * (1. - smoothstep(.48, 1., age));
          vec3 soot = vec3(.065, .06, .073);
          if (crater) {
            // Firelight catches the underside of the erupting plume.
            soot += vec3(1., .27, .036) * (1. - smoothstep(.018, .18, age));
            alpha *= smoothstep(.55, .94, distance(eye.xz, position.xz) / fogEnd);
            fog *= .28;
          } else {
            alpha *= 1. - smoothstep(.58, 1., fog);
          }
          alpha *= smoothstep(radius, radius * 3. + 55., d);
          tint = vec4(mix(soot, horizon, fog * .85), alpha);
          size = vec2(radius * (1. + .16 * cos(seed)), radius);
          angle = seed + 2.5 * age;
        } else {
          // Wrap drifting flecks in world space as the camera moves.
          float t = time * (.6 + position.z);
          vec3 drift = vec3(20.*t + 4.*sin(t + phase*7.), -14.*t, -11.*t + 2.*cos(t));
          vec3 offset = mod(position * 570. + drift - eye, 570.) - 285.;
          center = eye + offset;
          float d = length(offset);
          float alpha = smoothstep(18., 66., d) * (1. - smoothstep(190., 283., d));
          vec3 color = mix(vec3(.16), vec3(.92, .9, .87), position.y);
          tint = vec4(color, alpha * .79);
          size = vec2(.77, .37) * (.37 + phase);
          angle = 6.28 * phase + 1.25 * sin(2.5 * t);
        }
        corner = uv;
        vec4 p = view * vec4(center, 1.);
        float c = cos(angle), s = sin(angle);
        p.xy += mat2(c, s, -s, c) * (uv * size) * step(.001, tint.a);
        gl_Position = projection * p;
      }`,
    fragmentSource: `
      precision highp float;
      varying vec4 tint;
      varying vec2 corner;
      varying float height, phase;
      ${cloudNoise}
      void main() {
        float r = length(corner);
        if (height > 0.) {
          float density = billow(2.4 * corner + phase * 45.);
          float edge = r + (.5 - density) * .9;
          float opacity = (1. - smoothstep(.26, .94, edge)) * (1. - smoothstep(.84, 1., r));
          gl_FragColor = vec4(tint.rgb + .17 * density, tint.a * opacity);
        } else {
          gl_FragColor = vec4(tint.rgb, tint.a * (1. - smoothstep(.38, 1., r)));
        }
      }`,
  }, {
    attributes: ["position", "uv", "uv2"], samplers: ["noiseMap"],
    uniforms: ["view", "projection", "eye", "horizon", "fogEnd", "time"], needAlphaBlending: true,
  });
  ash.setTexture("noiseMap", noise);
  ash.backFaceCulling = false;
  ash.disableDepthWrite = true;
  mesh.material = ash;
  return ash;
}

export function createAtmosphere({ scene, camera }: MapContext, terrain: Terrain, smokeSites: SmokeSite[]) {
  const random = createRandom(23924);
  const pixels = Uint8Array.from({ length: 128 * 128 * 4 }, () => random() * 256);
  const noise = RawTexture.CreateRGBATexture(pixels, 128, 128, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  noise.wrapU = noise.wrapV = Texture.WRAP_ADDRESSMODE;
  const sky = createSky(scene, noise);
  const { x, z } = VOLCANO_POSITION;
  const emitter = scene.getParticleSystemById("continuous-volcanic-ash")?.emitter;
  const crater = emitter instanceof Vector3 ? emitter : new Vector3(x, terrain.getHeightAt(x, z) + 2450, z);
  const ash = createAirborneAsh(scene, noise, smokeSites, crater);
  let time = 0;
  return (dt: number) => {
    time += dt;
    sky.setFloat("time", time);
    sky.setColor3("horizon", scene.fogColor);
    ash.setFloat("time", time);
    ash.setColor3("horizon", scene.fogColor);
    ash.setFloat("fogEnd", scene.fogEnd);
    ash.setVector3("eye", camera.position);
  };
}
