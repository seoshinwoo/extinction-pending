import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import type { GroundMesh } from "@babylonjs/core/Meshes/groundMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { MapContext } from "../../MapDefinition";
import { riverCoordinates } from "./JungleLayout";

// Reuse the submerged triangles, flattened to sea level. Their original
// elevations give an accurate foam line even on diagonals between grid points.
export function riverSurface({ scene, camera }: MapContext) {
  const water = new ShaderMaterial("jungle-current", scene, {
    vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 viewProjection;
      varying vec2 channel;
      varying vec3 point;
      void main() {
        channel = uv;
        point = position;
        gl_Position = viewProjection * vec4(position.x,0.,position.z,1.);
      }`,
    fragmentSource: `
      precision highp float;
      varying vec2 channel;
      varying vec3 point;
      uniform vec3 eye, horizon;
      uniform float time;
      void main() {
        float depth = -point.y;
        vec2 p = point.xz;
        vec2 q = channel - vec2(time * 17.,0.);
        float wave = sin(.071*q.x + .23*q.y) + .6*cos(.053*q.x - .37*q.y + time);
        float glint = sin(.19*q.x + .65*q.y + wave) + cos(.09*q.x - .27*q.y + wave);
        vec3 view = normalize(eye - vec3(p.x,0.,p.y));
        vec3 c = mix(vec3(.23,.79,.65),vec3(.015,.36,.40),smoothstep(.2,6.8,depth));
        c += vec3(.11,.22,.25) * pow(1.-abs(view.y),3.);
        c += vec3(.04,.068,.078) * wave + vec3(.43,.68,.63) * smoothstep(1.75,2.,glint);
        float foam = 1.-smoothstep(.05,.35,abs(depth-.44-.17*wave));
        c = mix(c,vec3(.82,1.,.88),.87*foam);
        // Independent expanding raindrop circles on the moving surface.
        vec2 cell = floor(p/18.);
        float seed = fract(sin(dot(cell,vec2(37.,91.))) * 8261.);
        float age = fract(seed + time*1.72);
        float r = length(fract(p/18.) - .5 + .28 * (vec2(seed,fract(seed*63.)) - .5));
        c += vec3(.52,.77,.79) * (1.-age) * (1.-smoothstep(.003,.033,abs(r-age*.32)));
        float fog = clamp((distance(eye,point)-${scene.fogStart}.)/(${scene.fogEnd - scene.fogStart}.),0.,1.);
        gl_FragColor = vec4(mix(c,horizon,fog),1.);
      }`,
  }, { attributes: ["position", "uv"], uniforms: ["viewProjection", "eye", "horizon", "time"] });
  water.setColor3("horizon", scene.fogColor);
  let elapsed = 0;
  scene.onBeforeRenderObservable.add(() => {
    elapsed += Math.min(0.1, scene.getEngine().getDeltaTime() / 1000);
    water.setVector3("eye", camera.position);
    water.setFloat("time", elapsed);
  });
  return (chunk: GroundMesh) => {
    if (chunk.getBoundingInfo().boundingBox.minimum.y >= 0) return;
    const vertices = chunk.getVerticesData(VertexBuffer.PositionKind)!;
    const faces = chunk.getIndices()!;
    const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
    const remap = new Map<number, number>();
    for (let i = 0; i < faces.length; i += 3) {
      if (vertices[faces[i] * 3 + 1] >= 0 && vertices[faces[i + 1] * 3 + 1] >= 0 &&
          vertices[faces[i + 2] * 3 + 1] >= 0) continue;
      for (let j = 0; j < 3; j++) {
        const index = faces[i + j];
        if (!remap.has(index)) {
          const x = vertices[index * 3] + chunk.position.x;
          const z = vertices[index * 3 + 2] + chunk.position.z;
          remap.set(index, positions.length / 3);
          positions.push(x, vertices[index * 3 + 1], z);
          uvs.push(...riverCoordinates(x, z));
        }
        indices.push(remap.get(index)!);
      }
    }
    const mesh = new Mesh("river-" + chunk.name, scene);
    const data = new VertexData();
    data.positions = positions;
    data.uvs = uvs;
    data.indices = indices;
    data.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.material = water;
    mesh.freezeWorldMatrix();
  };
}
