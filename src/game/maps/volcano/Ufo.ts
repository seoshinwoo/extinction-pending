import { Constants } from "@babylonjs/core/Engines/constants";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import { extractWorldCollisionSurface } from "../../MeshCollisionSurface";
import type { TerrainSurface } from "../../Terrain";
import { UFO_POSITION } from "./VolcanoLayout";

const UNUSED_UFO_MESHES = new Set(["Cube"]);
const BEAM_TOP_HEIGHT = 78;
const BEAM_BOTTOM_HEIGHT = 0.35;
const GROUND_GLOW_RADIUS = 55;
const ESCAPE_TRIGGER_RADIUS = 45;
const BEAM_FADE_DURATION_SECONDS = 0.8;

const BEAM_VERTEX_SHADER = `
  precision highp float;
  attribute vec3 position;
  attribute vec2 uv;
  uniform mat4 worldViewProjection;
  varying vec2 vUV;

  void main(void) {
    vUV = uv;
    gl_Position = worldViewProjection * vec4(position, 1.0);
  }
`;

const BEAM_FRAGMENT_SHADER = `
  precision highp float;
  varying vec2 vUV;
  uniform vec3 glowColor;
  uniform float opacity;
  uniform float time;

  void main(void) {
    float verticalFade = smoothstep(0.0, 0.1, vUV.y) *
      (1.0 - smoothstep(0.88, 1.0, vUV.y) * 0.28);
    float shimmer = 0.94 + 0.06 * sin(vUV.y * 34.0 - time * 2.4);
    gl_FragColor = vec4(glowColor, opacity * verticalFade * shimmer);
  }
`;

const GLOW_VERTEX_SHADER = `
  precision highp float;
  attribute vec3 position;
  attribute vec2 uv;
  uniform mat4 worldViewProjection;
  varying vec2 vUV;

  void main(void) {
    vUV = uv;
    gl_Position = worldViewProjection * vec4(position, 1.0);
  }
`;

const GLOW_FRAGMENT_SHADER = `
  precision highp float;
  varying vec2 vUV;
  uniform vec3 glowColor;
  uniform float opacity;

  void main(void) {
    float distanceFromCenter = length(vUV - vec2(0.5)) * 2.0;
    float softEdge = 1.0 - smoothstep(0.18, 1.0, distanceFromCenter);
    float centerGlow = 1.0 - smoothstep(0.0, 0.72, distanceFromCenter);
    float alpha = opacity * softEdge * (0.72 + centerGlow * 0.28);
    gl_FragColor = vec4(glowColor, alpha);
  }
`;

/** UFO와 외계인 처치 뒤 열리는 탈출용 광선을 함께 관리합니다. */
export class EscapeUfo {
  readonly root: TransformNode;
  private readonly beamRoot: TransformNode;
  private readonly outerBeamMaterial: ShaderMaterial;
  private readonly coreBeamMaterial: ShaderMaterial;
  private readonly groundGlowMaterial: ShaderMaterial;
  private readonly doorGlowMaterial: ShaderMaterial;
  private readonly beamLight: SpotLight;
  private active = false;
  private fadeProgress = 0;
  private elapsedSeconds = 0;

  private constructor(
    root: TransformNode,
    beamRoot: TransformNode,
    outerBeamMaterial: ShaderMaterial,
    coreBeamMaterial: ShaderMaterial,
    groundGlowMaterial: ShaderMaterial,
    doorGlowMaterial: ShaderMaterial,
    beamLight: SpotLight,
  ) {
    this.root = root;
    this.beamRoot = beamRoot;
    this.outerBeamMaterial = outerBeamMaterial;
    this.coreBeamMaterial = coreBeamMaterial;
    this.groundGlowMaterial = groundGlowMaterial;
    this.doorGlowMaterial = doorGlowMaterial;
    this.beamLight = beamLight;
  }

  static async create(
    scene: Scene,
    terrain: TerrainSurface,
    shadows: ShadowGenerator,
  ): Promise<EscapeUfo> {
    const result = await ImportMeshAsync(
      `${import.meta.env.BASE_URL}models/ufo.glb`,
      scene,
    );

    // 에셋에 포함된 테스트용 흰 정육면체는 바운드와 충돌 계산 전에 제거합니다.
    for (const mesh of result.meshes) {
      if (UNUSED_UFO_MESHES.has(mesh.name)) {
        mesh.dispose(false, true);
      }
    }

    const ufo = new TransformNode("escape-ufo", scene);
    const importedNodes = [...result.meshes, ...result.transformNodes];
    for (const node of importedNodes) {
      if (!node.isDisposed() && !node.parent) {
        node.parent = ufo;
      }
    }

    ufo.position.set(UFO_POSITION.x, 0, UFO_POSITION.z);
    const initialBounds = ufo.getHierarchyBoundingVectors();
    ufo.position.y =
      terrain.getHeightAt(UFO_POSITION.x, UFO_POSITION.z) -
      initialBounds.min.y;

    ufo.computeWorldMatrix(true);
    for (const mesh of result.meshes) {
      if (!mesh.isDisposed()) {
        mesh.computeWorldMatrix(true);
      }
    }
    const collisionMeshes = result.meshes.filter(
      (mesh): mesh is Mesh =>
        !mesh.isDisposed() &&
        mesh instanceof Mesh &&
        mesh.isVisible &&
        mesh.visibility > 0 &&
        mesh.isEnabled() &&
        mesh.getTotalVertices() > 0,
    );
    const collisionSurface = extractWorldCollisionSurface(collisionMeshes);
    if (collisionSurface.length > 0) {
      terrain.addCollisionTriangleSurface(collisionSurface);
    }

    for (const mesh of collisionMeshes) {
      shadows.addShadowCaster(mesh);
    }

    const beam = createEscapeBeam(scene, ufo);
    return new EscapeUfo(
      ufo,
      beam.root,
      beam.outerMaterial,
      beam.coreMaterial,
      beam.groundMaterial,
      beam.doorMaterial,
      beam.light,
    );
  }

  get isEscapeBeamActive(): boolean {
    return this.active;
  }

  /** 외계인이 쓰러진 순간 UFO 문과 탈출 광선을 서서히 켭니다. */
  activateEscapeBeam(): void {
    if (this.active) {
      return;
    }

    this.active = true;
    this.beamRoot.setEnabled(true);
    this.beamLight.setEnabled(true);
  }

  update(deltaSeconds: number): void {
    if (!this.active) {
      return;
    }

    const simulationDelta = Math.min(0.1, Math.max(0, deltaSeconds));
    this.elapsedSeconds += simulationDelta;
    this.fadeProgress = Math.min(
      1,
      this.fadeProgress + simulationDelta / BEAM_FADE_DURATION_SECONDS,
    );
    const fade = smoothstep(this.fadeProgress);
    const pulse = 0.95 + Math.sin(this.elapsedSeconds * 2.2) * 0.05;

    this.outerBeamMaterial.setFloat("opacity", 0.1 * fade * pulse);
    this.outerBeamMaterial.setFloat("time", this.elapsedSeconds);
    this.coreBeamMaterial.setFloat("opacity", 0.075 * fade * pulse);
    this.coreBeamMaterial.setFloat("time", this.elapsedSeconds);
    this.groundGlowMaterial.setFloat("opacity", 0.5 * fade * pulse);
    this.doorGlowMaterial.setFloat("opacity", 0.82 * fade * pulse);
    this.beamLight.intensity = 4.2 * fade * pulse;
  }

  /** 빛의 가장자리보다 안쪽에 들어왔을 때만 탈출 완료로 판정합니다. */
  containsEscapePoint(position: Readonly<Vector3>): boolean {
    return (
      this.active &&
      Math.hypot(
        position.x - UFO_POSITION.x,
        position.z - UFO_POSITION.z,
      ) <= ESCAPE_TRIGGER_RADIUS
    );
  }
}

/** Places the escape UFO at its fixed objective location. */
export function createUfo(
  scene: Scene,
  terrain: TerrainSurface,
  shadows: ShadowGenerator,
): Promise<EscapeUfo> {
  return EscapeUfo.create(scene, terrain, shadows);
}

function createEscapeBeam(
  scene: Scene,
  ufo: TransformNode,
): {
  root: TransformNode;
  outerMaterial: ShaderMaterial;
  coreMaterial: ShaderMaterial;
  groundMaterial: ShaderMaterial;
  doorMaterial: ShaderMaterial;
  light: SpotLight;
} {
  const root = new TransformNode("ufo-escape-beam", scene);
  root.parent = ufo;

  const beamHeight = BEAM_TOP_HEIGHT - BEAM_BOTTOM_HEIGHT;
  const beamCenterHeight = (BEAM_TOP_HEIGHT + BEAM_BOTTOM_HEIGHT) / 2;
  const outerMaterial = createBeamMaterial(
    "ufo-escape-beam-outer-material",
    scene,
    new Color3(0.62, 0.92, 1),
  );
  const coreMaterial = createBeamMaterial(
    "ufo-escape-beam-core-material",
    scene,
    new Color3(0.82, 0.98, 1),
  );
  const groundMaterial = createGlowMaterial(
    "ufo-escape-ground-glow-material",
    scene,
    new Color3(0.54, 0.9, 1),
  );
  const doorMaterial = createGlowMaterial(
    "ufo-open-door-glow-material",
    scene,
    new Color3(0.88, 0.99, 1),
  );

  const outerBeam = MeshBuilder.CreateCylinder(
    "ufo-escape-beam-outer",
    {
      height: beamHeight,
      diameterTop: 28,
      diameterBottom: GROUND_GLOW_RADIUS * 2,
      tessellation: 64,
      cap: Mesh.NO_CAP,
      sideOrientation: Mesh.FRONTSIDE,
    },
    scene,
  );
  outerBeam.parent = root;
  outerBeam.position.y = beamCenterHeight;
  outerBeam.material = outerMaterial;
  configureBeamMesh(outerBeam, 0);

  const coreBeam = MeshBuilder.CreateCylinder(
    "ufo-escape-beam-core",
    {
      height: beamHeight,
      diameterTop: 16,
      diameterBottom: 72,
      tessellation: 64,
      cap: Mesh.NO_CAP,
      sideOrientation: Mesh.FRONTSIDE,
    },
    scene,
  );
  coreBeam.parent = root;
  coreBeam.position.y = beamCenterHeight;
  coreBeam.material = coreMaterial;
  configureBeamMesh(coreBeam, 1);

  const groundGlow = MeshBuilder.CreateDisc(
    "ufo-escape-ground-glow",
    {
      radius: GROUND_GLOW_RADIUS,
      tessellation: 64,
      sideOrientation: Mesh.FRONTSIDE,
    },
    scene,
  );
  groundGlow.parent = root;
  groundGlow.position.y = BEAM_BOTTOM_HEIGHT;
  groundGlow.rotation.x = Math.PI / 2;
  groundGlow.material = groundMaterial;
  configureBeamMesh(groundGlow, 2);

  const doorGlow = MeshBuilder.CreateDisc(
    "ufo-open-door-glow",
    {
      radius: 14,
      tessellation: 48,
      sideOrientation: Mesh.FRONTSIDE,
    },
    scene,
  );
  doorGlow.parent = root;
  doorGlow.position.y = BEAM_TOP_HEIGHT + 0.1;
  doorGlow.rotation.x = Math.PI / 2;
  doorGlow.material = doorMaterial;
  configureBeamMesh(doorGlow, 3);

  const light = new SpotLight(
    "ufo-escape-spotlight",
    new Vector3(0, BEAM_TOP_HEIGHT - 0.5, 0),
    Vector3.Down(),
    1.2,
    2,
    scene,
  );
  light.parent = root;
  light.diffuse = new Color3(0.67, 0.94, 1);
  light.specular = new Color3(0.45, 0.75, 0.82);
  light.range = 95;
  light.intensity = 0;

  root.setEnabled(false);
  light.setEnabled(false);
  return {
    root,
    outerMaterial,
    coreMaterial,
    groundMaterial,
    doorMaterial,
    light,
  };
}

function createBeamMaterial(
  name: string,
  scene: Scene,
  color: Color3,
): ShaderMaterial {
  const material = new ShaderMaterial(
    name,
    scene,
    {
      vertexSource: BEAM_VERTEX_SHADER,
      fragmentSource: BEAM_FRAGMENT_SHADER,
    },
    {
      attributes: ["position", "uv"],
      uniforms: ["worldViewProjection", "glowColor", "opacity", "time"],
      needAlphaBlending: true,
    },
  );
  configureGlowMaterial(material, color);
  material.setFloat("time", 0);
  return material;
}

function createGlowMaterial(
  name: string,
  scene: Scene,
  color: Color3,
): ShaderMaterial {
  const material = new ShaderMaterial(
    name,
    scene,
    {
      vertexSource: GLOW_VERTEX_SHADER,
      fragmentSource: GLOW_FRAGMENT_SHADER,
    },
    {
      attributes: ["position", "uv"],
      uniforms: ["worldViewProjection", "glowColor", "opacity"],
      needAlphaBlending: true,
    },
  );
  configureGlowMaterial(material, color);
  return material;
}

function configureGlowMaterial(
  material: ShaderMaterial,
  color: Color3,
): void {
  material.setColor3("glowColor", color);
  material.setFloat("opacity", 0);
  material.alphaMode = Constants.ALPHA_ADD;
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
}

function configureBeamMesh(mesh: Mesh, alphaIndex: number): void {
  mesh.isPickable = false;
  mesh.checkCollisions = false;
  mesh.applyFog = false;
  mesh.alphaIndex = alphaIndex;
}

function smoothstep(value: number): number {
  return value * value * (3 - 2 * value);
}
