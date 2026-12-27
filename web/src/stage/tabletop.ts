/** Lets the page around the table set its colour, and carry a pool of light across the edge. */
import * as THREE from 'three'

export class Tabletop {
  private a = { value: new THREE.Color('#1a35a0') }
  private b = { value: new THREE.Color('#1a35a0') }
  private middle = { value: new THREE.Vector2() }
  private far = { value: -1 }
  private pool = { value: new THREE.Vector4(0, 0, 1, 1) }
  private lit = { value: 0 }

  constructor(table: THREE.Material) {
    const { a, b, middle, far, pool, lit } = this
    table.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { tableA: a, tableB: b, middle, far, pool, lit })
      s.fragmentShader = `uniform vec3 tableA; uniform vec3 tableB; uniform vec2 middle; uniform float far; uniform vec4 pool; uniform float lit;\n${s.fragmentShader}`
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(tableA, tableB, step(distance(gl_FragCoord.xy, middle), far));')
        // Screened over the finished colour, as the page does it with its own half. Only on the table: the blocks keep their colours.
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
          float out_ = length((gl_FragCoord.xy - pool.xy) / pool.zw);
          vec4 light = out_ < 0.48 ? mix(vec4(92.0, 122.0, 255.0, 127.5), vec4(58.0, 86.0, 235.0, 61.2), out_ / 0.48) : vec4(58.0, 86.0, 235.0, 61.2 * max(0.0, (1.0 - out_) / 0.52));
          light /= 255.0;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, 1.0 - (1.0 - gl_FragColor.rgb) * (1.0 - light.rgb), light.a * lit);`,
        )
    }
  }

  /** Colours from 0 to 1, linear. Inside the circle the table has the second one. In pixels from the bottom left, as the graphics card counts. */
  paint(a: number[], b: number[], x: number, y: number, far: number) {
    this.a.value.setRGB(a[0], a[1], a[2])
    this.b.value.setRGB(b[0], b[1], b[2])
    this.middle.value.set(x, y)
    this.far.value = far
  }

  glow(x: number, y: number, w: number, h: number, on: number) {
    this.pool.value.set(x, y, w, h)
    this.lit.value = on
  }
}
