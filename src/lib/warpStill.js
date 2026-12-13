// Still pictures of the warp background, for small spots such as account marks. Browsers
// allow only a few live WebGL canvases per page, so these all share one hidden canvas and
// become ordinary images (data URLs, kept per colour set and size). Without WebGL2 it
// returns null and the spot keeps its plain background colour.
import { FRAGMENT, VERTEX, warpUniforms } from './warpShader.js'

const cache = new Map()
let shared // { gl, canvas, program, loc } once made; false when WebGL2 is missing

function setup() {
  if (shared !== undefined) return shared
  shared = false
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true })
  if (!gl) return shared
  const compile = (type, source) => {
    const s = gl.createShader(type)
    gl.shaderSource(s, source)
    gl.compileShader(s)
    return s
  }
  const program = gl.createProgram()
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.bindAttribLocation(program, 0, 'position')
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return shared
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const loc = (name) => gl.getUniformLocation(program, name)
  shared = { gl, canvas, loc }
  return shared
}

// options: the WarpBackground props (colors, scale, swirl, contrast, ...) plus size in CSS px
// and seed (where in the movement the picture is taken).
export function warpStill({ size = 40, seed = 0, ...options }) {
  const key = JSON.stringify([size, seed, options])
  if (cache.has(key)) return cache.get(key)
  const s = setup()
  if (!s) return null
  const { gl, canvas, loc } = s
  const px = Math.round(size * Math.min(window.devicePixelRatio || 1, 2))
  canvas.width = px
  canvas.height = px
  gl.viewport(0, 0, px, px)
  const u = warpUniforms(options)
  gl.uniform2f(loc('iResolution'), px, px)
  gl.uniform1f(loc('iTime'), 20 + seed * 7)
  gl.uniform3fv(loc('uColors'), u.uColors.flat())
  for (const name of ['uCount', 'uPattern', 'uOctaves']) gl.uniform1i(loc(name), u[name])
  for (const name of ['uScale', 'uWarp', 'uSwirl', 'uContrast', 'uSpeed']) gl.uniform1f(loc(name), u[name])
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  const url = canvas.toDataURL()
  cache.set(key, url)
  return url
}
