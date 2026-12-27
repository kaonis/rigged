/** How the two materials are drawn, by day and by night. */
import * as THREE from 'three'
import type { Material } from '../material.ts'
import { SIDES } from '../paint.ts'

export type Look = {
  table: string
  sun: [colour: string, strength: number]
  sky: [colour: string, strength: number]
  /** How strongly the surroundings are reflected. */
  room: number
  /** Light that falls through the blocks onto the table. */
  pools: boolean
}

export const LOOKS: Record<Material, { day: Look; night: Look }> = {
  wood: {
    day: { table: '#1a35a0', sun: ['#fff0dc', 2.35], sky: ['#dff3ff', 0.5], room: 0.3, pools: false },
    // One warm lamp.
    night: { table: '#111b5c', sun: ['#ffe4c0', 2.45], sky: ['#8fa6ff', 0.3], room: 0.16, pools: false },
  },
  glass: {
    day: { table: '#1a35a0', sun: ['#fff0dc', 1.7], sky: ['#dff3ff', 0.5], room: 0.4, pools: true },
    night: { table: '#0d1238', sun: ['#cfdcff', 1.1], sky: ['#8fa6ff', 0.35], room: 0.35, pools: true },
  },
}

/** Where the light that runs through a finished name is now, from left to right. */
export const shine = { value: -1e3 }

export const blockMaterials = (): Record<Material, THREE.Material> => ({ wood: wood(), glass: glass() })

const SHINE = 'float run = (vAcross - shine) / 3.2; totalEmissiveRadiance += (vColor.rgb * 0.75 + 0.2) * exp(-run * run);'

function wood(): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, specularIntensity: 0.3 })
  m.onBeforeCompile = (s) => {
    s.uniforms.shine = shine
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vAcross;').replace('#include <project_vertex>', '#include <project_vertex>\nvAcross = (modelMatrix * instanceMatrix * vec4(position, 1.0)).x;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAcross; uniform float shine;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${SHINE}`)
  }
  return m
}

/**
 * Glass without real see-through, which phones can't draw fast enough. Each point follows one bent ray to the far
 * side of its cube, and the light there depends on how close to an edge it comes out. The colour is always that of
 * the side you look at, so a name in one colour stays in one colour.
 */
function glass(): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, specularIntensity: 1 })
  m.onBeforeCompile = (s) => {
    s.uniforms.shine = shine
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vOut; varying vec3 vEye; varying float vAcross;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vAt = position; vOut = normal;
        vec3 inWorld = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        vAcross = inWorld.x;
        vEye = transpose(mat3(instanceMatrix)) * (cameraPosition - inWorld);`,
      )
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vOut; varying vec3 vEye; varying float vAcross; uniform float shine;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.3;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 ray = refract(-normalize(vEye), normalize(vOut), 1.0 / 1.45);
        ray += vec3(equal(ray, vec3(0.0))) * 1e-4;
        vec3 far = (0.5 * sign(ray) - vAt) / ray;
        vec3 end = abs(vAt + ray * max(0.0, min(far.x, min(far.y, far.z))));
        float edge = end.x + end.y + end.z - max(end.x, max(end.y, end.z)) - min(end.x, min(end.y, end.z));
        vec3 near = abs(vAt);
        float rim = near.x + near.y + near.z - max(near.x, max(near.y, near.z)) - min(near.x, min(near.y, near.z));
        float lit = 0.52 + 0.3 * smoothstep(0.3, 0.36, edge) + 0.5 * smoothstep(0.38, 0.45, rim);
        totalEmissiveRadiance += vColor.rgb * mix(vColor.rgb, vec3(1.0), 0.5 + 0.35 * edge) * lit;
        ${SHINE}`,
      )
  }
  return m
}

/** The spot on the table under the lamp (x, z), and how much the lamp hangs there instead of in its usual place far away. */
export const lampSpot = { value: new THREE.Vector3(0, 0, 0) }

/** The light that falls through each block onto the table, away from the sun, in the colour of the side on top. */
export function lightPools(places: THREE.InstancedBufferAttribute, most: number): THREE.InstancedMesh {
  const flat = new THREE.PlaneGeometry(2, 2)
  const material = new THREE.ShaderMaterial({
    uniforms: { paint: { value: SIDES.map((s) => new THREE.Color(s.colour)) }, shine, lampSpot },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform vec3 paint[6]; uniform float shine; uniform vec3 lampSpot;
      varying vec3 vPaint; varying vec2 vAt; varying float vLong;
      void main() {
        vec3 up = vec3(instanceMatrix[0].y, instanceMatrix[1].y, instanceMatrix[2].y);
        vec3 plus = pow(max(up, 0.0), vec3(4.0)), minus = pow(max(-up, 0.0), vec3(4.0));
        vec3 all = paint[0] * plus.x + paint[1] * minus.x + paint[2] * plus.y + paint[3] * minus.y + paint[4] * plus.z + paint[5] * minus.z;
        vec3 at = instanceMatrix[3].xyz;
        float high = max(0.0, at.y - 0.5);
        vPaint = at.y < 0.0 ? vec3(0.0) : all / (dot(plus + minus, vec3(1.0)) * (1.0 + high * high * 0.25));
        float run = (at.x - shine) / 3.2;
        vPaint *= 1.0 + 1.4 * exp(-run * run);
        vAt = position.xy;
        // Every block has its own direction, away from the lamp. Right under the lamp the light is short and round, so it never spins.
        vec2 off = (at.xz - lampSpot.xy) / 20.0;
        vec2 slant = mix(vec2(0.794, 0.607), off * 1.2 / sqrt(1.0 + dot(off, off)), lampSpot.z);
        float far = length(slant);
        vec2 away = far > 0.001 ? slant / far : vec2(1.0, 0.0);
        vLong = smoothstep(0.1, 0.75, far);
        vec2 middle = at.xz + slant * (0.6 + high * 0.68);
        vec2 spot = middle + away * position.x * (mix(0.8, 1.05, vLong) + 0.2 * high) + vec2(-away.y, away.x) * position.y * (0.8 + 0.2 * high);
        gl_Position = projectionMatrix * viewMatrix * vec4(spot.x, 0.012, spot.y, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vPaint; varying vec2 vAt; varying float vLong;
      void main() {
        float across = 1.0 - smoothstep(0.35, 1.0, abs(vAt.y));
        float along = smoothstep(-1.0, -0.5, vAt.x) * (1.0 - smoothstep(-0.3, 1.0, vAt.x));
        gl_FragColor = vec4(vPaint * 0.4 * mix(1.0 - smoothstep(0.35, 1.0, length(vAt)), across * along, vLong), 1.0);
        #include <colorspace_fragment>
      }`,
  })
  const pools = new THREE.InstancedMesh(flat, material, most)
  pools.instanceMatrix = places
  pools.frustumCulled = false
  return pools
}
