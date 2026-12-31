import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Scene } from "@babylonjs/core/scene";
import type { TerrainSurface } from "../../Terrain";
import { OASIS } from "./DesertLayout";

export function createSkyAndWater(scene: Scene, camera: ArcRotateCamera, terrain: TerrainSurface): void {
  const sky = MeshBuilder.CreateSphere("desert-sky", {
    diameter: 80000, segments: 24, sideOrientation: Mesh.BACKSIDE,
  }, scene);
  sky.infiniteDistance = true;
  sky.isPickable = false;
  sky.applyFog = false;
  sky.alwaysSelectAsActiveMesh = true;
  const sun = new ShaderMaterial("high-sun", scene, {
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
      varying vec3 direction;
      uniform vec3 horizon;
      void main() {
        vec3 dir = normalize(direction);
        float h = max(0., dir.y);
        vec3 color = mix(horizon, vec3(.17,.58,.89), smoothstep(-.035, .24, h));
        color = mix(color, vec3(.035,.27,.64), smoothstep(.24,.93,h));
        vec3 delta = dir - normalize(vec3(.235,.172,1.));
        float d = length(delta);
        float a = atan(delta.y, delta.x);
        float streak = pow(.5 + .5 * cos(17. * a + sin(31. * a)), 3.);
        color += vec3(1.,.77,.36) * (exp(-7. * d) * .65 + streak * .39 * exp(-11. * d));
        color = mix(color, vec3(1.,1.,.85), 1. - smoothstep(.039,.044,d));
        gl_FragColor = vec4(color, 1.);
      }`,
  }, { attributes: ["position"], uniforms: ["worldViewProjection", "horizon"] });
  sun.setColor3("horizon", scene.fogColor);
  sun.disableDepthWrite = true;
  sky.material = sun;

  // Match the sand grid so the water's depth and foam agree with the submerged triangles.
  const lake = MeshBuilder.CreateGround("oasis", { width: 1350, height: 1350, subdivisions: 36 }, scene);
  lake.position.set(OASIS.x, 0, OASIS.z);
  lake.isPickable = false;
  const points = lake.getVerticesData(VertexBuffer.PositionKind)!;
  const depths = new Float32Array(points.length / 3);
  for (let i = 0; i < depths.length; i++) {
    depths[i] = -terrain.getHeightAt(points[i * 3] + OASIS.x, points[i * 3 + 2] + OASIS.z);
  }
  lake.setVerticesData("depth", depths, false, 1);
  const water = new ShaderMaterial("oasis-water", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute float depth;
      uniform mat4 world;
      uniform mat4 worldViewProjection;
      varying vec3 point;
      varying float level;
      void main() {
        point = (world * vec4(position, 1.)).xyz;
        level = depth;
        gl_Position = worldViewProjection * vec4(position, 1.);
      }`,
    fragmentSource: `
      precision highp float;
      uniform float time;
      uniform vec3 eye;
      uniform vec3 horizon;
      varying vec3 point;
      varying float level;
      void main() {
        vec2 p = point.xz;
        vec3 view = normalize(eye - point);
        float t = time * 1.5;
        float chop = sin(.13*p.x + .21*p.y + t) + sin(.15*p.y - .05*p.x - t);
        float wave = sin(p.y * .58 + chop + t);
        float glint = smoothstep(1.55, 1.94, wave + sin(p.x * .22 - p.y * .7 + chop + t));
        vec3 color = mix(vec3(.32,.91,.77), vec3(.015,.57,.68), smoothstep(0.,5.,level));
        color += vec3(.04,.055,.04) * chop;
        color += vec3(.09,.16,.17) * pow(1. - abs(view.y), 4.);
        color += vec3(.82,.92,.9) * glint * smoothstep(-.5,1.4,chop);
        float foam = 1. - smoothstep(.05,.21,abs(level - .29 + chop * .12));
        color = mix(color, vec3(.85,1.,.91), .81 * foam);
        float fog = smoothstep(330., 4200., distance(eye,point));
        gl_FragColor = vec4(mix(color,horizon,fog),1.);
      }`,
  }, {
    attributes: ["position", "depth"],
    uniforms: ["world", "worldViewProjection", "eye", "time", "horizon"],
  });
  water.setColor3("horizon", scene.fogColor);
  lake.material = water;
  let time = 0;
  scene.onBeforeRenderObservable.add(() => {
    time += Math.min(0.1, scene.getEngine().getDeltaTime() / 1000);
    water.setFloat("time", time);
    water.setVector3("eye", camera.position);
  });
}
