// Small helpers shared by the cat, the room and the page.
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = t => t * t * (3 - 2 * t)
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))   // frame-rate independent easing
// frame-rate watch: feed it each frame's real seconds; true when 3 s of frames averaged under `fps` (the first 1.5 s, shader compiling, don't count)
export const slowFrames = (fps = 40) => { let t = -1.5, n = 0; return raw => { t += raw; if (t > 0) n++; if (t <= 3) return false; const slow = n / t < fps; t = n = 0; return slow } }

export function rng(s) {   // seeded, so the same seed gives the same cat and the same answers in tests
  return () => {
    s = (s + 0x6D2B79F5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// GLSL noise used by the fur, the eyes and later the room
export const NOISE = `
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h31(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`
