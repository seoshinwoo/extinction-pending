import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { Scene } from "@babylonjs/core/scene";
import type { MapContext, MapWorld } from "../../MapDefinition";
import { Alien } from "./Alien";
import { MammothHerd } from "./MammothHerd";
import { MeteorSystem } from "./MeteorSystem";
import { createUfo } from "./Ufo";
import { PLAYER_START_POSITION, VOLCANO_POSITION } from "./VolcanoLayout";
import { VolcanoSystem } from "./VolcanoSystem";
import { createVolcanoTerrain } from "./VolcanoTerrain";
import "./volcano.css";

export async function createVolcano({ scene, camera, shadows }: MapContext): Promise<MapWorld> {
  createDisasterSky(scene, camera);
  const terrain = createVolcanoTerrain(scene, shadows);
  const volcano = await VolcanoSystem.create(scene, terrain);
  const ufo = await createUfo(scene, terrain, shadows);
  const alien = await Alien.create(scene, terrain, shadows, ufo.root);
  alien.onDefeatedObservable.addOnce(() => ufo.activateEscapeBeam());
  const { footprintRadius } = volcano;
  const herd = await MammothHerd.create(scene, terrain, shadows, footprintRadius);
  const meteors = await MeteorSystem.create(scene, shadows, terrain);

  const minimap = document.createElement("span");
  minimap.className = "test-map__volcano";
  const { minX, maxX, minZ, maxZ } = terrain.playableBounds;
  minimap.style.left = `${100 * (VOLCANO_POSITION.x - minX) / (maxX - minX)}%`;
  minimap.style.top = `${100 * (maxZ - VOLCANO_POSITION.z) / (maxZ - minZ)}%`;
  minimap.style.width = `${200 * footprintRadius / (maxX - minX)}%`;
  minimap.style.height = `${200 * footprintRadius / (maxZ - minZ)}%`;

  return {
    terrain,
    spawn: { ...PLAYER_START_POSITION, yaw: 0 },
    minimap,
    beforePlayerUpdate(dt, player) {
      meteors.update(dt, player.mesh.position);
    },
    update(dt, player, attack, complete) {
      herd.update(dt, player);
      alien.update(dt, player);
      volcano.update(dt, player.mesh.position);
      if (attack) {
        herd.receiveAttack(attack);
        alien.receiveAttack(attack);
      }
      player.setHazardContacts(volcano.getHazardContacts(player.hazardCollisionSpheres));
      if (ufo.containsEscapePoint(player.mesh.position)) complete();
    },
    animate(dt) {
      ufo.update(dt);
    },
  };
}

function createDisasterSky(
  scene: Scene,
  camera: ArcRotateCamera,
): void {
  const sky = MeshBuilder.CreateSphere(
    "disaster-sky",
    {
      diameter: 80_000,
      segments: 32,
      sideOrientation: Mesh.BACKSIDE,
    },
    scene,
  );
  const material = new ShaderMaterial(
    "disaster-sky-material",
    scene,
    {
      vertexSource: `
        precision highp float;
        attribute vec3 position;
        uniform mat4 worldViewProjection;
        varying vec3 vDirection;

        void main(void) {
          vDirection = position;
          gl_Position = worldViewProjection * vec4(position, 1.0);
        }
      `,
      fragmentSource: `
        precision highp float;
        varying vec3 vDirection;
        uniform vec3 volcanoDirection;
        uniform vec3 horizon;

        void main(void) {
          vec3 direction = normalize(vDirection);
          float height = clamp(direction.y, -0.18, 1.0);
          float upperBlend = smoothstep(0.018, 0.295, height);
          vec3 color = mix(horizon, vec3(0.31, 0.64, 0.81), upperBlend);
          color = mix(color, vec3(0.14, 0.32, 0.53), smoothstep(0.295, 1.0, height));
          float ashVariation =
            sin(direction.x * 29.0 + direction.z * 17.0) *
            sin(direction.z * 41.0 - direction.x * 13.0);
          vec2 flatDirection = normalize(direction.xz + vec2(0.00001));
          vec2 flatVolcano = normalize(volcanoDirection.xz + vec2(0.00001));
          float volcanoAlignment = max(dot(flatDirection, flatVolcano), 0.0);
          float volcanoVertical = smoothstep(0.0, 0.085, height) *
            (1.0 - smoothstep(0.22, 0.56, height));
          float redHalo = smoothstep(0.86, 0.985, volcanoAlignment) *
            volcanoVertical * (0.9 + ashVariation * 0.1);
          color = mix(color, vec3(0.71, 0.22, 0.14), redHalo * 0.62);

          float hotCore = smoothstep(0.94, 0.997, volcanoAlignment) *
            (1.0 - smoothstep(0.055, 0.3, abs(height - 0.075)));
          color += vec3(0.18, 0.081, 0.005) * hotCore * volcanoVertical;

          gl_FragColor = vec4(color, 1.0);
        }
      `,
    },
    {
      attributes: ["position"],
      uniforms: ["worldViewProjection", "volcanoDirection", "horizon"],
    },
  );
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  const volcanoDirection = new Vector3();
  const updateVolcanoDirection = (): void => {
    volcanoDirection.set(
      VOLCANO_POSITION.x - camera.globalPosition.x,
      0,
      VOLCANO_POSITION.z - camera.globalPosition.z,
    );
    if (volcanoDirection.lengthSquared() > 0.0001) {
      volcanoDirection.normalize();
    } else {
      volcanoDirection.set(0, 0, 1);
    }
    material.setVector3("volcanoDirection", volcanoDirection);
    const distance = Math.hypot(
      camera.target.x - VOLCANO_POSITION.x, camera.target.z - VOLCANO_POSITION.z,
    );
    const ash = Math.max(0, Math.min(1, (8500 - distance) / 4700));
    scene.fogColor.set(0.93 - ash * 0.43, 0.81 - ash * 0.50, 0.7 - ash * 0.42);
    material.setColor3("horizon", scene.fogColor);
  };
  updateVolcanoDirection();
  scene.onBeforeRenderObservable.add(updateVolcanoDirection);

  sky.material = material;
  sky.infiniteDistance = true;
  sky.isPickable = false;
  sky.applyFog = false;
  sky.alwaysSelectAsActiveMesh = true;
}
