import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { createRandom } from "../../MapLayout";

// Both effects use the same curved axis and flaring profile. Coordinates are
// measured in ground radii horizontally and in funnel heights vertically.
const vortex = `
  precision highp float;
  uniform float time, strength, landmark;
  uniform mat4 worldViewProjection;
  attribute vec3 position;
  vec2 axis(float h) {
    float bend = h * (1. - .66*h);
    return mix(vec2(.34*sin(6.*h + time*.4), .15*cos(time + h*4.))*h,
               vec2(5.*bend + .22*sin(9.*h), -.37*sin(4.*h)), landmark);
  }
  float flare(float h) {
    return 1. + .48*h + mix(2.2, 29., landmark)*pow(max(0.,h),2.55);
  }
  vec3 orbit(float h, float a, float r) {
    vec2 p = axis(h) + vec2(cos(a), sin(a))*r;
    return vec3(p.x*strength, h*strength, p.y*strength);
  }`;

function funnel(scene: Scene, name: string) {
  const positions: number[] = [],
    indices: number[] = [];
  const sides = 72,
    layers = 92;
  for (let j = 0; j <= layers; j++) {
    const h = (j / layers) * 1.06 - 0.06;
    for (let i = 0; i <= sides; i++) {
      positions.push((i * Math.PI * 2) / sides, h, 0);
      if (!i || !j) continue;
      const d = positions.length / 3 - 1,
        a = d - sides - 2;
      indices.push(a, a + 1, d - 1, d - 1, a + 1, d);
    }
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);

  const material = new ShaderMaterial(
    name,
    scene,
    {
      vertexSource:
        vortex +
        `
      varying vec4 weather;
      varying float depth;
      void main() {
        float h = position.y, a = position.x;
        // Lower bands turn fastest. Lift one side of each roll and curl
        // the opposite edge outwards to give it a rippling silhouette.
        float u = a - .61*time - .38*sin(.83*time)/(1. + h*3.) - 8.*h;
        float gust = .55*sin(5.*u+h*24.) + .30*cos(9.*u-h*13.) + .15*sin(19.*u);
        float roll = 32.*h - 2.*u + gust;
        // Taper the geometric ripples as the cone flattens into the shelf.
        // Otherwise the distant lip folds over itself in a low-angle view.
        float ripple = 1. - smoothstep(.22,.78,h);
        float y = h + (.006*gust + .008*sin(roll))*h*ripple;
        float r = flare(h) * (1. + (.024*gust + .034*cos(roll))*ripple);
        vec4 p = worldViewProjection * vec4(orbit(y, a, r), 1.);
        weather = vec4(h, u, roll, -cos(a) + .15*sin(a) + .16*gust);
        depth = p.w;
        gl_Position = p;
      }`,
      fragmentSource: `
      precision highp float;
      uniform float strength, landmark, playerDepth;
      uniform vec3 horizon;
      varying vec4 weather;
      varying float depth;
      void main() {
        float h = weather.x, u = weather.y, roll = weather.z;
        float vapor = .46*sin(3.*u + roll*2.) + .27*cos(7.*u - 3.*roll)
                    + .16*sin(16.*u + roll*4.) + .11*sin(29.*u - 5.*roll);
        // A narrow lit crest over a broad, shaded underside.
        float crest = .5 + .5*cos(roll + .52*vapor + .3*sin(4.*u));
        float side = smoothstep(-.8,1.1,weather.w);
        float light = .12 + .39*side + .34*crest + .14*vapor;
        light = mix(light, floor(light*10.)*.1,.35);
        vec3 base = mix(vec3(.065,.053,.17),vec3(.44,.38,.73),light);
        vec3 color = mix(base, vec3(.99,.62,.76), smoothstep(.54,1.,light)*side);
        color += vec3(.09,.07,.13)*pow(crest,6.);
        float dust = 1. - smoothstep(-.02,.18,h);
        color = mix(color, vec3(.54,.29,.21)+.31*light, .69*dust);
        color = mix(color, horizon, .48*smoothstep(3500.,13500.,depth));
        float fade = 1.-smoothstep(mix(.80,.63,landmark),1.,h);
        float opacity = mix(.78 + .17*crest, 1., landmark);
        // Keep the dinosaur legible when the moving column crosses the camera.
        opacity *= mix(.25,1.,smoothstep(playerDepth-12.,playerDepth+38.,depth));
        gl_FragColor = vec4(color, opacity*fade*strength);
      }`,
    },
    {
      attributes: ["position"],
      uniforms: ["worldViewProjection", "strength", "time", "landmark", "playerDepth", "horizon"],
      needAlphaBlending: true,
    },
  );
  mesh.material = material;
  return { mesh, material };
}

// One draw for billowing dust at the foot and windblown petals and soil
// higher up. Each particle follows a different ascending corkscrew.
function debris(scene: Scene, name: string) {
  const positions: number[] = [],
    indices: number[] = [],
    uvs: number[] = [];
  const random = createRandom(1882);
  for (let i = 0; i < 296; i++) {
    const angle = random() * 2 * Math.PI,
      phase = random(),
      size = random() + (i < 92 ? 0 : 1);
    for (let j = 0; j < 4; j++) positions.push(angle, phase, size);
    const p = 4 * i;
    indices.push(p, p + 1, p + 2, p, p + 2, p + 3);
    uvs.push(-1, -1, 1, -1, 1, 1, -1, 1);
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.uvs = uvs;
  const mesh = new Mesh(name + "-debris", scene);
  data.applyToMesh(mesh);
  const material = new ShaderMaterial(
    mesh.name,
    scene,
    {
      vertexSource:
        vortex +
        `
      attribute vec2 uv;
      uniform float radius, playerDepth;
      uniform mat4 worldView, projection;
      varying vec4 tint;
      varying vec2 corner;
      void main() {
        bool dust = position.z < 1.;
        float seed = fract(position.z);
        float age = fract(position.y + time*(.15+.12*seed));
        float h = age * (dust ? .105 : mix(.88,.47,landmark));
        float a = position.x + time*(.65+.7*seed) + 2.*age;
        float orbitRadius = dust ? 1. + mix(.9,3.,landmark)*seed*age : flare(h)+.22+1.3*seed;
        vec4 view = worldView * vec4(orbit(h,a,orbitRadius),1.);
        float width = dust ? .45 + .74*seed : mix(.022,.076,seed);
        float spin = time*1.8 + position.x;
        vec2 q = uv * vec2(1.,dust ? .84 : .46);
        view.xy += mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*q*width*radius*strength;
        gl_Position = projection * view;
        float light = .5-.5*cos(a);
        vec3 soil = mix(vec3(.32,.18,.22),vec3(.98,.70,.48),light);
        vec3 petal = seed < .4 ? vec3(1.,.81,.21) : seed < .66 ? vec3(.75,.38,1.) : vec3(.24,.13,.18);
        float fade = sin(age*3.14159)*smoothstep(8.,playerDepth+30.,view.z);
        tint = vec4(dust ? soil : petal, fade*strength*(dust ? mix(.24,.53,landmark) : 1.));
        corner = uv;
      }`,
      fragmentSource: `
      precision highp float;
      varying vec4 tint;
      varying vec2 corner;
      void main() {
        float r = dot(corner,corner);
        gl_FragColor = vec4(tint.rgb,tint.a*(1.-smoothstep(.08,1.,r)));
      }`,
    },
    {
      attributes: ["position", "uv"],
      uniforms: ["worldView", "projection", "time", "strength", "landmark", "radius", "playerDepth"],
      needAlphaBlending: true,
    },
  );
  material.backFaceCulling = false;
  mesh.material = material;
  return { mesh, material };
}

export function createTornado(scene: Scene, name: string, height: number, radius: number, landmark = false) {
  const column = funnel(scene, name);
  const spray = debris(scene, name);
  spray.mesh.parent = column.mesh;
  column.mesh.scaling.set(radius, height, radius);
  spray.material.setFloat("radius", radius);
  column.material.setColor3("horizon", scene.fogColor);
  const layers = [column, spray];
  for (const [i, { mesh, material }] of layers.entries()) {
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.alphaIndex = (landmark ? -4 : -2) + i;
    material.disableDepthWrite = true;
    material.setFloat("landmark", landmark ? 1 : 0);
    material.setFloat("strength", 1);
  }
  let time = 0;
  scene.onBeforeRenderObservable.add(() => {
    if (!column.mesh.isEnabled()) return;
    time += Math.min(0.1, scene.getEngine().getDeltaTime() / 1000) * (landmark ? 0.43 : 2.55);
    const camera = scene.activeCamera;
    const playerDepth = camera instanceof ArcRotateCamera ? camera.radius : 0;
    for (const { material } of layers) {
      material.setFloat("time", time);
      material.setFloat("playerDepth", playerDepth);
    }
  });
  return {
    position: column.mesh.position,
    setStrength(value: number): void {
      column.mesh.setEnabled(value > 0);
      for (const { material } of layers) material.setFloat("strength", value);
    },
  };
}
