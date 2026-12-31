import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { MapContext } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import { CAP_RADIUS, MUSHROOMS, TEMPLE } from "./JungleLayout";
import { TEMPLE_WALL } from "./Temple";

function stormClouds(scene: Scene): ShaderMaterial {
  const sky = MeshBuilder.CreateSphere("monsoon-sky", {
    diameter: 78000, segments: 24, sideOrientation: Mesh.BACKSIDE,
  }, scene);
  sky.infiniteDistance = true;
  sky.isPickable = false;
  sky.applyFog = false;
  sky.alwaysSelectAsActiveMesh = true;
  const material = new ShaderMaterial("storm-clouds", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = worldViewProjection * vec4(position,1.);
      }`,
    fragmentSource: `
      precision highp float;
      varying vec3 ray;
      uniform vec3 horizon;
      uniform float time;
      float hash(vec2 p) {
        vec3 v = fract(p.xyx * vec3(.1031, .1030, .0973));
        v += dot(v, v.yzx + 33.33);
        return fract((v.x + v.y) * v.z);
      }
      float cloud(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main() {
        vec3 dir = normalize(ray);
        float h = max(dir.y,0.);
        vec2 p = 2.3 * dir.xz/(.15+h) + vec2(.024,.012)*time;
        float front = .59*cloud(p) + .28*cloud(2.32*p) + .13*cloud(6.6*p);
        vec3 sky = mix(vec3(.06,.14,.21),vec3(.47,.69,.72),smoothstep(.28,.79,front));
        gl_FragColor = vec4(mix(horizon,sky,smoothstep(0.,.35,h)),1.);
      }`,
  }, { attributes: ["position"], uniforms: ["worldViewProjection", "time", "horizon"] });
  material.setColor3("horizon", scene.fogColor);
  material.disableDepthWrite = true;
  sky.material = material;
  return material;
}

// A field of streaks wrapped around the eye. The motion stays in world space
// when rotating the camera, so the rain also falls across distant openings.
function rainField(scene: Scene): ShaderMaterial {
  const mesh = new Mesh("monsoon-rain", scene);
  const random = createRandom(3163);
  const data = new VertexData();
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let i = 0; i < 8400; i++) {
    const x = random(), y = random(), z = random();
    for (let j = 0; j < 4; j++) positions.push(x, y, z);
    const base = i * 4;
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    uvs.push(-1, 0, 1, 0, 1, 1, -1, 1);
  }
  data.positions = positions;
  data.indices = indices;
  data.uvs = uvs;
  data.applyToMesh(mesh);
  const material = new ShaderMaterial("rain-streak", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 view, projection;
      uniform vec3 eye, cap;
      uniform float time;
      varying vec2 corner;
      varying float opacity;
      void main() {
        float span = position.y < .46 ? 490. : 1120.;
        float speed = 235. + 126. * position.z;
        vec3 wind = vec3(.13,-1.,-.04);
        vec3 offset = mod(position * vec3(1.,2.23,1.) * span + wind * speed * time - eye,span) - span * .5;
        vec3 p = eye + offset + wind * (uv.y - .5) * (8. + 9.*position.x);
        vec2 room = abs(p.xz - vec2(${TEMPLE.x}.,${TEMPLE.z}.));
        bool inside = max(room.x,room.y) < ${TEMPLE_WALL}. && p.y < ${TEMPLE.y + 130}.;
        bool covered = distance(p.xz,cap.xz) < ${CAP_RADIUS}. && p.y < cap.y + 85.;
        float d = length(offset);
        opacity = .46 * smoothstep(27.,80.,d) * (1.-smoothstep(.29,.5,d/span));
        if (inside || covered) opacity = 0.;
        vec4 center = view * vec4(p,1.);
        center.x += (.11 + d * .00055) * uv.x;
        corner = uv;
        gl_Position = projection * center;
      }`,
    fragmentSource: `
      precision highp float;
      varying vec2 corner;
      varying float opacity;
      void main() {
        gl_FragColor = vec4(.78,.94,1., opacity * (.24 + .76 * corner.y) * (1. - corner.x*corner.x));
      }`,
  }, { attributes: ["position", "uv"], uniforms: ["view", "projection", "eye", "cap", "time"], needAlphaBlending: true });
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.material = material;
  return material;
}

export function createMonsoon({ scene, camera }: MapContext): void {
  const sky = stormClouds(scene);
  const rain = rainField(scene);
  const roof = new Vector3();
  let elapsed = 0;
  scene.onBeforeRenderObservable.add(() => {
    elapsed += Math.min(0.1, scene.getEngine().getDeltaTime() / 1000);
    sky.setFloat("time", elapsed);
    rain.setFloat("time", elapsed);
    rain.setVector3("eye", camera.position);
    const target = camera.getTarget();
    const cap = MUSHROOMS.find(site => Math.abs(target.x - site.x) < 560 && Math.abs(target.z - site.z) < 560);
    rain.setVector3("cap", roof.set(cap?.x ?? -20000, cap?.y ?? 0, cap?.z ?? -20000));
  });
}
