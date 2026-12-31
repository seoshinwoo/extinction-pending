import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Scene } from "@babylonjs/core/scene";
import { createRandom } from "../../MapLayout";

export interface HotRock {
  mesh: Mesh;
  trail: Mesh;
}

const UP = Vector3.Up();

/** The body tumbles independently. Only the exhaust follows the direction of travel. */
export function orientTrail(rock: HotRock, velocity: Vector3, stretch: number) {
  const trail = rock.trail;
  trail.position.copyFrom(rock.mesh.position);
  trail.scaling.y = trail.scaling.x * stretch;
  Quaternion.FromUnitVectorsToRef(
    UP,
    velocity.normalizeToNew().negate(),
    trail.rotationQuaternion!,
  );
}

/** Shared meshes and shaders. No particle emitter, light or texture per projectile. */
export class HotRockFactory {
  private readonly bodies: Mesh[] = [];
  private readonly wake: Mesh;
  private readonly flame: ShaderMaterial;
  private time = 0;
  constructor(scene: Scene, kind: "meteor" | "volcanic-bomb") {
    const meteor = kind === "meteor";
    const material = createCrust(scene, meteor);
    this.flame = createFlame(scene, meteor);
    this.wake = createWake(scene, this.flame);
    this.wake.setEnabled(false);
    for (let j = 0; j < 3; j++) {
      const mesh = MeshBuilder.CreateIcoSphere(
        kind + "-source",
        { subdivisions: 2, flat: true },
        scene,
      );
      const p = mesh.getVerticesData(VertexBuffer.PositionKind)!;
      // Deform by position so that duplicated vertices of neighbouring facets stay welded.
      for (let i = 0; i < p.length; i += 3) {
        const k =
          1 +
          0.112 *
            Math.sin(p[i] * 5 + p[i + 1] * 3.2 + j * 11) *
            Math.cos(p[i + 2] * 4.8 + p[i + 1] * 2);
        p[i] *= k * (meteor ? 1 : 1.11);
        p[i + 1] *= k * (meteor ? 0.98 : 0.86);
        p[i + 2] *= k;
      }
      const normals: number[] = [];
      VertexData.ComputeNormals(p, mesh.getIndices()!, normals);
      mesh.setVerticesData(VertexBuffer.PositionKind, p);
      mesh.setVerticesData(VertexBuffer.NormalKind, normals);
      mesh.material = material;
      mesh.isPickable = false;
      mesh.setEnabled(false);
      this.bodies.push(mesh);
    }
  }
  update(dt: number) {
    this.time += dt;
    this.flame.setFloat("time", this.time);
  }
  create(radius: number): HotRock {
    const body = this.bodies[Math.floor(Math.random() * this.bodies.length)];
    const mesh = body.clone(body.name.replace("-source", ""));
    mesh.setEnabled(true);
    mesh.scaling.setAll(radius);
    mesh.metadata = { heat: 1 };
    const trail = this.wake.clone(mesh.name + "-fire");
    trail.setEnabled(true);
    trail.scaling.setAll(radius);
    trail.rotationQuaternion = Quaternion.Identity();
    return { mesh, trail };
  }
}

function createCrust(scene: Scene, meteor: boolean) {
  const material = new ShaderMaterial(
    "basalt",
    scene,
    {
      vertexSource: `
      precision highp float;
      attribute vec3 position,normal;
      uniform mat4 world,worldViewProjection;
      varying vec3 pos,n;
      void main(){
        pos=position;
        n=normalize(mat3(world)*normal);
        gl_Position=worldViewProjection*vec4(position,1.);
      }`,
      fragmentSource: `
      precision highp float;
      varying vec3 pos,n;
      uniform float heat,meteor;
      void main(){
        // The two closest plates on a sphere define a continuous fracture,
        // including across the pole and the duplicated flat-shaded vertices.
        vec3 p=normalize(pos+.045*sin(pos.zxy*9.+pos.yzx*5.));
        float a=-2.,b=-2.;
        for(int i=0;i<16;i++){
          float h=float(i)*.125-.9375;
          float t=float(i)*2.39996;
          vec3 s=vec3(cos(t)*sqrt(1.-h*h),h,sin(t)*sqrt(1.-h*h));
          float d=dot(s,p)+.032*sin(31.*h);
          b=max(b,min(a,d));
          a=max(a,d);
        }
        float line=(a-b)*(1.26-.25*meteor+.51*sin(dot(pos,vec3(7.,4.,-2.))));
        float lit=.5+.5*dot(n,vec3(-.36,.78,.51));
        vec3 stone=mix(vec3(.106,.077,.115),vec3(.32,.245,.28),lit);
        float edge=1.-smoothstep(.036,.129,line);
        float crack=1.-smoothstep(.008,.032,line);
        vec3 glow=mix(vec3(.97,.21,.032),vec3(1.,.45,.035),meteor);
        vec3 color=mix(stone,glow,edge*heat*.87);
        color=mix(color,vec3(1.,.73+.19*meteor,.24+.27*meteor),crack*heat);
        gl_FragColor=vec4(color,1.);
      }`,
    },
    {
      attributes: ["position", "normal"],
      uniforms: ["world", "worldViewProjection", "heat", "meteor"],
    },
  );
  material.setFloat("meteor", meteor ? 1 : 0);
  material.onBindObservable.add((mesh) =>
    material.getEffect().setFloat("heat", mesh?.metadata?.heat ?? 1),
  );
  return material;
}

// Tapered, asymmetric tongues and detached embers share one draw call.
function createWake(scene: Scene, material: ShaderMaterial) {
  const random = createRandom(0xb451);
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  for (let i = 0; i < 26; i++) {
    const angle = i * 2.4,
      spark = i >= 8;
    const r = i === 0 ? 0 : spark ? 1 + random() * 0.94 : 0.68;
    const base = i === 0 ? 1.04 : spark ? 0.036 + random() * 0.062 : 0.32 + random() * 0.25;
    const height = i === 0 ? 4.9 : spark ? 5.4 : 1.7 + random() * 2.4;
    const sides = i === 0 ? 8 : spark ? 3 : 5;
    const phase = random() * Math.PI * 2;
    for (const [j, f] of (spark ? [0, 0.46, 1] : [0, 0.21, 0.58, 1]).entries()) {
      const radius = base * (spark ? (j === 1 ? 1 : 0) : [0.74, 1, 0.55, 0][j]);
      const spread = r * (1 + f * 0.32);
      const offset = positions.length / 3;
      for (let k = 0; k < sides; k++) {
        const a = (k * Math.PI * 2) / sides;
        positions.push(
          Math.cos(angle) * spread + Math.cos(a) * radius,
          height * f,
          Math.sin(angle) * spread + Math.sin(a) * radius,
        );
        uvs.push(phase, spark ? 2 + f : f);
        if (j > 0) {
          const m = offset + k,
            n = offset + ((k + 1) % sides);
          indices.push(m - sides, m, n, n, n - sides, m - sides);
        }
      }
    }
  }
  const mesh = new Mesh("fire-source", scene);
  const data = new VertexData();
  data.positions = positions;
  data.uvs = uvs;
  data.indices = indices;
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}

function createFlame(scene: Scene, meteor: boolean) {
  const flame = new ShaderMaterial(
    "rock-wake",
    scene,
    {
      vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 world,worldViewProjection;
      uniform float time,meteor;
      varying vec4 color;
      void main(){
        vec3 p=position;
        float phase=uv.x+world[0].x*.43;
        float t=time*12.+phase;
        if(uv.y>1.){
          float u=fract(time*.98+phase*3.7);
          p.y=5.4*u+(uv.y-2.)*.44;
          p.xz*=.72+u*.55;
          color=vec4(1.,.75-.48*u,.09,1.-u*u);
        }else{
          float f=uv.y;
          p.y*=1.+.13*sin(t)+.065*sin(t*2.2);
          p.xz+=f*vec2(sin(t*.8-f*5.),cos(t*.72-f*4.))*.48;
          vec3 rgb=mix(vec3(1.,.95,.37),vec3(1.,.49,.035),smoothstep(.09,.48,f));
          rgb=mix(rgb,vec3(.97,.17,.045),smoothstep(.36,.76,f));
          rgb.g*=.68+.32*meteor;
          color=vec4(rgb,(.74+.21*meteor)*(.99-.96*smoothstep(.36,1.,f)));
        }
        p.xz*=.76+.24*meteor;
        p.y+=.3*(1.-meteor);
        gl_Position=worldViewProjection*vec4(p,1.);
      }`,
      fragmentSource: `
      precision highp float;
      varying vec4 color;
      void main(){gl_FragColor=color;}`,
    },
    {
      attributes: ["position", "uv"],
      uniforms: ["world", "worldViewProjection", "time", "meteor"],
      needAlphaBlending: true,
    },
  );
  flame.setFloat("meteor", meteor ? 1 : 0);
  flame.backFaceCulling = false;
  return flame;
}

// The same short burst for both kinds of impact, at the scale of the rock.
// One mesh includes the flash, ballistic chips, sparks and expanding ash.
export class ImpactBursts {
  private readonly source: Mesh;
  private readonly active: Mesh[] = [];
  constructor(scene: Scene) {
    const material = new ShaderMaterial(
      "impact",
      scene,
      {
        vertexSource: `
        precision highp float;
        attribute vec3 position;
        attribute vec2 uv;
        uniform mat4 worldViewProjection;
        uniform float age;
        varying vec4 color;
        void main(){
          float id=uv.x,k=uv.y,t=age;
          vec2 dir=vec2(sin(id*2.4),cos(id*2.4));
          vec3 p=position;
          if(id<1.){
            p*=1.9*sin(3.14159*min(1.,t*4.));
            p.y+=.74;
            color=vec4(1.,.96-t*1.6,.52-t,1.-smoothstep(.04,.24,t));
          }else if(id<13.){
            float r=(.7+k*.64)*(.48+2.8*t);
            p*= (.32+k*.65)*(.62+1.9*t);
            p+=vec3(dir.x*r,.17+(.87+k*2.6)*t,dir.y*r);
            vec3 ash=mix(vec3(.46,.34,.32),vec3(.68,.59,.51),k+position.y*.24);
            color=vec4(mix(vec3(1.,.58+k*.22,.065),ash,smoothstep(.05,.33,t)),.64*smoothstep(.012,.16,t)*(1.-smoothstep(.12,.9,t)));
          }else{
            float r=(2.+k*5.4)*t;
            float h=.34+(4.+fract(k*5.1)*5.)*t-10.*t*t;
            bool spark=id>24.;
            p*=spark?.054:(.1+k*.16);
            if(spark) p.y*=2.6;
            p+=vec3(dir.x*r,h,dir.y*r);
            vec3 rock=vec3(.23,.15,.16)+position.y*.072;
            color=vec4(spark?vec3(1.,.8-.58*t,.076):mix(vec3(1.,.37,.04),rock,smoothstep(.03,.44,t)),(1.-smoothstep(.44,.93,t))*smoothstep(-.1,.19,h));
          }
          gl_Position=worldViewProjection*vec4(p,1.);
        }`,
        fragmentSource: `precision highp float;varying vec4 color;void main(){gl_FragColor=color;}`,
      },
      {
        attributes: ["position", "uv"],
        uniforms: ["age", "worldViewProjection"],
        needAlphaBlending: true,
      },
    );
    material.onBindObservable.add((mesh) =>
      material.getEffect().setFloat("age", mesh?.metadata.age ?? 0),
    );
    const shape = VertexData.CreateIcoSphere({ subdivisions: 1, flat: true });
    const positions: number[] = [],
      indices: number[] = [],
      uvs: number[] = [];
    const random = createRandom(106);
    for (let i = 0; i < 49; i++) {
      const offset = positions.length / 3;
      positions.push(...shape.positions!);
      for (const idx of shape.indices!) indices.push(idx + offset);
      const k = random();
      for (let j = offset; j < positions.length / 3; j++) uvs.push(i, k);
    }
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.uvs = uvs;
    this.source = new Mesh("impact-source", scene);
    data.applyToMesh(this.source);
    this.source.material = material;
    this.source.isPickable = false;
    this.source.setEnabled(false);
  }
  spawn(at: Vector3, radius: number) {
    const mesh = this.source.clone("rock-impact");
    mesh.setEnabled(true);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.position.copyFrom(at);
    mesh.scaling.setAll(radius);
    mesh.metadata = { age: 0 };
    this.active.push(mesh);
  }
  update(dt: number) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const mesh = this.active[i];
      mesh.metadata.age += dt / 0.92;
      if (mesh.metadata.age >= 1) {
        mesh.dispose();
        this.active.splice(i, 1);
      }
    }
  }
}
