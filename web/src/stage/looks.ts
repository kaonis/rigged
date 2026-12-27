/** How the two materials are drawn: painted wood by day, coloured glass by night. */
import * as THREE from 'three'
import type { Material } from '../material.ts'
import { SIDES } from '../paint.ts'

export type Look = {
  table: string
  sun: [colour: string, strength: number]
  sky: [colour: string, strength: number]
  /** How strongly the surroundings are reflected. */
  room: number
  block: THREE.Material
  /** Light that falls through the blocks onto the table. */
  pools: boolean
}

export const looks = (): Record<Material, Look> => ({
  wood: {
    table: '#1a35a0',
    sun: ['#fff0dc', 2.35],
    sky: ['#dff3ff', 0.5],
    room: 0.3,
    block: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, specularIntensity: 0.3 }),
    pools: false,
  },
  glass: {
    table: '#0d1238',
    sun: ['#cfdcff', 1.1],
    sky: ['#8fa6ff', 0.35],
    room: 0.35,
    block: glass(),
    pools: true,
  },
})

/**
 * Glass without real see-through, which phones can't draw fast enough. Each point follows one bent ray to the far
 * side of its cube, and the light there depends on how close to an edge it comes out. The colour is always that of
 * the side you look at, so a name in one colour stays in one colour.
 */
function glass(): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, specularIntensity: 1 })
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vOut; varying vec3 vEye;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vAt = position; vOut = normal;
        vEye = transpose(mat3(instanceMatrix)) * (cameraPosition - (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz);`,
      )
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vOut; varying vec3 vEye;')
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
        totalEmissiveRadiance += vColor.rgb * mix(vColor.rgb, vec3(1.0), 0.5 + 0.35 * edge) * lit;`,
      )
  }
  return m
}

/** The light that falls through each block onto the table, away from the sun, in the colour of the side on top. */
export function lightPools(places: THREE.InstancedBufferAttribute, most: number): THREE.InstancedMesh {
  const flat = new THREE.PlaneGeometry(2, 2)
  const material = new THREE.ShaderMaterial({
    uniforms: { paint: { value: SIDES.map((s) => new THREE.Color(s.colour)) } },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform vec3 paint[6];
      varying vec3 vPaint; varying vec2 vAt;
      void main() {
        vec3 up = vec3(instanceMatrix[0].y, instanceMatrix[1].y, instanceMatrix[2].y);
        vec3 plus = pow(max(up, 0.0), vec3(4.0)), minus = pow(max(-up, 0.0), vec3(4.0));
        vec3 all = paint[0] * plus.x + paint[1] * minus.x + paint[2] * plus.y + paint[3] * minus.y + paint[4] * plus.z + paint[5] * minus.z;
        vec3 at = instanceMatrix[3].xyz;
        float high = max(0.0, at.y - 0.5);
        vPaint = at.y < 0.0 ? vec3(0.0) : all / (dot(plus + minus, vec3(1.0)) * (1.0 + high * high * 0.25));
        vAt = position.xy;
        vec2 away = vec2(0.794, 0.607);
        vec2 middle = at.xz + away * (0.6 + high * 0.68);
        vec2 spot = middle + away * position.x * (1.05 + 0.2 * high) + vec2(-away.y, away.x) * position.y * (0.8 + 0.2 * high);
        gl_Position = projectionMatrix * viewMatrix * vec4(spot.x, 0.012, spot.y, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vPaint; varying vec2 vAt;
      void main() {
        float across = 1.0 - smoothstep(0.35, 1.0, abs(vAt.y));
        float along = smoothstep(-1.0, -0.5, vAt.x) * (1.0 - smoothstep(-0.3, 1.0, vAt.x));
        gl_FragColor = vec4(vPaint * 0.4 * across * along, 1.0);
        #include <colorspace_fragment>
      }`,
  })
  const pools = new THREE.InstancedMesh(flat, material, most)
  pools.instanceMatrix = places
  pools.frustumCulled = false
  return pools
}
