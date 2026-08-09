import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Scene } from "@babylonjs/core/scene";
import { createAlien } from "./Alien";
import { Terrain, VOLCANO_POSITION } from "./Terrain";
import type { TerrainSurface } from "./Terrain";
import { createUfo } from "./Ufo";
import { VolcanoSystem } from "./VolcanoSystem";

export interface World {
  camera: ArcRotateCamera;
  shadows: ShadowGenerator;
  terrain: TerrainSurface;
  volcano: VolcanoSystem;
}

export async function createWorld(scene: Scene): Promise<World> {
  const skyColor = new Color3(0.37, 0.37, 0.42);
  scene.clearColor = new Color4(skyColor.r, skyColor.g, skyColor.b, 1);
  scene.ambientColor = new Color3(0.15, 0.15, 0.17);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.00003;
  scene.fogColor = skyColor;
  createDisasterSky(scene);

  const camera = new ArcRotateCamera(
    "camera",
    -3 * Math.PI / 4,
    Math.PI / 2.25,
    340,
    new Vector3(0, 1.2, 0),
    scene,
  );
  camera.minZ = 0.5;
  camera.maxZ = 45_000;
  camera.lowerRadiusLimit = 70;
  camera.upperRadiusLimit = 900;
  camera.attachControl(scene.getEngine().getRenderingCanvas(), true);

  const ambientLight = new HemisphericLight(
    "ambient-light",
    new Vector3(0.15, 1, 0.1),
    scene,
  );
  ambientLight.intensity = 0.55;
  ambientLight.diffuse = new Color3(0.62, 0.64, 0.69);
  ambientLight.groundColor = new Color3(0.2, 0.17, 0.18);

  const sunlight = new DirectionalLight(
    "sunlight",
    new Vector3(-0.4, -1, -0.3),
    scene,
  );
  sunlight.intensity = 0.92;
  sunlight.diffuse = new Color3(1, 0.72, 0.57);
  sunlight.position = new Vector3(50, 120, 40);
  sunlight.setDirectionToTarget(Vector3.Zero());
  sunlight.autoCalcShadowZBounds = true;

  const shadows = new ShadowGenerator(2048, sunlight);
  shadows.usePercentageCloserFiltering = true;
  shadows.filteringQuality = ShadowGenerator.QUALITY_HIGH;
  shadows.bias = 0.0005;

  const terrain = Terrain.create(scene);
  const volcano = await VolcanoSystem.create(scene, terrain);
  const ufo = await createUfo(scene, terrain, shadows);
  await createAlien(scene, terrain, shadows, ufo);
  return { camera, shadows, terrain, volcano };
}

function createDisasterSky(scene: Scene): void {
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

        void main(void) {
          vec3 direction = normalize(vDirection);
          float height = clamp(direction.y, -0.18, 1.0);
          float upperBlend = smoothstep(0.02, 0.48, height);

          vec3 ashHorizon = vec3(0.38, 0.39, 0.42);
          vec3 stormNavy = vec3(0.18, 0.22, 0.31);
          vec3 color = mix(ashHorizon, stormNavy, upperBlend);

          float horizonBand = 1.0 - smoothstep(0.04, 0.5, abs(height - 0.03));
          color += vec3(0.055, 0.018, 0.012) * horizonBand;

          vec2 flatDirection = normalize(direction.xz);
          vec2 flatVolcano = normalize(volcanoDirection.xz);
          float volcanoAlignment = max(dot(flatDirection, flatVolcano), 0.0);
          float volcanoGlow = pow(volcanoAlignment, 18.0) *
            (1.0 - smoothstep(0.06, 0.62, abs(height - 0.08)));
          color += vec3(0.22, 0.042, 0.008) * volcanoGlow;

          float ashVariation =
            sin(direction.x * 29.0 + direction.z * 17.0) *
            sin(direction.z * 41.0 - direction.x * 13.0);
          color *= 0.965 + ashVariation * 0.035 * (1.0 - upperBlend * 0.55);

          gl_FragColor = vec4(color, 1.0);
        }
      `,
    },
    {
      attributes: ["position"],
      uniforms: ["worldViewProjection", "volcanoDirection"],
    },
  );
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  material.setVector3(
    "volcanoDirection",
    new Vector3(VOLCANO_POSITION.x, 0, VOLCANO_POSITION.z).normalize(),
  );

  sky.material = material;
  sky.infiniteDistance = true;
  sky.isPickable = false;
  sky.applyFog = false;
  sky.alwaysSelectAsActiveMesh = true;
}
