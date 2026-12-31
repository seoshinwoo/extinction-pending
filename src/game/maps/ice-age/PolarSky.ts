import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { createRandom } from "../../MapLayout";
import type { TerrainSurface } from "../../Terrain";

export function createPolarSky(scene: Scene, camera: ArcRotateCamera, terrain: TerrainSurface): void {
  const sky = MeshBuilder.CreateSphere("polar-sky", {
    diameter: 80000, segments: 24, sideOrientation: Mesh.BACKSIDE,
  }, scene);
  sky.infiniteDistance = true;
  sky.isPickable = false;
  sky.applyFog = false;
  sky.alwaysSelectAsActiveMesh = true;
  const skyMaterial = new ShaderMaterial("aurora", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = worldViewProjection * vec4(position, 1.);
      }`,
    fragmentSource: `
      precision highp float;
      uniform vec3 horizon;
      uniform float time;
      varying vec3 direction;

      float curtain(float h, float wave) {
        float altitude = h - wave;
        return smoothstep(-.025, .014, altitude) * exp(-max(0., altitude) * 13.);
      }

      void main() {
        vec3 dir = normalize(direction);
        float h = max(dir.y, 0.);
        vec3 color = mix(vec3(.055,.14,.32), horizon, exp(-7. * h));
        float a = atan(dir.x,dir.z);
        float wave = .145 + .045 * sin(5. * a + time * .12) + .027 * cos(11. * a - time * .15);
        float beams = .75 + .12 * sin(178. * a + time) + .11 * cos(311. * a);
        color += vec3(.02,.58,.38) * curtain(h,wave) * beams;
        color += vec3(.18,.23,.42) * curtain(h,wave * 1.3 + .04);
        float moon = distance(dir, normalize(vec3(.075, .15, 1.)));
        color += vec3(.46,.41,.32) * exp(-16. * moon) + vec3(.8) * (1. - smoothstep(.022,.024,moon));
        gl_FragColor = vec4(color, 1.);
      }`,
  }, { attributes: ["position"], uniforms: ["worldViewProjection", "time", "horizon"] });
  skyMaterial.setColor3("horizon", scene.fogColor);
  skyMaterial.disableDepthWrite = true;
  sky.material = skyMaterial;

  const snow = createSnow(scene);
  let elapsed = 0;
  scene.onBeforeRenderObservable.add(() => {
    elapsed += Math.min(0.1, scene.getEngine().getDeltaTime() / 1000);
    skyMaterial.setFloat("time", elapsed);
    snow.setFloat("time", elapsed);
    snow.setVector3("eye", camera.position);
    const target = camera.getTarget();
    const sheltered = terrain.isUnderMeteorShelter(target.x, target.z);
    snow.setFloat("shelterDepth", sheltered ? camera.position.subtract(target).length() + 100 : 0);
  });
}

// Wrap a world-space field around the eye. Each flake keeps its own speed,
// sway and size even as the player turns, zooms, or teleports.
function createSnow(scene: Scene): ShaderMaterial {
  const mesh = new Mesh("snowfall", scene);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  const data = new VertexData();
  const random = createRandom(8711);
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let i = 0; i < 6400; i++) {
    const x = random(), y = random(), z = random();
    for (let k = 0; k < 4; k++) positions.push(x, y, z);
    const base = i * 4;
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    uvs.push(-1, -1, 1, -1, 1, 1, -1, 1);
  }
  data.positions = positions;
  data.uvs = uvs;
  data.indices = indices;
  data.applyToMesh(mesh);
  const material = new ShaderMaterial("snowfall", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 view;
      uniform mat4 projection;
      uniform vec3 eye;
      uniform float shelterDepth;
      uniform float time;
      varying float opacity;
      varying vec2 corner;
      void main() {
        float t = time * (.65 + .65 * position.z);
        vec3 drift = vec3(7. * t + 5. * sin(t + position.y * 9.), -24. * t, 2.5 * cos(t + position.x * 6.));
        float span = fract(position.y * 271.) < .28 ? 380. : 990.;
        vec3 offset = mod(position * span + drift - eye, span) - span * .5;
        float dist = length(offset);
        opacity = smoothstep(13., 48., dist) * (1. - smoothstep(.34, .5, dist / span));
        opacity *= smoothstep(shelterDepth, shelterDepth + 12., dist);
        vec4 center = view * vec4(eye + offset, 1.);
        float radius = (.19 + .58 * position.x) * (1. + dist * .002);
        center.xy += uv * radius;
        corner = uv;
        gl_Position = projection * center;
      }`,
    fragmentSource: `
      precision highp float;
      varying float opacity;
      varying vec2 corner;
      void main() {
        float edge = 1. - smoothstep(.35,1.,length(corner));
        gl_FragColor = vec4(.96,.99,1.,opacity * edge * .93);
      }`,
  }, { attributes: ["position", "uv"], uniforms: ["view", "projection", "eye", "time", "shelterDepth"], needAlphaBlending: true });
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  mesh.material = material;
  return material;
}
