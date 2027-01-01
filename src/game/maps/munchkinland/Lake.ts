import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Vector2, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { MapContext } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import { TERRAIN_GRID_STEP, type Terrain } from "../../Terrain";
import { CENTER, WATER } from "./Layout";

const OUT = new Vector2(Math.cos(2.2), Math.sin(2.2));
const IMPACT = OUT.scale(406);
const LIP = 26.8;

function surface(scene: Scene, terrain: Terrain): ShaderMaterial {
  // Match the terrain triangulation exactly so both shores get a thin foam line.
  const size = 30 * TERRAIN_GRID_STEP;
  const lake = MeshBuilder.CreateGround("island-lake", { width: size, height: size, subdivisions: 30 }, scene);
  lake.position.set(CENTER.x, WATER, CENTER.z);
  lake.isPickable = false;
  const vertices = lake.getVerticesData(VertexBuffer.PositionKind)!;
  const depths = new Float32Array(vertices.length / 3);
  for (let i = 0; i < depths.length; i++) {
    depths[i] = WATER - terrain.getHeightAt(CENTER.x + vertices[3 * i], CENTER.z + vertices[3 * i + 2]);
  }
  lake.setVerticesData("depth", depths, false, 1);
  const water = new ShaderMaterial(
    "blue-grotto",
    scene,
    {
      vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute float depth;
      uniform mat4 worldViewProjection;
      varying vec2 p;
      varying float level;
      void main() {
        p = position.xz;
        level = depth;
        gl_Position = worldViewProjection * vec4(position, 1.);
      }`,
      fragmentSource: `
      precision highp float;
      uniform float time;
      uniform vec3 eye;
      uniform vec2 impact;
      varying vec2 p;
      varying float level;

      // Elongate the reflected light toward the viewer, broken up by wavelets.
      float reflection(vec2 source, vec2 view, float width, float chop) {
        vec2 delta = p - source;
        float along = dot(delta, view);
        float across = dot(delta, vec2(-view.y, view.x)) + chop * 12.;
        return (1. - smoothstep(0., width, abs(across))) *
          smoothstep(-70., 10., along) * (1. - smoothstep(30., 450., along));
      }
      void main() {
        vec2 view = (eye.xz - p) / max(1., length(eye.xz - p));
        float t = time * 1.6;
        float chop = sin(.089*p.x + .144*p.y + t) + .65*sin(.121*p.y - .039*p.x - t);
        float wave = sin(.69*p.y + .08*p.x + chop + t) + sin(.13*p.x - .51*p.y + chop - t);
        float sparkle = smoothstep(1.57, 1.98, wave);
        float light = 1. - smoothstep(50., 410., length(p - vec2(100.,-110.)));
        vec3 deep = mix(vec3(.025,.153,.32), vec3(.02,.62,.71), light);
        vec3 color = mix(vec3(.30,.88,.80), deep, smoothstep(0., 6.6, level));
        color += (.026*chop + .017*wave) * vec3(.53,1.,1.);
        color += vec3(.04,.095,.14) * pow(1. - abs(normalize(eye - vec3(p.x,0.,p.y)).y), 3.);
        float sun = reflection(vec2(100.,-110.), view, 126., chop);
        float cascade = reflection(impact, view, 75., chop);
        color += (vec3(1.,.79,.35)*sun + vec3(.6,.88,1.)*cascade)
          * (.18 + .067*wave + .84*sparkle);
        color += vec3(.56,.95,1.) * sparkle * smoothstep(.5,1.52,chop) * .65;
        float foam = 1. - smoothstep(.06,.36,abs(level - .44 + .25*chop));
        float r = length(p - impact) + 1.4*chop;
        float ring = smoothstep(.85, .99, cos(.30*r - 3.1*t));
        float froth = (1. - smoothstep(18., 57., r + 5.*wave)) * .91;
        foam = max(.86*foam, froth + .64*ring*(1. - smoothstep(31., 128., r)));
        gl_FragColor = vec4(mix(color,vec3(.80,1.,.99), min(1.,foam)), 1.);
      }`,
    },
    {
      attributes: ["position", "depth"],
      uniforms: ["worldViewProjection", "eye", "time", "impact"],
    },
  );
  water.setVector2("impact", IMPACT);
  lake.material = water;
  return water;
}

function sheet(scene: Scene, material: ShaderMaterial, positions: number[], uvs: number[], indices: number[]): Mesh {
  const mesh = new Mesh(material.name, scene);
  mesh.alphaIndex = -3;
  const data = new VertexData();
  data.positions = positions;
  data.uvs = uvs;
  data.indices = indices;
  data.applyToMesh(mesh);
  material.backFaceCulling = false;
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}

function waterfall(scene: Scene): ShaderMaterial {
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  // Space rows by flight time, not height. The same UV speed accelerates
  // the streaks naturally as they curl over the lip and descend.
  for (const stream of [0, -1, 1]) {
    const columns = stream ? 3 : 16;
    for (let row = -1; row <= 28; row++) {
      const t = row < 0 ? -20 / 64 : row / 28;
      const drop = Math.max(0, t);
      const y = LIP + (WATER - LIP - 3) * drop * drop;
      const width = stream ? 4 + 2 * drop : 27.5 - 5 * Math.sin(4 * drop) + 3 * drop;
      for (let i = 0; i <= columns; i++) {
        const u = i / columns;
        const x = (2 * u - 1) * width + stream * (23 + drop * 19);
        const r = 470 - 64 * t + drop * (stream * 9 + 2.3 * Math.cos(15 * u + 5 * drop));
        const j = positions.length / 3,
          k = j - columns - 1;
        positions.push(OUT.x * r - OUT.y * x, y, OUT.y * r + OUT.x * x);
        uvs.push(u, t);
        if (row >= 0 && i) indices.push(k - 1, k, j, k - 1, j, j - 1);
      }
    }
  }
  const sheetMaterial = new ShaderMaterial(
    "silver-falls",
    scene,
    {
      vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 worldViewProjection;
      varying vec2 st;
      void main() {
        st = uv;
        gl_Position = worldViewProjection * vec4(position, 1.);
      }`,
      fragmentSource: `
      precision highp float;
      uniform float time;
      varying vec2 st;
      void main() {
        float f = st.y - time * .40;
        float u = st.x + .014 * sin(16.*f + 12.*st.x);
        float folds = .5 + .5*sin(33.*u + .45*sin(31.*f));
        float stream = sin(99.*u + 1.8*sin(20.*f + 7.*u)) + sin(138.*u + 42.*f);
        float white = smoothstep(.75,1.67,stream) + .27*smoothstep(.67,1.,folds);
        white += .52*(1. - smoothstep(.0,.19,abs(st.y))) + .42*smoothstep(.75,1.,st.y);
        vec3 color = mix(vec3(.23,.65,.88), vec3(.60,.89,1.), folds);
        color = mix(color, vec3(.97,1.,1.), min(1.,white));
        float edge = smoothstep(.0,.14, min(u,1.-u));
        float opacity = edge * min(.94, .41 + .30*folds + .51*white);
        gl_FragColor = vec4(color, opacity * smoothstep(2., 18., 1./gl_FragCoord.w));
      }`,
    },
    {
      attributes: ["position", "uv"],
      uniforms: ["worldViewProjection", "time"],
      needAlphaBlending: true,
    },
  );
  sheet(scene, sheetMaterial, positions, uvs, indices).position.set(CENTER.x, 0, CENTER.z);
  return sheetMaterial;
}

function spray(scene: Scene): ShaderMaterial {
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const random = createRandom(3765);
  for (let i = 0; i < 100; i++) {
    const a = random() * 2 * Math.PI,
      r = 25 + 38 * random();
    const y = i < 26 ? 28 + random() * 31 : 5 + random() * 20;
    const j = positions.length / 3;
    for (let k = 0; k < 4; k++) positions.push(r * Math.cos(a), y, r * Math.sin(a));
    uvs.push(-1, -1, 1, -1, 1, 1, -1, 1);
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
  }
  // One draw for drifting puffs and small ballistic droplets. Each quad's
  // stored position is the extent of its trajectory in lake coordinates.
  const mist = new ShaderMaterial(
    "waterfall-spray",
    scene,
    {
      vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 worldView;
      uniform mat4 projection;
      uniform float time;
      varying vec2 corner;
      varying vec2 fade;
      void main() {
        float cloud = step(27., position.y);
        float seed = fract(position.x * .14 + position.z * .35);
        float life = fract(seed + time * (1.1 - .81*cloud) * (.72 + .49*seed));
        float y = position.y * mix(4.*life*(1.-life), life, cloud);
        vec2 offset = position.xz * (.31 + .69*life);
        vec4 p = worldView * vec4(offset.x, y, offset.y, 1.);
        p.xy += uv * mix(.5 + seed, 14. + 24.*life, cloud);
        corner = uv;
        fade = vec2(cloud, 4.*life*(1.-life)*smoothstep(10.,50.,abs(p.z)));
        gl_Position = projection * p;
      }`,
      fragmentSource: `
      precision highp float;
      varying vec2 corner;
      varying vec2 fade;
      void main() {
        float r = dot(corner,corner);
        float opacity = mix(1. - smoothstep(.42,.93,r), .26*(1. - smoothstep(.0,1.,r)), fade.x);
        gl_FragColor = vec4(.82,.98,1., opacity*fade.y);
      }`,
    },
    {
      attributes: ["position", "uv"],
      uniforms: ["worldView", "projection", "time"],
      needAlphaBlending: true,
    },
  );
  const plume = sheet(scene, mist, positions, uvs, indices);
  plume.position.set(CENTER.x + IMPACT.x, WATER, CENTER.z + IMPACT.y);
  return mist;
}

export function createLake({ scene, camera }: MapContext, terrain: Terrain): void {
  const water = surface(scene, terrain);
  const falls = waterfall(scene);
  const mist = spray(scene);
  const eye = new Vector3();
  let time = 0;
  scene.onBeforeRenderObservable.add(() => {
    time += Math.min(0.1, scene.getEngine().getDeltaTime() / 1000);
    eye.set(camera.position.x - CENTER.x, camera.position.y - WATER, camera.position.z - CENTER.z);
    water.setVector3("eye", eye);
    water.setFloat("time", time);
    falls.setFloat("time", time);
    mist.setFloat("time", time);
  });
}
