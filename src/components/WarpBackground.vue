<script setup>
// A slowly folding, painted-looking background drawn with WebGL2 (domain-warped noise).
// Ported to Vue from the "Warp" React component by Honest UI. Without WebGL2 the element
// keeps its CSS background colour, so nothing breaks. Stops while hidden or offscreen,
// and shows a still frame when the person prefers reduced motion.
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { Mesh, Program, Renderer, Triangle } from 'ogl'
import { FRAGMENT, VERTEX, warpUniforms } from '../lib/warpShader.js'

const props = defineProps({
  // Two to six colours, from the lowest to the highest noise value
  colors: { type: Array, default: () => ['#14161f', '#2c3552', '#6f7fa8', '#d9c8b4', '#f6efe6'] },
  pattern: { type: String, default: 'fbm' }, // 'fbm' | 'ridged' | 'marble'
  scale: { type: Number, default: 1 },
  octaves: { type: Number, default: 5 },
  warp: { type: Number, default: 1 },
  swirl: { type: Number, default: 0.3 },
  contrast: { type: Number, default: 1.1 },
  speed: { type: Number, default: 0.4 },
  paused: { type: Boolean, default: false },
  seed: { type: Number, default: 0 }, // a different starting point, so two warps side by side differ
})

const currentUniforms = () => warpUniforms(props)

const el = ref(null)
let cleanup = () => {}
let control = null

onMounted(() => {
  const container = el.value
  let renderer
  try {
    renderer = new Renderer({ webgl: 2, alpha: true, antialias: false, premultipliedAlpha: false, dpr: Math.min(window.devicePixelRatio || 1, 2) })
  } catch {
    return
  }
  if (!renderer.isWebgl2) return

  const gl = renderer.gl
  gl.clearColor(0, 0, 0, 0)
  const canvas = gl.canvas
  canvas.setAttribute('aria-hidden', 'true')
  Object.assign(canvas.style, { width: '100%', height: '100%', display: 'block' })

  const uniforms = { iTime: { value: 20 + props.seed * 7 }, iResolution: { value: [1, 1] } }
  for (const [name, value] of Object.entries(currentUniforms())) uniforms[name] = { value }

  let program
  try {
    program = new Program(gl, { vertex: VERTEX, fragment: FRAGMENT, uniforms, transparent: false, depthTest: false })
  } catch {
    return
  }
  container.appendChild(canvas)
  const mesh = new Mesh(gl, { geometry: new Triangle(gl), program })

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let time = 20 + props.seed * 7
  let raf = 0
  let lastFrame = 0
  let visible = true

  const draw = () => {
    uniforms.iTime.value = time
    renderer.render({ scene: mesh })
  }
  const frame = (now) => {
    // A long gap (tab switch) does not make the picture jump
    time += lastFrame ? Math.min((now - lastFrame) / 1000, 0.1) : 0
    lastFrame = now
    draw()
    raf = requestAnimationFrame(frame)
  }
  const stop = () => {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
  }
  const sync = () => {
    const run = !props.paused && !motion.matches && visible && !document.hidden
    if (run && !raf) {
      lastFrame = 0
      raf = requestAnimationFrame(frame)
    } else if (!run && raf) {
      stop()
      draw()
    }
  }
  const resize = () => {
    const rect = container.getBoundingClientRect()
    renderer.setSize(Math.max(1, Math.floor(rect.width)), Math.max(1, Math.floor(rect.height)))
    uniforms.iResolution.value = [gl.drawingBufferWidth, gl.drawingBufferHeight]
    draw()
  }

  control = {
    set(values) {
      for (const [name, value] of Object.entries(values)) uniforms[name].value = value
      if (!raf) draw()
    },
    sync,
  }

  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(container)
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  })
  seen.observe(container)
  document.addEventListener('visibilitychange', sync)
  motion.addEventListener('change', sync)
  resize()
  sync()

  cleanup = () => {
    stop()
    control = null
    resizeObserver.disconnect()
    seen.disconnect()
    document.removeEventListener('visibilitychange', sync)
    motion.removeEventListener('change', sync)
    program.remove()
    canvas.remove()
    // Free the context now: browsers allow only a few live WebGL contexts per page
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
})
onUnmounted(() => cleanup())

watch(
  () => [props.colors.join(','), props.pattern, props.scale, props.octaves, props.warp, props.swirl, props.contrast, props.speed],
  () => control?.set(currentUniforms()),
)
watch(() => props.paused, () => control?.sync())
</script>

<template>
  <div ref="el" class="warp" aria-hidden="true" />
</template>

<style scoped>
.warp {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
</style>
