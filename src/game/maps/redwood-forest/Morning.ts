import { Constants } from "@babylonjs/core/Engines/constants";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { MapContext } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import type { TerrainSurface } from "../../Terrain";

export function createMorning(context: MapContext, terrain: TerrainSurface): void {
  const { scene, camera, sunlight } = context;
  const sky = MeshBuilder.CreateSphere("morning-sky", {
    diameter: 80000, segments: 16, sideOrientation: Mesh.BACKSIDE,
  }, scene);
  sky.isPickable = false;
  sky.infiniteDistance = true;
  sky.applyFog = false;
  const daylight = new ShaderMaterial("canopy-light", scene, {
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
      uniform vec3 toSun, horizon;
      void main() {
        vec3 dir = normalize(ray);
        vec3 sky = mix(horizon,vec3(.21,.51,.74),smoothstep(.01,.9,dir.y));
        float sun = max(0.,dot(dir,toSun));
        sky += vec3(1.,.78,.42) * (.6*pow(sun,11.) + 1.1*pow(sun,96.));
        gl_FragColor = vec4(sky,1.);
      }`,
  }, { attributes: ["position"], uniforms: ["worldViewProjection", "toSun", "horizon"] });
  daylight.setVector3("toSun", sunlight.direction.negate());
  daylight.setColor3("horizon", scene.fogColor);
  daylight.disableDepthWrite = true;
  sky.material = daylight;

  const shafts = lightShafts(context, terrain);
  // Only the forest materials have been built at this point, before the player loads.
  for (const material of scene.materials) {
    if (material instanceof StandardMaterial) new ValleyMist(material, "valley-mist", 200, {}, true, true);
  }
  scene.onBeforeRenderObservable.add(() => {
    shafts.setVector3("eye", camera.position);
  });
}

// Each ribbon pivots about a fixed sun ray. Its foot stays on the same patch
// of soil as the player moves, and opaque trunks naturally interrupt it.
function lightShafts({ scene, sunlight }: MapContext, terrain: TerrainSurface) {
  const shafts = new Mesh("morning-rays", scene);
  shafts.isPickable = false;
  shafts.alwaysSelectAsActiveMesh = true;
  const random = createRandom(15301);
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const add = (x: number, z: number, width: number) => {
    const y = terrain.getHeightAt(x, z) - 18;
    const start = positions.length / 3;
    for (let i = 0; i < 4; i++) positions.push(x, y, z);
    uvs.push(-width, 0, width, 0, width, 1, -width, 1);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  add(2130, 1370, 64);
  add(2240, 1490, 25);
  add(2400, 1790, 91);
  add(1935, 2050, 70);
  add(2295, 2330, 95);
  add(2940, 1520, 78);
  const { minX, minZ, maxX, maxZ } = terrain.playableBounds;
  for (let x = minX; x < maxX; x += 470) {
    for (let z = minZ; z < maxZ; z += 470) {
      const u = x + random() * 420, v = z + random() * 420;
      if (u < 2670 && u > 1800 && v < 2420 && v > 800) continue;
      add(u, v, 36 + random() * 80);
    }
  }
  const data = new VertexData();
  data.positions = positions;
  data.uvs = uvs;
  data.indices = indices;
  data.applyToMesh(shafts);
  const material = new ShaderMaterial("filtered-sun", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform vec3 eye, toSun;
      uniform mat4 viewProjection;
      varying vec3 world;
      varying vec2 coord;
      void main() {
        vec3 side = normalize(cross(toSun,eye-position));
        world = position + toSun*uv.y*930. + side*uv.x*(1.-uv.y*.45);
        coord = vec2(sign(uv.x),uv.y);
        gl_Position = viewProjection*vec4(world,1.);
      }`,
    fragmentSource: `
      precision highp float;
      varying vec3 world;
      varying vec2 coord;
      uniform vec3 eye;
      void main() {
        float d = length(eye-world);
        float u = coord.x;
        float band = .52 + .18*sin(15.*u) + .1*sin(32.*u+1.) + .18*cos(6.*u);
        float density = band*(1.-smoothstep(.08,1.,abs(u)));
        float fade = smoothstep(32.,180.,d)*(1.-smoothstep(480.,1200.,d));
        fade *= smoothstep(0.,.075,coord.y)*(1.-smoothstep(.44,1.,coord.y));
        gl_FragColor = vec4(1.,.82,.48,.32*density*fade);
      }`,
  }, { attributes: ["position", "uv"], uniforms: ["viewProjection", "toSun", "eye"], needAlphaBlending: true });
  material.setVector3("toSun", sunlight.direction.negate());
  material.alphaMode = Constants.ALPHA_ADD;
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  shafts.material = material;
  return material;
}

// Blend continuously by world height so the mist wraps the trunks and slopes
// without flat intersections. Keep the crossing and nearby branches clear.
class ValleyMist extends MaterialPluginBase {
  override getCustomCode(type: string) {
    if (type !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_BEFORE_FOG: `
        float elevation = smoothstep(90., 340., vEyePosition.y);
        float depth = smoothstep(220., 825., distance(vEyePosition.xyz, vPositionW));
        float ceiling = 214. + 33.*cos(vPositionW.x/118.+vPositionW.z/137.) + 20.*sin(vPositionW.z/87.);
        float mist = 1. - smoothstep(ceiling - 186., ceiling + 64., vPositionW.y);
        color.rgb = mix(color.rgb, vec3(.78,.875,.93), .85*elevation*depth*mist);`,
    };
  }
}
