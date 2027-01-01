import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Vector2 } from "@babylonjs/core/Maths/math.vector";
import { gameAudio } from "../../GameAudio";
import { createWarningGround, fitWarning } from "../../GroundWarning";
import type { MapContext } from "../../MapDefinition";
import { smoothstep } from "../../MapLayout";
import type { Player } from "../../Player";
import type { Terrain } from "../../Terrain";
import { inCavern, TREE_RADIUS, TREES } from "./Layout";
import { createTornado } from "./Tornado";
import wind from "./wind.m4a";

const RADIUS = 42;
const REACH = 325;
const SPEED = 83;
const DURATION = 7.6;

// Draw the contact circle and the next stretch of the storm's track on the
// same triangles that the dinosaur walks on, including the sides of gullies.
function createTrack({ scene }: MapContext) {
  const material = new ShaderMaterial(
    "storm-track",
    scene,
    {
      vertexSource: `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec2 offset;
      void main() {
        offset = position.xz;
        gl_Position = worldViewProjection * vec4(position + vec3(0.,.016,0.),1.);
      }`,
      fragmentSource: `
      precision highp float;
      varying vec2 offset;
      uniform vec2 heading, shelter;
      uniform float age, strength, remaining;
      void main() {
        float d = length(offset);
        float forward = dot(offset, heading);
        float lateral = abs(dot(offset,vec2(heading.y,-heading.x)));
        float ring = 1.-smoothstep(.03,.085,abs(d-strength));
        float trace = smoothstep(.98,1.18,forward)*(1.-smoothstep(1.,remaining,forward));
        float chevron = fract(forward + lateral*.61 - age*1.8);
        float arrow = (1.-smoothstep(.06,.16,abs(chevron-.5)))*(1.-smoothstep(.3,.75,lateral));
        float sides = 1.-smoothstep(.01,.054,abs(lateral-1.));
        float mask = max(ring,trace*max(sides,arrow));
        float alpha = max(mask, .30*(1.-smoothstep(.86,1.,d)));
        if (alpha < .01) discard;
        vec3 warning = vec3(1.,.18+.51*mask,.10+.24*mask);
        vec3 protectedArea = vec3(.13+.43*mask,1.,.76);
        float safe = step(length(offset-shelter),${TREE_RADIUS / RADIUS});
        gl_FragColor = vec4(mix(warning,protectedArea,safe), alpha*strength);
      }`,
    },
    {
      attributes: ["position"],
      uniforms: ["worldViewProjection", "age", "heading", "remaining", "strength", "shelter"],
      needAlphaBlending: true,
    },
  );
  material.zOffset = -2;
  const track = createWarningGround(scene, material, REACH + RADIUS);
  track.setEnabled(false);
  return { track, material };
}

export function createTwister(context: MapContext, terrain: Terrain) {
  const { camera, scene } = context;
  const vortex = createTornado(scene, "meadow-twister", 236, RADIUS);
  const { position } = vortex;
  const { track, material } = createTrack(context);
  const heading = new Vector2();
  const shelter = new Vector2();
  const voice = gameAudio.createSpatialLoop("meteorImpact");
  voice.element.src = wind;
  voice.element.loop = false;
  voice.element.onended = voice.element.onerror = () => voice.setActive(false);
  scene.onDisposeObservable.addOnce(() => voice.dispose());
  vortex.setStrength(0);
  let age = -4;
  let hit = false;

  function clear(x: number, z: number): boolean {
    const { minX, maxX, minZ, maxZ } = terrain.playableBounds;
    return x >= minX && x <= maxX && z >= minZ && z <= maxZ && !inCavern(x, z);
  }

  // Lock the line at formation. Try other bearings at cliffs and map edges.
  // A sidestep after the funnel appears is always enough to evade it.
  function launch(x: number, z: number): boolean {
    const initial = camera.alpha + (Math.random() < 0.5 ? -1 : 1) * (0.21 + Math.random() * 0.21);
    for (let i = 0; i < 16; i++) {
      const a = initial + i * 2.4;
      heading.set(Math.cos(a), Math.sin(a));
      const sx = x - REACH * heading.x,
        sz = z - REACH * heading.y;
      let distance = 0;
      while (distance <= REACH && clear(sx + heading.x * distance, sz + heading.y * distance)) distance += 10;
      if (distance <= REACH) continue;
      position.set(sx, terrain.getHeightAt(sx, sz), sz);
      material.setVector2("heading", heading);
      track.setEnabled(true);
      voice.setPosition(position);
      voice.element.currentTime = 0;
      voice.setActive(true);
      hit = false;
      return true;
    }
    return false;
  }

  function stop(): void {
    vortex.setStrength(0);
    track.setEnabled(false);
    voice.setActive(false);
    age = -3.5 - Math.random() * 2;
  }

  return (dt: number, player: Player) => {
    const { x, z } = player.mesh.position;
    if (inCavern(x, z)) {
      if (age >= 0) stop();
      return;
    }
    const wasIdle = age < 0;
    age += dt;
    if (age < 0) return;
    if (wasIdle && !launch(x, z)) {
      age = -1;
      return;
    }
    const distance = Math.min(age, dt) * SPEED;
    position.x += heading.x * distance;
    position.z += heading.y * distance;
    if (age >= DURATION || !clear(position.x, position.z)) {
      stop();
      return;
    }
    position.y = terrain.getHeightAt(position.x, position.z);
    const strength = smoothstep(0, 0.85, age) * smoothstep(0, 1.3, DURATION - age);
    vortex.setStrength(strength);
    voice.setPosition(position);
    fitWarning(track, position, RADIUS, terrain);
    // Match the shared shelter test at the edge of the canopy, even when
    // the danger circle is only partly under a tree.
    const tree = TREES.find((t) => {
      const dx = t.x - position.x,
        dz = t.z - position.z;
      const d = Math.max(0, Math.min(REACH, dx * heading.x + dz * heading.y));
      return (dx - d * heading.x) ** 2 + (dz - d * heading.y) ** 2 < (TREE_RADIUS + RADIUS) ** 2;
    });
    if (tree) shelter.set((tree.x - position.x) / RADIUS, (tree.z - position.z) / RADIUS);
    else shelter.set(100, 100);
    material.setVector2("shelter", shelter);
    material.setFloat("remaining", Math.max(1.01, Math.min(REACH, (DURATION - age) * SPEED) / RADIUS));
    material.setFloat("age", age);
    material.setFloat("strength", strength);
    if (!hit && Math.hypot(x - position.x, z - position.z) < RADIUS * strength && !terrain.isUnderMeteorShelter(x, z)) {
      player.takeDamage(1);
      hit = true;
    }
    return position;
  };
}
