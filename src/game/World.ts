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
import { Alien } from "./Alien";
import type { MapId } from "./MapLayout";
import { Terrain, VOLCANO_POSITION } from "./Terrain";
import { createUfo } from "./Ufo";
import { VolcanoSystem } from "./VolcanoSystem";

export type World = Awaited<ReturnType<typeof createWorld>>;

export async function createWorld(scene: Scene, map: MapId = "volcano") {
  const skyColor = new Color3(0.95, 0.78, 0.64);
  scene.clearColor = new Color4(skyColor.r, skyColor.g, skyColor.b, 1);
  scene.ambientColor = new Color3(0.15, 0.15, 0.17);
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogStart = 170;
  scene.fogEnd = 4120;
  scene.fogColor = skyColor;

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
  if (map === "volcano") createDisasterSky(scene, camera);

  const ambientLight = new HemisphericLight(
    "ambient-light",
    new Vector3(0.15, 1, 0.1),
    scene,
  );
  ambientLight.intensity = 0.86;
  ambientLight.diffuse = new Color3(0.77, 0.88, 1);
  ambientLight.groundColor = new Color3(0.52, 0.41, 0.45);

  const sunlight = new DirectionalLight(
    "sunlight",
    (map === "ice-age" ? new Vector3(0.75, -0.85, 0.38) : new Vector3(0.57, -0.84, -0.44)).normalize(),
    scene,
  );
  sunlight.intensity = 0.85;
  sunlight.diffuse = new Color3(1, 0.82, 0.62);
  // Keep the shadow texels concentrated around the current encounter.
  sunlight.shadowFrustumSize = 1390;
  sunlight.shadowMinZ = 20;
  sunlight.shadowMaxZ = 3200;
  const lightOffset = sunlight.direction.scale(-1600);
  scene.onBeforeRenderObservable.add(() => {
    camera.getTarget().addToRef(lightOffset, sunlight.position);
  });

  const shadows = new ShadowGenerator(2048, sunlight);
  shadows.usePercentageCloserFiltering = true;
  shadows.filteringQuality = ShadowGenerator.QUALITY_HIGH;
  shadows.bias = 0.00022;
  shadows.normalBias = 0.42;
  shadows.setDarkness(0.12);

  if (map === "desert") {
    const { createDesert } = await import("./desert/Desert");
    return {
      map, camera, shadows,
      ...createDesert(scene, camera, ambientLight, sunlight, shadows),
    } as const;
  }

  if (map === "ice-age") {
    const { createIceAge } = await import("./ice/IceAge");
    return {
      map, camera, shadows,
      ...createIceAge(scene, camera, ambientLight, sunlight, shadows),
    } as const;
  }

  const terrain = Terrain.create(scene, shadows);
  const volcano = await VolcanoSystem.create(scene, terrain);
  const ufo = await createUfo(scene, terrain, shadows);
  const alien = await Alien.create(scene, terrain, shadows, ufo.root);
  alien.onDefeatedObservable.addOnce(() => {
    ufo.activateEscapeBeam();
  });
  return { map, alien, camera, shadows, terrain, ufo, volcano } as const;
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
