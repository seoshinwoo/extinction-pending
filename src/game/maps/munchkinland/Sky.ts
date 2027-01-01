import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { MapContext } from "../../MapDefinition";
import type { Terrain } from "../../Terrain";
import { LANDMARK } from "./Layout";
import { createTornado } from "./Tornado";

const CLOUD_BASE = 1910;

export function createSky({ scene, camera }: MapContext, terrain: Terrain): void {
  const { x, z } = LANDMARK;
  const marker = createTornado(scene, "landmark-tornado", CLOUD_BASE, 110, true);
  marker.position.set(x, terrain.getHeightAt(x, z), z);

  const sky = MeshBuilder.CreateSphere(
    "prairie-sky",
    {
      diameter: 78000,
      segments: 24,
      sideOrientation: Mesh.BACKSIDE,
    },
    scene,
  );
  sky.infiniteDistance = true;
  sky.isPickable = false;
  sky.applyFog = false;
  sky.alwaysSelectAsActiveMesh = true;
  const material = new ShaderMaterial(
    "thunderhead",
    scene,
    {
      vertexSource: `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = worldViewProjection*vec4(position,1.);
      }`,
      fragmentSource: `
      precision highp float;
      uniform vec3 horizon, eye, storm;
      uniform float time, height;
      varying vec3 ray;

      float hash(vec2 p) {
        vec3 v = fract(p.xyx * vec3(.1031,.103,.0973));
        v += dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      // Triangular cloud facets become progressively flatter near the horizon.
      float noise2d(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 corner = f.x > f.y ? vec2(1.,0.) : vec2(0.,1.);
        return hash(i)*(1.-max(f.x,f.y)) + hash(i+corner)*abs(f.x-f.y) + hash(i+1.)*min(f.x,f.y);
      }
      float clouds(vec2 p) {
        mat2 turn = mat2(1.8,1.22,-1.22,1.8);
        float a = noise2d(p);
        float b = noise2d(turn*p+a*.58);
        float c = noise2d(turn*turn*p+b*.84);
        float d = noise2d(turn*turn*turn*p+c*.57);
        return .5*a+.28*b+.15*c+.07*d;
      }
      void main() {
        vec3 dir = normalize(ray);
        vec3 sun = normalize(vec3(-.385,.147,1.));
        vec3 delta = dir-sun;
        float distanceToSun = length(delta);
        float h = max(dir.y,0.);
        vec2 plane = dir.xz/(.102+h);
        float cirrus = clouds(plane*1.63 + vec2(.026*time,3.));
        float billow = clouds(plane*3.6 + vec2(3.4,-.034*time) + .84*cirrus);
        float n = cirrus*.75 + billow*.25;
        // Project the underside of a rotating cloud deck onto the world at
        // the height of the funnel so that the two stay joined on approach.
        vec2 q = (eye.xz-storm.xz + dir.xz*(storm.y+.76*height-eye.y)/max(.016,h))/height;
        float r = length(q);
        float shelf = 1.-smoothstep(1.45,3.65, r+1.07*(n-.5));
        float spiral = .5+.5*cos(10.*r + 2.*atan(q.y,q.x) - .24*time + n*4.);

        float warmth = exp(-3.25*distanceToSun);
        vec3 dusk = mix(vec3(.94,.74,.64),vec3(.35,.35,.65),smoothstep(.01,.58,h));
        vec3 base = mix(dusk,vec3(1.,.58,.21),warmth*1.2);
        float gap = 1.-smoothstep(.017,.095,length(delta*vec3(.27,1.,.41)));
        float front = n + .11*smoothstep(.05,.32,h) - .17*gap;
        float cloud = smoothstep(.39,.48,front)*smoothstep(.01,.08,h);
        vec3 lilac = mix(vec3(.19,.16,.37),vec3(.66,.59,.86),smoothstep(.24,.79,billow));
        float gold = warmth*(1.-smoothstep(.46,.72,front));
        vec3 color = mix(base,lilac+gold*vec3(1.,.54,.11),cloud);
        color += vec3(.62,.39,.11)*warmth*(1.-smoothstep(.015,.061,abs(front-.438)));
        float ridges = smoothstep(.26,.78,.41*spiral+.59*billow);
        vec3 wall = mix(vec3(.105,.083,.248),vec3(.46,.39,.75),ridges);
        wall += vec3(.24,.12,.09)*smoothstep(.87,1.,ridges)*(.45+.55*cirrus);
        color = mix(color,wall,shelf*smoothstep(.02,.095,h));
        color = mix(horizon,color,smoothstep(-.012,.052,h));
        // Slanted sunshafts spread below the gap, leaving the storm side dark.
        float a = atan(delta.x,-delta.y);
        float beams = pow(.5+.5*cos(22.*a+1.52*sin(9.*a)+time*.17),3.);
        float shafts = smoothstep(.02,.10,-delta.y) * exp(-13.*abs(delta.x+.67*delta.y));
        color += vec3(1.,.68,.29) * (.37+.5*beams)*shafts;
        color += vec3(1.,.69,.24)*(.31*exp(-4.*distanceToSun)+.94*exp(-18.*distanceToSun));
        color = mix(color,vec3(1.,1.,.92),1.-smoothstep(.014,.018,distanceToSun));
        gl_FragColor = vec4(color,1.);
      }`,
    },
    { attributes: ["position"], uniforms: ["worldViewProjection", "time", "eye", "horizon", "storm", "height"] },
  );
  material.disableDepthWrite = true;
  material.setColor3("horizon", scene.fogColor);
  material.setVector3("storm", marker.position);
  material.setFloat("height", CLOUD_BASE);
  sky.material = material;
  let time = 0;
  scene.onBeforeRenderObservable.add(() => {
    time += Math.min(0.1, scene.getEngine().getDeltaTime() / 1000);
    material.setFloat("time", time);
    material.setVector3("eye", camera.position);
  });
}
