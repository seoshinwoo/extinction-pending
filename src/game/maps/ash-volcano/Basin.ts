import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector2 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import type { MapContext, MapWorld } from "../../MapDefinition";
import { createReliefMap } from "../../ReliefMap";
import type { Terrain } from "../../Terrain";
import { followRidges, TerrainTraversal } from "../../TerrainTraversal";
import { VolcanoSystem } from "../volcano/VolcanoSystem";
import { createAtmosphere } from "./Atmosphere";
import { createBasinGround } from "./Basalt";
import { START, VOLCANO_POSITION } from "./Layout";
import { createScenery } from "./Scenery";

export async function createBasin(context: MapContext): Promise<MapWorld> {
  const { scene, camera, ambient, sunlight } = context;
  scene.fogMode = Scene.FOGMODE_EXP;
  scene.fogEnd = 4900;
  ambient.intensity = 0.88;
  ambient.diffuse.set(0.86, 0.87, 0.95);
  ambient.groundColor.set(0.39, 0.36, 0.4);
  sunlight.diffuse.set(1, 0.92, 0.84);
  sunlight.intensity = 0.76;

  const { terrain, lava, hazards } = createBasinGround(scene);
  const volcano = await VolcanoSystem.create(scene, terrain);
  // The original cone bypasses fog. Here it sits beyond several layers of ash.
  const cone = scene.getMeshByName("volcano")!;
  const rock = new StandardMaterial("crater-rock", scene);
  rock.diffuseColor.set(0.136, 0.128, 0.14);
  rock.specularColor.setAll(0);
  cone.applyFog = true;
  cone.material = rock;
  const molten = basinLava(scene);
  lava.material = molten;
  const minimap = basinMap(terrain, molten);
  const sites = createScenery(context, terrain, volcano.footprintRadius);
  const atmosphere = createAtmosphere(context, terrain, sites);
  camera.fov = 0.96;
  followRidges(camera, terrain, START.yaw, 1.49, 135);

  let burnCooldown = 0;
  let elapsed = 0;
  return {
    terrain, minimap,
    traversal: new TerrainTraversal(terrain, { ...START, yaw: START.yaw + 0.82 }),
    maxDeltaSeconds: 0.1,
    update(dt, player) {
      const position = player.mesh.position;
      volcano.update(dt, position);
      // VolcanoSystem adjusts fog during eruptions. Keep the basin in grey daylight.
      scene.fogColor.set(0.64, 0.63, 0.64);
      scene.fogDensity = 0.000155;
      elapsed += dt;
      molten.setFloat("time", elapsed);
      molten.setVector3("eye", camera.position);
      molten.setColor3("haze", scene.fogColor);
      atmosphere(dt);

      // The animated rig ends above the soles. Include the point on the ground
      // so standing still on a narrow flow also registers, independent of pose.
      const feet = { center: position, radius: 1 };
      const contacts = volcano.getHazardContacts([feet, ...player.hazardCollisionSpheres]);
      player.setHazardContacts(contacts.length ? contacts : hazards.querySpheres([feet]));
      burnCooldown = Math.max(0, burnCooldown - dt);
      if (player.isTouchingHazard("lava") && !burnCooldown && player.health > 0) {
        player.takeDamage(1);
        burnCooldown = 0.8;
      }
    },
  };
}

// Streamers of hot rock move out from the peak beneath a slower, cooling
// surface. At long range the seams fade into the same haze as the cone.
function basinLava(scene: Scene) {
  const material = new ShaderMaterial("basin-lava", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 viewProjection;
      varying vec3 point;
      varying vec2 bank;
      void main() {
        point = position;
        bank = uv;
        gl_Position = viewProjection * vec4(point, 1.);
      }`,
    fragmentSource: `
      precision highp float;
      varying vec3 point;
      varying vec2 bank;
      uniform vec3 eye, haze;
      uniform vec2 summit;
      uniform float time;
      float hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031, .11369, .13787));
        q += dot(q, q.yzx + 19.19);
        return fract((q.x + q.y) * q.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f *= f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1.,0.)), f.x),
                   mix(hash(i + vec2(0.,1.)), hash(i + 1.), f.x), f.y);
      }
      void main() {
        vec2 delta = point.xz - summit;
        float radius = length(delta);
        vec2 flow = vec2((delta.x - delta.y) * .04, (radius - point.y * .75) * .022);
        float fold = noise(flow * .6 - vec2(0., time * .19));
        float cell = noise(flow * 1.6 + fold * 2. - vec2(0., time * .46));
        float seam = noise(flow * 4. + vec2(cell, -time * .72));
        float edge = max(abs(bank.x), bank.y);
        float heat = .34 * fold + .46 * cell + .2 * seam - .4 * smoothstep(.59, 1.1, edge);
        vec3 rock = mix(vec3(.28,.092,.06), vec3(.95,.165,.026), smoothstep(.0,.26,heat));
        rock = mix(rock, vec3(1.,.45,.05), smoothstep(.29,.54,heat));
        rock = mix(rock, vec3(1.,.85,.28), smoothstep(.56,.84,heat));
        float hazeAmount = 1. - exp(-.000152 * max(0., distance(eye,point) - 500.));
        gl_FragColor = vec4(mix(rock, haze, hazeAmount), 1.);
      }`,
  }, { attributes: ["position", "uv"], uniforms: ["viewProjection", "summit", "time", "eye", "haze"] });
  material.setVector2("summit", new Vector2(VOLCANO_POSITION.x, VOLCANO_POSITION.z));
  material.backFaceCulling = false;
  // Bias the overlay toward the camera instead of lifting the contact surface.
  material.zOffset = -1;
  material.zOffsetUnits = -2;
  for (const mesh of scene.getMaterialByName("molten-basalt")!.getBindedMeshes()) mesh.material = material;
  return material;
}

function basinMap(terrain: Terrain, molten: ShaderMaterial) {
  const { canvas, ctx, minX, maxZ, scale } = createReliefMap(terrain, (h, slope) => {
    const value = Math.max(45, Math.min(157, 95 + h * 0.084 + slope * 2.05));
    return [value, value - 2, value + 3];
  });
  const x = (VOLCANO_POSITION.x - minX) / scale;
  const y = (maxZ - VOLCANO_POSITION.z) / scale;
  const cone = ctx.createRadialGradient(x, y, 0, x, y, 2300 / scale);
  cone.addColorStop(0, "#201a23");
  cone.addColorStop(0.65, "#3a3540");
  cone.addColorStop(1, "#47424c00");
  ctx.fillStyle = cone;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Trace all the molten triangles, including the spillways on the GLB.
  ctx.fillStyle = "#ff883e";
  ctx.strokeStyle = "#ff883e";
  ctx.lineWidth = 0.85;
  for (const mesh of molten.getBindedMeshes()) {
    const vertices = mesh.getVerticesData(VertexBuffer.PositionKind)!;
    ctx.beginPath();
    for (let i = 0; i < vertices.length; i += 9) {
      ctx.moveTo((vertices[i] - minX) / scale, (maxZ - vertices[i + 2]) / scale);
      ctx.lineTo((vertices[i + 3] - minX) / scale, (maxZ - vertices[i + 5]) / scale);
      ctx.lineTo((vertices[i + 6] - minX) / scale, (maxZ - vertices[i + 8]) / scale);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.fillStyle = "#ffcf79";
  ctx.fill();
  return canvas;
}
