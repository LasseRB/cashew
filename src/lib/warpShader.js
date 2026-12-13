// The warp shader: domain-warped noise painted with two to six colours. Shared by the
// moving background (WarpBackground.vue) and the still pictures (warpStill.js).
// Ported from the "Warp" React component by Honest UI.

export const MAX_COLORS = 6
export const PATTERNS = { fbm: 0, ridged: 1, marble: 2 }

export const VERTEX = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`

export const FRAGMENT = `#version 300 es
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
export function parseHex(hex) {
  const v = String(hex).trim().replace(/^#/, '')
  const full = v.length === 3 || v.length === 4 ? [...v].map((c) => c + c).join('') : v
  if (!/^[\da-f]{6}([\da-f]{2})?$/i.test(full)) return [1, 1, 1]
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
}


// Uniform values for a set of options (the same props WarpBackground takes)
export function warpUniforms({ colors, pattern = 'fbm', scale = 1, octaves = 5, warp = 1, swirl = 0.3, contrast = 1.1, speed = 0.4 }) {
  const list = (colors?.length ? colors : ['#000', '#fff']).slice(0, MAX_COLORS).map(parseHex)
  const count = list.length
  while (list.length < MAX_COLORS) list.push(list[list.length - 1])
  return {
    uColors: list,
    uCount: Math.max(2, count),
    uPattern: PATTERNS[pattern] ?? 0,
    uOctaves: Math.round(Math.min(8, Math.max(1, octaves))),
    uScale: Math.max(0.05, scale),
    uWarp: warp,
    uSwirl: swirl,
    uContrast: contrast,
    uSpeed: speed,
  }
}
