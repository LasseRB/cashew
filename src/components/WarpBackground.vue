<script setup>
// A slowly folding, painted-looking background drawn with WebGL2 (domain-warped noise).
// Ported to Vue from the "Warp" React component by Honest UI. Without WebGL2 the element
// keeps its CSS background colour, so nothing breaks. Stops while hidden or offscreen,
// and shows a still frame when the person prefers reduced motion.
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { Mesh, Program, Renderer, Triangle } from 'ogl'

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
})

const MAX_COLORS = 6
const PATTERNS = { fbm: 0, ridged: 1, marble: 2 }

const VERTEX = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 iResolution;
uniform float iTime;
uniform vec3 uColors[${MAX_COLORS}];
uniform int uCount;
uniform int uPattern;
uniform int uOctaves;
uniform float uScale;
uniform float uWarp;
uniform float uSwirl;
uniform float uContrast;
uniform float uSpeed;
out vec4 fragColor;

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
}
float gnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash22(i), f);
  float b = dot(hash22(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(hash22(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(hash22(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
mat2 rot2(float a) { float s = sin(a); float c = cos(a); return mat2(c, -s, s, c); }
vec3 toLinear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
vec3 toGamma(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }

vec3 palette(float x) {
  float scaled = clamp(x, 0.0, 1.0) * float(uCount - 1);
  int index = int(floor(scaled));
  vec3 a = uColors[0];
  vec3 b = uColors[0];
  for (int i = 0; i < ${MAX_COLORS}; i++) {
    if (i == index) a = uColors[i];
    if (i == min(index + 1, uCount - 1)) b = uColors[i];
  }
  return mix(toLinear(a), toLinear(b), smoothstep(0.0, 1.0, fract(scaled)));
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  mat2 turn = rot2(0.6);
  for (int i = 0; i < 8; i++) {
    if (i >= uOctaves) break;
    float n = gnoise(p);
    if (uPattern == 1) { n = 1.0 - abs(n) * 1.7; n = n * n; }
    sum += amp * n;
    norm += amp;
    p = turn * p * 2.02 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return sum / max(norm, 1e-4);
}

void main() {
  vec2 uv = gl_FragCoord.xy / iResolution.xy;
  float aspect = iResolution.x / iResolution.y;
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * uScale * 1.5;
  float t = iTime * uSpeed;
  float warpAmount = uWarp;
  if (uPattern == 1) { p *= 0.6; warpAmount *= 0.55; }

  vec2 q = vec2(fbm(p + t * 0.07), fbm(p + vec2(5.2, 1.3) - t * 0.06));
  q = rot2(uSwirl * 3.1416 * (0.5 + q.x)) * q;
  vec2 r = vec2(
    fbm(p + 2.6 * warpAmount * q + vec2(1.7, 9.2) + t * 0.09),
    fbm(p + 2.6 * warpAmount * q + vec2(8.3, 2.8) - t * 0.05)
  );
  float v = fbm(p + 2.6 * warpAmount * r);

  float value;
  if (uPattern == 2) {
    float bands = sin((p.x * 0.7 + p.y) * 2.6 + v * 7.0 + t * 0.15);
    value = 1.0 - pow(1.0 - abs(bands), 5.0) * 0.9;
    value = mix(value, value * (0.85 + 0.3 * (v + 0.5)), 0.5);
  } else if (uPattern == 1) {
    value = v * 1.5 - 0.35;
  } else {
    value = v * 1.25 + 0.5;
  }
  value = clamp((value - 0.5) * uContrast + 0.5, 0.0, 1.0);

  vec3 color = palette(value);
  color *= 0.9 + 0.25 * clamp(length(q) * 1.6, 0.0, 1.0);
  fragColor = vec4(clamp(toGamma(color), 0.0, 1.0), 1.0);
}
`

// '#rgb', '#rrggbb' or '#rrggbbaa' to 0–1 channels; anything else is white
function parseHex(hex) {
  const v = String(hex).trim().replace(/^#/, '')
  const full = v.length === 3 || v.length === 4 ? [...v].map((c) => c + c).join('') : v
  if (!/^[\da-f]{6}([\da-f]{2})?$/i.test(full)) return [1, 1, 1]
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
}

function currentUniforms() {
  const list = (props.colors.length ? props.colors : ['#000', '#fff']).slice(0, MAX_COLORS).map(parseHex)
  const count = list.length
  while (list.length < MAX_COLORS) list.push(list[list.length - 1])
  return {
    uColors: list,
    uCount: Math.max(2, count),
    uPattern: PATTERNS[props.pattern] ?? 0,
    uOctaves: Math.round(Math.min(8, Math.max(1, props.octaves))),
    uScale: Math.max(0.05, props.scale),
    uWarp: props.warp,
    uSwirl: props.swirl,
    uContrast: props.contrast,
    uSpeed: props.speed,
  }
}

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

  const uniforms = { iTime: { value: 20 }, iResolution: { value: [1, 1] } }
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
  let time = 20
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
