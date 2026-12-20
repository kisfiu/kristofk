// The attic: a long crooked bedroom under a pitched glass roof. Walls lean, frames tilt, nothing is square.
// Front side open (that is where you stand); the desk with the computer is at the front.
// Same shape as src/playroom.js for the brain: surfaces, blocks, things (pushable, own small physics), update, reset, surfaceAt.
// surfaces[1] must stay the desk: the brain jumps onto it to swat things off.
import * as THREE from '../vendor/three.module.js'
import { rng } from './kit.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const ROOM = { x0: -1.7, x1: 1.4, z0: -2.6, z1: 1.6 }
const BASE = { '-1': 1.7, '1': 1.45 }, LEAN = { '-1': .08, '1': -.25 }, WALL_H = 2, FRONT = 3.95   // walls lean in by LEAN per metre of height; the right one leans out: its foot sticks into the room
export const wallX = (side, y) => side * (BASE[side] - LEAN[side] * y)
const EAVE = { '-1': wallX(-1, WALL_H) * -1, '1': wallX(1, WALL_H) }   // where the roof starts on each side
const FLAT = .75, TOP = 2.78   // the glass roof: steep sides up to a flat middle (|x| < FLAT) at TOP
export const roofY = x => Math.abs(x) <= FLAT ? TOP : TOP - (Math.abs(x) - FLAT) * (TOP - WALL_H) / (EAVE[x < 0 ? -1 : 1] - FLAT)   // walls and roof run on past you

// surfaces the cat can stand on: top height and footprint (x0, x1, z0, z1); makeRoom draws each top from these numbers
const DESK = { y: .74, x0: -.05, x1: 1.33, z0: 1.15, z1: 1.75 }   // the whole desk top
const BOX = { x0: -.58, x1: -.02, z0: -1.35, z1: -.91, h: .26, wall: .015, floor: .01 }   // the cardboard box, outside; walls h high: a sitting cat's head clears them, its back does not
const SURF = [
  { name: 'floor', y: 0, x0: ROOM.x0, x1: ROOM.x1, z0: ROOM.z0, z1: ROOM.z1 },
  { name: 'table', y: DESK.y, x0: DESK.x0, x1: .59, z0: DESK.z0, z1: DESK.z1 },   // the desk's free part left of the computer; brain.js swats things off a surface named 'table'
  { name: 'bed', y: .52, x0: -1.54, x1: 1.4, z0: -2.6, z1: -1.5 },   // wall to wall across the back, from the headboard
  { name: 'window seat', y: .5, x0: -1.56, x1: -1.22, z0: -1.12, z1: -.24 },   // (the cushion goes on to the wall; the cat sits clear of the sill)
  { name: 'shelf', y: 1.64, x0: -1.5, x1: 1.3, z0: -2.6, z1: -2.3 },   // top of the shelf wall over the bed
  { name: 'cat tree', y: .9, x0: .86, x1: 1.34, z0: -1.4, z1: -.92 },
  { name: 'tower step', y: .45, x0: .92, x1: 1.22, z0: -.9, z1: -.6 },   // the low platform in front of the tower: from the floor to here, from here to the top
  { name: 'keyboard', y: DESK.y + .03, x0: .72, x1: 1.02, z0: 1.59, z1: 1.67 },   // the middle of the keyboard (it is turned a little: this rectangle lies on its keys); the cat hops up from the desk
  { name: 'fish tank', y: .93, x0: -1.62, x1: -1.2, z0: .3, z1: .74 },
  { name: 'box', y: BOX.floor, x0: BOX.x0 + BOX.wall, x1: BOX.x1 - BOX.wall, z0: BOX.z0 + BOX.wall, z1: BOX.z1 - BOX.wall, rim: BOX.h },   // inside it: a sitting cat's head shows over the rim
]
const S = Object.fromEntries(SURF.map(s => [s.name, s]))
// on the floor the cat walks round these (the desk it walks under)
const BLOCK = [S.bed, S['window seat'], { ...S['cat tree'], x0: .9, x1: 1.3, z0: -1.36, z1: -.96 }, S['tower step'], S['fish tank'], { name: 'box', x0: BOX.x0, x1: BOX.x1, z0: BOX.z0, z1: BOX.z1 },
  // the camera can't see the cat in these (mapped by raycasting from the camera)
  { name: 'behind the desk', x0: -.35, x1: ROOM.x1, z0: -.18, z1: .8 }, { name: 'behind the drawers', x0: .78, x1: ROOM.x1, z0: .8, z1: ROOM.z1 },
  { name: 'behind the computer', x0: 1.02, x1: ROOM.x1, z0: -1.5, z1: -.08 }, { name: 'behind the fish tank', x0: ROOM.x0, x1: -1.25, z0: -.24, z1: .3 }, { name: 'between the bed and the window seat', x0: ROOM.x0, x1: -1.1, z0: -1.5, z1: -1.12 },
  { name: 'below your view', x0: ROOM.x0, x1: .78, z0: 1.4, z1: ROOM.z1 }]   // the front floor (and under the desk) drops out of the picture
// things also rest here; not cat places (the computer's half of the desk)
const SUPPORT = [...SURF, { name: 'desk right', y: DESK.y, x0: .59, x1: DESK.x1, z0: DESK.z0, z1: DESK.z1 }]

// footprints for the things' small physics: a box's x/z rectangle, and the shortest x/z move taking box b out of rectangle s
const bounds = t => { t.mesh.updateMatrixWorld(true); return t.box = (t.box ?? new THREE.Box3()).setFromObject(t.mesh, true) }
const SPAN = [0, 0]   // span() fills and returns this: read it before the next call
const span = (pts, d) => { let lo = Infinity, hi = -Infinity; for (const p of pts) { const v = p.x * d.x + p.z * d.z; if (v < lo) lo = v; if (v > hi) hi = v } SPAN[0] = lo; SPAN[1] = hi; return SPAN }
// rect() fills the rectangle it is given (the callers' scratch ones); apart() returns a scratch vector: use it before the next call
const newRect = () => ({ q: [V(), V(), V(), V()], y0: 0, y1: 0, x0: 0, x1: 0, z0: 0, z1: 0 })
const RECT_A = newRect(), RECT_B = newRect(), AXES = [V(), V(), V(), V()], PUSH = V(), TB = new THREE.Box3(), BP = V()
const SLEEP = 15, NO_CONTACTS = [], DIFF = V(), UP = V(), WANT = V(), TILT = V(), RV = V(), Q = new THREE.Quaternion(), E = new THREE.Euler()   // scratch for the per-frame physics
const rect = (b, r) => { r.q[0].set(b.min.x, 0, b.min.z); r.q[1].set(b.max.x, 0, b.min.z); r.q[2].set(b.max.x, 0, b.max.z); r.q[3].set(b.min.x, 0, b.max.z)
  r.y0 = b.min.y; r.y1 = b.max.y; r.x0 = b.min.x; r.x1 = b.max.x; r.z0 = b.min.z; r.z1 = b.max.z; return r }
function apart(b, s) {
  if (b.max.x <= s.x0 || b.min.x >= s.x1 || b.max.z <= s.z0 || b.min.z >= s.z1 || Math.min(b.max.y, s.y1) - Math.max(b.min.y, s.y0) < .003) return null
  const p = rect(b, RECT_A).q, q = s.q
  AXES[0].set(1, 0, 0); AXES[1].set(0, 0, 1); AXES[2].copy(q[1]).sub(q[0]).normalize(); AXES[3].copy(q[3]).sub(q[0]).normalize()
  let best = null, least = Infinity, push = 0
  for (const d of AXES) {
    span(p, d); const a0 = SPAN[0], a1 = SPAN[1]; span(q, d)
    const b0 = SPAN[0], b1 = SPAN[1], o = Math.min(a1, b1) - Math.max(a0, b0)
    if (!(o > 0)) return null
    if (o < least) { least = o; best = d; push = a0 + a1 < b0 + b1 ? -o : o }
  }
  return best && PUSH.copy(best).multiplyScalar(push)
}

// ---------- hand-drawn textures: marker strokes ----------
function canvas(w, h, base) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, w, h); return [c, g] }
function tex(c, rx = 1, ry = 1) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t }
function crayon(g, r, pts, color, w, passes = 3, close = false) {   // one line drawn a few times with a shaky hand
  g.strokeStyle = color; g.lineCap = g.lineJoin = 'round'
  for (let p = 0; p < passes; p++) {
    g.globalAlpha = .45 + r() * .35; g.lineWidth = w * (.6 + r() * .6); g.beginPath()
    pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x + (r() - .5) * w * .8, y + (r() - .5) * w * .8))
    if (close) g.closePath(); g.stroke()
  }
  g.globalAlpha = 1
}
const ring = (cx, cy, rx, ry, n = 14, r) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI * 2, k = 1 + (r ? (r() - .5) * .08 : 0); return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k] })

// motifs for the wallpaper, drawn round (0, 0) about 120 px across; fill = motif colour, outlines in ink
function doodle(g, r, kind, fill, ink) {
  const blob = (pts) => { g.fillStyle = fill; g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.fill(); crayon(g, r, pts, ink, 4, 2) }
  if (kind === 0) {   // fish bone
    crayon(g, r, [[-44, 0], [36, 0]], ink, 5)
    for (let i = -30; i <= 22; i += 13) { crayon(g, r, [[i, 0], [i - 9, -17]], ink, 4, 2); crayon(g, r, [[i, 0], [i - 9, 17]], ink, 4, 2) }
    blob([[36, 0], [54, -17], [54, 17], [36, 0]])
    blob(ring(-52, 0, 13, 15, 12, r)); g.fillStyle = ink; g.beginPath(); g.arc(-55, -4, 3, 0, 7); g.fill()
  } else if (kind === 1) {   // yarn ball with a loose end
    blob(ring(0, 0, 30, 30, 18, r))
    for (let i = 0; i < 5; i++) crayon(g, r, [[-26, -14 + i * 7], [0, -24 + i * 12], [26, -10 + i * 7]], ink, 2.5, 1)
    crayon(g, r, [[24, 18], [44, 32], [36, 50], [58, 56], [52, 70]], ink, 3, 2)
  } else if (kind === 2) {   // paw print
    for (const [dx, dy, rx, ry] of [[0, 10, 18, 15], [-21, -12, 8, 10], [-7, -22, 8, 10], [8, -22, 8, 10], [21, -12, 8, 10]]) blob(ring(dx, dy, rx, ry, 12, r))
  } else if (kind === 3) {   // a fish
    blob([...ring(0, 0, 34, 20, 16, r).slice(0, 15), [34, 0]])
    blob([[30, 0], [54, -20], [50, 0], [54, 20], [30, 0]])
    g.fillStyle = ink; g.beginPath(); g.arc(-18, -5, 4, 0, 7); g.fill()
    crayon(g, r, [[-4, -14], [2, 0], [-4, 14]], ink, 2.5, 1)
  } else if (kind === 4) {   // a sparkle
    blob([[0, -40], [9, -9], [40, 0], [9, 9], [0, 40], [-9, 9], [-40, 0], [-9, -9], [0, -40]])
  } else {   // a toy mouse with a curly tail
    blob([...ring(0, 0, 28, 17, 16, r)])
    blob(ring(-16, -16, 9, 9, 10, r))
    g.fillStyle = ink; g.beginPath(); g.arc(-22, -2, 3, 0, 7); g.fill()
    crayon(g, r, [[28, 2], [46, -6], [56, 8], [46, 20], [62, 26]], ink, 3, 2)
  }
}
// marker-coloured wallpaper: overlapping vertical marker strokes, scattered cat doodles (tiles seamlessly)
function wallpaper([base, light, dark, motif] = ['#48b8e2', '#62c8ec', '#3aa2d2', '#f0faff'], seed = 7) {
  const r = rng(seed), S = 1024, [c, g] = canvas(S, S, base), ink = '#1d2456'
  for (let x = -12; x < S + 12; x += 8) {   // one pass of the marker: stripes of uneven pressure
    g.globalAlpha = .2 + r() * .4; g.strokeStyle = r() < .5 ? light : dark; g.lineWidth = 12 + r() * 12
    const w = () => (r() - .5) * 10; g.beginPath(); g.moveTo(x, -10); g.bezierCurveTo(x + w(), S * .33, x + w(), S * .66, x, S + 10); g.stroke()
  }
  for (let i = 0; i < 70; i++) { const x = r() * S, y = r() * S; g.globalAlpha = .12 + r() * .15; g.strokeStyle = dark; g.lineWidth = 10 + r() * 8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 6, y + 60 + r() * 160); g.stroke() }   // went over twice here
  g.globalAlpha = 1
  const cells = 3, cs = S / cells
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const kind = Math.floor(r() * 6), x = (i + .25 + r() * .5) * cs + (j % 2) * cs / 2, y = (j + .25 + r() * .5) * cs, rot = (r() - .5) * 1.4, sc = 1.25 + r() * .5, sd = Math.floor(r() * 1e6)
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {   // draw the copies that cross the edges, so the paper tiles
      if (x + dx < -160 || x + dx > S + 160 || y + dy < -160 || y + dy > S + 160) continue
      g.save(); g.translate(x + dx, y + dy); g.rotate(rot); g.scale(sc, sc); doodle(g, rng(sd), kind, motif, ink); g.restore()
    }
  }
  return c
}
// wall-to-wall carpet, own pattern: crooked harlequin diamonds filled with marker hatching, asterisks, spirals and dot rings (tiles seamlessly)
function carpet() {
  const S = 1024, D = 256, [c, g] = canvas(S, S, '#f0a02c'), cols = [['#ffc830', '#f0a828'], ['#f07a26', '#d8601c'], ['#ffe060', '#f2c03a'], ['#e85a24', '#c84418']]
  const md = (v, m) => ((v % m) + m) % m
  const wob = (x, y) => { const h = Math.sin(md(x, S) * 12.9898 + md(y, S) * 78.233) * 43758.5453; return (h - Math.floor(h) - .5) * 16 }   // same wobble for a shared corner
  for (let j = -1; j <= 8; j++) for (let i = -1; i <= 4; i++) {
    const x = i * D + (md(j, 2) ? D / 2 : 0), y = j * D / 2, r = rng(1 + md(i, 4) * 13 + md(j, 8) * 131)
    const pts = [[x, y - D / 2], [x + D / 2, y], [x, y + D / 2], [x - D / 2, y]].map(([px, py]) => [px + wob(px, py), py + wob(py, px)])
    const [fill, deep] = cols[md(i + j * 3, 4)]
    g.save(); g.beginPath(); pts.forEach(([px, py], k) => g[k ? 'lineTo' : 'moveTo'](px, py)); g.closePath(); g.fillStyle = fill; g.fill(); g.clip()
    for (let k = -D; k < D; k += 12) { g.globalAlpha = .1 + r() * .14; g.strokeStyle = r() < .6 ? deep : '#fff2a0'; g.lineWidth = 10 + r() * 6; g.beginPath(); g.moveTo(x + k - D / 2, y + D / 2); g.lineTo(x + k + D / 2 + (r() - .5) * 8, y - D / 2); g.stroke() }   // marker hatching
    g.globalAlpha = 1; g.restore()
    crayon(g, r, [...pts, pts[0]], '#8a2412', 11, 2)
    const ink = '#7a1e10', kind = md(i + j, 3)
    if (kind === 0) for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4 + .2, e = 40; crayon(g, r, [[x - Math.cos(a) * e, y - Math.sin(a) * e], [x + Math.cos(a) * e, y + Math.sin(a) * e]], ink, 5, 1); for (const s of [-1, 1]) { g.fillStyle = ink; g.beginPath(); g.arc(x + s * Math.cos(a) * (e + 8), y + s * Math.sin(a) * (e + 8), 6, 0, 7); g.fill() } }
    else if (kind === 1) { const sp = []; for (let k = 0; k < 22; k++) { const a = k * .62, rr = 4 + k * 2.1; sp.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]) } crayon(g, r, sp, ink, 5, 1) }
    else for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; g.fillStyle = ink; g.beginPath(); g.arc(x + Math.cos(a) * 34, y + Math.sin(a) * 34, 6, 0, 7); g.fill() }
  }
  const r = rng(3)
  for (let i = 0; i < 900; i++) { const x = r() * S, y = r() * S; g.globalAlpha = .5; crayon(g, r, [[x, y], [x + 4 + r() * 10, y + (r() - .5) * 4]], r() < .5 ? '#ffe9a0' : '#b83a18', 1.6, 1) }   // pile
  g.globalAlpha = 1
  return c
}
// the bed blanket: patchwork of marker-filled patches with dots, stripes, checks and little fish, stitched seams
function patchwork() {
  const r = rng(5), S = 512, P = 128, [c, g] = canvas(S, S, '#2f6a44'), cols = ['#9ade86', '#c8ee8a', '#eef8d8', '#6cc47a', '#b6e6a8', '#7fd6b4']
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const x = i * P, y = j * P, col = cols[Math.floor(r() * cols.length)], kind = (i + j * 2) % 4
    g.fillStyle = col; g.fillRect(x + 3, y + 3, P - 6, P - 6)
    g.save(); g.beginPath(); g.rect(x + 3, y + 3, P - 6, P - 6); g.clip()
    for (let k = 0; k < P; k += 10) { g.globalAlpha = .18 + r() * .18; g.strokeStyle = r() < .5 ? '#ffffff' : '#3f8a5a'; g.lineWidth = 9; g.beginPath(); g.moveTo(x + k, y); g.lineTo(x + k + 6, y + P); g.stroke() }
    g.globalAlpha = 1
    const ink = '#2a5a36'
    if (kind === 0) for (let a = 12; a < P; a += 22) for (let b = 12; b < P; b += 22) { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x + a + (b % 44 ? 11 : 0), y + b, 4.5, 0, 7); g.fill() }
    else if (kind === 1) for (let a = 8; a < P; a += 24) crayon(g, r, [[x, y + a], [x + P, y + a + 6]], '#ffffff', 8, 1)
    else if (kind === 2) { for (let a = 0; a < P; a += 32) { g.globalAlpha = .35; g.fillStyle = ink; g.fillRect(x + a, y, 16, P); g.fillRect(x, y + a, P, 16) } g.globalAlpha = 1 }
    else { g.save(); g.translate(x + P / 2, y + P / 2); g.scale(.7, .7); doodle(g, r, 3, '#fff4c8', ink); g.restore() }
    g.restore()
    g.setLineDash([7, 6]); crayon(g, r, [[x + 6, y + 6], [x + P - 6, y + 6], [x + P - 6, y + P - 6], [x + 6, y + P - 6], [x + 6, y + 6]], '#f4fbe8', 2.5, 1); g.setLineDash([])   // stitches
  }
  return c
}
// a hand-drawn finish for everything plain: white with marker strokes and an inked edge; the material colour tints it
function marker() {
  const r = rng(11), S = 256, [c, g] = canvas(S, S, '#ffffff')
  for (let x = -20; x < S + 20; x += 7) { g.globalAlpha = .25 + r() * .45; g.strokeStyle = r() < .55 ? '#e2e2e6' : '#f6f6f8'; g.lineWidth = 8 + r() * 6; g.beginPath(); g.moveTo(x, -5); g.lineTo(x + 24 + (r() - .5) * 8, S + 5); g.stroke() }
  g.globalAlpha = 1
  crayon(g, r, [[5, 5], [S - 5, 5], [S - 5, S - 5], [5, S - 5], [5, 5]], '#8a8a98', 5, 2)
  return c
}
// wood: grain lines and a knot or two, inked edge; tinted by the material colour
function grain() {
  const r = rng(13), S = 512, [c, g] = canvas(S, S, '#ffffff')
  for (let y = 0; y < S; y += 9 + r() * 10) {
    const pts = []; for (let x = -10; x <= S + 10; x += 32) pts.push([x, y + Math.sin(x * .02 + y) * 4 + (r() - .5) * 3])
    g.globalAlpha = .3 + r() * .35; crayon(g, r, pts, r() < .7 ? '#c6bcb4' : '#a89c94', 2 + r() * 2, 1)
  }
  g.globalAlpha = 1
  for (let k = 0; k < 3; k++) { const x = r() * S, y = r() * S; crayon(g, r, ring(x, y, 14 + r() * 8, 6 + r() * 3, 12, r), '#9a8c84', 2.5, 2); crayon(g, r, ring(x, y, 6, 2.5, 8, r), '#8a7c74', 2, 1) }
  crayon(g, r, [[5, 5], [S - 5, 5], [S - 5, S - 5], [5, S - 5], [5, 5]], '#7a6a62', 7, 2)
  return c
}
const T = {}   // textures, made once
function textures() {
  if (T.wall) return T
  T.wall = tex(wallpaper(), 1 / .9, 1 / .9); T.back = tex(wallpaper(['#c49ade', '#d4b0ea', '#b086d0', '#fff4fb'], 9), 1 / .9, 1 / .9)
  T.floor = tex(carpet(), 1 / 1.5, 1 / 1.5); T.floor.anisotropy = 16; T.blanket = tex(patchwork(), 1.5, 1); T.marker = tex(marker()); T.wood = tex(grain())
  return T
}

// ---------- shapes ----------
const mats = {}
const mat = (color, opts = {}) => mats[color + JSON.stringify(opts)] ??= new THREE.MeshLambertMaterial({ color, map: textures().marker, ...opts })
const wood = color => mats['wood' + color] ??= new THREE.MeshLambertMaterial({ color, map: textures().wood })
function crook(geo, kx = 0, kz = 0) {   // lean a shape: x and z drift with height
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + kx * y); p.setZ(i, p.getZ(i) + kz * y) }
  geo.computeVertexNormals(); return geo
}
function box(parent, w, h, d, m, x, y, z, { kx = 0, kz = 0, ry = 0, rz = 0, rx = 0 } = {}) {   // y = bottom
  const g = crook(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), kx, kz)
  const o = new THREE.Mesh(g, typeof m === 'string' ? mat(m) : m)
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; parent.add(o); return o
}
function cyl(parent, r0, r1, h, m, x, y, z, seg = 16) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, h / 2, 0), typeof m === 'string' ? mat(m) : m)
  o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o
}
// a rounded rectangle (z0..z1, y0..y1 on a wall), as a path
function rounded(p, z0, z1, y0, y1, rad) {
  p.moveTo(z0 + rad, y0); p.lineTo(z1 - rad, y0); p.quadraticCurveTo(z1, y0, z1, y0 + rad); p.lineTo(z1, y1 - rad); p.quadraticCurveTo(z1, y1, z1 - rad, y1)
  p.lineTo(z0 + rad, y1); p.quadraticCurveTo(z0, y1, z0, y1 - rad); p.lineTo(z0, y0 + rad); p.quadraticCurveTo(z0, y0, z0 + rad, y0); return p
}
// shape coordinates (z, y) laid onto a side wall; d pushes into the room
const onWall = (geo, side, d = 0) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getX(i), y = p.getY(i), k = p.getZ(i); p.setXYZ(i, wallX(side, y) - side * (k + d), y, z) } geo.computeVertexNormals(); return geo }
// a side wall that runs on past the camera, with rounded window holes [z0, z1, y0, y1, corner] and a thick frame round each
function sideWall(parent, side, holes = [], frame = '#d7d86a', deep = .06, rimW = .07) {
  const s = new THREE.Shape(); s.moveTo(ROOM.z0, 0); s.lineTo(FRONT, 0); s.lineTo(FRONT, WALL_H); s.lineTo(ROOM.z0, WALL_H); s.closePath()
  for (const [z0, z1, y0, y1, rad] of holes) {
    s.holes.push(rounded(new THREE.Path(), z0, z1, y0, y1, rad))
    const rim = rounded(new THREE.Shape(), z0 - rimW, z1 + rimW, y0 - rimW, y1 + rimW, rad + rimW * .8); rim.holes.push(rounded(new THREE.Path(), z0, z1, y0, y1, rad))
    const f = new THREE.Mesh(onWall(new THREE.ExtrudeGeometry(rim, { depth: deep, bevelEnabled: false, curveSegments: 8 }), side, .005), mat(frame)); f.castShadow = true; parent.add(f)
  }
  const g = new THREE.ShapeGeometry(s, 8), uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, g.attributes.position.getX(i) * side, g.attributes.position.getY(i))
  onWall(g, side)
  const o = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: textures().wall, side: THREE.DoubleSide }))
  o.receiveShadow = true; parent.add(o); return o
}

export function makeRoom(scene) {
  const g = new THREE.Group(); scene.add(g)
  const r = rng(21), tx = textures()
  const part = name => { for (const o of g.children) o.userData.part ??= name }   // names the pieces made so far, for test/overlap.test.js

  // carpeted floor, back wall, side walls: a big rounded window on the left, little ones along the tilted right wall
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 7).rotateX(-Math.PI / 2).translate(0, 0, .8), new THREE.MeshLambertMaterial({ map: tx.floor }))
  floor.receiveShadow = true; g.add(floor)
  const bs = new THREE.Shape([V(-1.7, 0), V(wallX(1, 0), 0), V(EAVE[1], WALL_H), V(-EAVE[-1], WALL_H)].map(v => new THREE.Vector2(v.x, v.y)))
  const back = new THREE.Mesh(new THREE.ShapeGeometry(bs), new THREE.MeshLambertMaterial({ map: tx.back }))
  back.position.z = ROOM.z0; back.receiveShadow = true; g.add(back)   // ShapeGeometry uv = x, y in metres, like the side walls
  sideWall(g, -1, [[-1.12, -.24, .92, 1.44, .12]], '#d7d86a', .08, .1)   // wide, short window, rounded corners, thick frame
  sideWall(g, 1, [-1.8, -.6].flatMap(z => [.55, .8, 1.05, 1.3, 1.55].map((y, i) => [z + i * .05, z + i * .05 + .44, y, y + .085, .03])), '#5e8ccc', .03, .035)   // two stacks of small slot windows
  for (const side of [-1, 1]) box(g, .03, .09, 6.5, '#2a3f8a', wallX(side, 0) - side * .015, 0, .65, { ry: side * .004 })   // skirting
  box(g, 3.4, .09, .03, '#5a3f8a', 0, 0, ROOM.z0 + .015)
  part('walls')

  // the deep window seat over a rib radiator
  box(g, .08, .04, 1.06, '#d7d86a', wallX(-1, .8) + .04, .8, -.68)   // the sill under the window: narrow, so a cat sitting on the seat keeps its back and head out of it
  const ws = S['window seat'], wx0 = -1.64   // wx0: where the cushion really starts, at the wall
  box(g, ws.x1 - wx0 + .04, .06, ws.z1 - ws.z0, '#3b6fb8', (wx0 + ws.x1) / 2, ws.y - .1, (ws.z0 + ws.z1) / 2)
  box(g, ws.x1 - wx0, .05, ws.z1 - ws.z0, '#e0a92c', (wx0 + ws.x1) / 2, ws.y - .05, (ws.z0 + ws.z1) / 2)   // cushion
  for (let i = 0; i < 11; i++) box(g, .07, .3, .035, '#e2ecf6', wx0 + .17, .08, ws.z0 + .1 + i * .07)   // radiator ribs
  box(g, .06, .03, .8, '#b8c8de', wx0 + .17, .38, (ws.z0 + ws.z1) / 2)
  box(g, .4, .4, .03, '#2c5a9e', (wx0 + ws.x1) / 2, 0, ws.z1 - .015)   // closed sides of the seat
  box(g, .4, .4, .03, '#2c5a9e', (wx0 + ws.x1) / 2, 0, ws.z0 + .015)
  part('window seat')

  // two small framed drawings on the left wall (own doodles: a fish, a sleeping cat)
  for (const [z, kind] of [[.05, 0], [.5, 1]]) {
    const [c, d] = canvas(96, 120, kind ? '#ffe9a8' : '#bfe8a0'), rr = rng(30 + kind)
    if (kind) { crayon(d, rr, ring(48, 72, 30, 18, 16, rr), '#e8642a', 6, 3); crayon(d, rr, [[24, 62], [28, 48], [36, 60]], '#e8642a', 4, 2); crayon(d, rr, [[60, 60], [66, 47], [72, 60]], '#e8642a', 4, 2) }
    else { crayon(d, rr, ring(46, 60, 26, 14, 14, rr), '#3a7ad0', 6, 3); crayon(d, rr, [[72, 60], [88, 48], [88, 72]], '#3a7ad0', 5, 2, true) }
    box(g, .025, .3, .24, new THREE.MeshLambertMaterial({ map: tex(c) }), wallX(-1, 1.12) + .015, 1.12, z, { kx: LEAN[-1], rx: kind ? .04 : -.05 })
    box(g, .02, .34, .28, wood('#6a3a20'), wallX(-1, 1.1) + .004, 1.1, z, { kx: LEAN[-1], rx: kind ? .04 : -.05 })
    part('drawing ' + kind)
  }

  // glass roof over the whole room, flat in the middle, and a glass gable at the back; crooked beams (the sky shader draws on the panes)
  const roof = new THREE.Group(); g.add(roof)
  const P = (x, z) => V(x, roofY(x), z)
  const zs = [ROOM.z0, -1.75, -.9, -.05, .8, 1.75, 2.85, FRONT]
  const across = sd => [EAVE[sd], (EAVE[sd] + FLAT) / 2, FLAT]
  const panes = []
  for (const sd of [-1, 1]) for (let j = 0; j < zs.length - 1; j++) for (let k = 0; k < 2; k++)
    panes.push([P(sd * across(sd)[k], zs[j]), P(sd * across(sd)[k], zs[j + 1]), P(sd * across(sd)[k + 1], zs[j + 1]), P(sd * across(sd)[k + 1], zs[j])])   // lower edge first
  for (let j = 0; j < zs.length - 1; j++) for (const [a, b] of [[-FLAT, 0], [0, FLAT]]) panes.push([P(a, zs[j]), P(b, zs[j]), P(b, zs[j + 1]), P(a, zs[j + 1])])   // the flat middle
  const zb = ROOM.z0 + .01, G = (x, y) => V(x, y, zb)   // back gable: two slanted corners and a flat-topped middle
  panes.push([G(-EAVE[-1], WALL_H), G(-FLAT, WALL_H), G(-FLAT, TOP), G(-EAVE[-1], WALL_H)])
  panes.push([G(-FLAT, WALL_H), G(FLAT, WALL_H), G(FLAT, TOP), G(-FLAT, TOP)])
  panes.push([G(FLAT, WALL_H), G(EAVE[1], WALL_H), G(EAVE[1], WALL_H), G(FLAT, TOP)])
  const beam = (a, b, t, col) => {   // a beam just under the glass from a to b, each one a little off
    const len = a.distanceTo(b), m = new THREE.Mesh(new THREE.BoxGeometry(t, t * 1.3, len), mat(col))
    m.position.copy(a).add(b).multiplyScalar(.5).add(V(0, -.06, 0)); m.lookAt(b.clone().add(V(0, -.06, 0))); m.rotateZ((r() - .5) * .08)
    m.castShadow = true; roof.add(m)
  }
  for (const z of zs) { const zz = z + (r() - .5) * .05; beam(P(-EAVE[-1] - .05, zz), P(-FLAT, zz + (r() - .5) * .06), .09, '#5e8ccc'); beam(P(-FLAT, zz), P(FLAT, zz + (r() - .5) * .06), .07, '#5e8ccc'); beam(P(FLAT, zz), P(EAVE[1] + .05, zz + (r() - .5) * .06), .09, '#5e8ccc') }   // rafters and the flat part's cross bars
  for (const x of [-FLAT, FLAT]) beam(P(x, ROOM.z0), P(x, FRONT), .11, '#3c3482')   // where the sides meet the flat middle
  for (const x of [-EAVE[-1], -(EAVE[-1] + FLAT) / 2, 0, (EAVE[1] + FLAT) / 2, EAVE[1]]) beam(P(x, ROOM.z0), P(x + (r() - .5) * .08, FRONT), x ? .08 : .06, '#3c3482')   // purlins
  for (const x of [-FLAT, FLAT]) beam(V(x, WALL_H, ROOM.z0 + .03), V(x, TOP, ROOM.z0 + .03), .07, '#5e8ccc')   // gable mullions
  beam(V(-EAVE[-1], WALL_H, ROOM.z0 + .03), V(EAVE[1], WALL_H, ROOM.z0 + .03), .08, '#3c3482')
  // lamps hanging from the flat middle
  const lamps = []
  for (const [x, z, drop] of [[.05, -1.5, .7], [-.05, .1, .6]]) {
    const top = roofY(x) - .1, y = top - drop
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, drop), mat('#140f1d')); cord.position.set(x, top - drop / 2, z); g.add(cord)
    const shade = new THREE.Mesh(new THREE.ConeGeometry(.16, .17, 14, 1, true), mat('#5ec8d8', { side: THREE.DoubleSide })); shade.position.set(x, y - .07, z); shade.rotation.z = (r() - .5) * .2; shade.castShadow = true; g.add(shade)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.045, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff1c4' })); bulb.position.set(x, y - .14, z); g.add(bulb)
    const light = new THREE.PointLight('#ffc983', 0, 7, 1.5); light.position.set(x, y - .18, z); g.add(light)
    lamps.push({ light, bulb })
  }
  part('roof')

  // the bed: wall to wall across the back, a green base board, white sheet, patchwork blanket, a big pillow
  const B = S.bed, bx = (B.x0 + B.x1) / 2, bz = (B.z0 + B.z1) / 2, bw = B.x1 - B.x0, bd = B.z1 - B.z0
  box(g, bw, .06, bd, wood('#8a4a2a'), bx, .28, bz)   // bed frame on legs: a dark gap under it a scared cat can crawl into
  box(g, bw + .02, .05, .03, '#6cc44a', bx, .285, B.z1 + .005)   // green rail along the front
  box(g, bw - .04, .005, bd - .04, '#1d1630', bx, 0, bz)   // the dark floor under the bed
  box(g, bw - .04, .28, .01, '#241c3a', bx, 0, B.z0 + .03)   // and its dark back
  for (const x of [B.x0 + .05, B.x1 - .05, bx]) box(g, .06, .28, .06, wood('#6a3a20'), x, 0, B.z1 - .05)
  box(g, bw - .02, B.y - .34, bd - .02, '#f4f6ee', bx, .34, bz)   // mattress and sheet, up to where the cat walks
  box(g, bw * .8, .08, bd + .05, new THREE.MeshLambertMaterial({ map: tx.blanket }), B.x1 - bw * .4 + .02, B.y - .078, bz + .03)
  const pillow = box(g, .5, .15, .7, '#ffffff', B.x0 + .3, B.y, bz - .08, { ry: .1, rz: .12 }); pillow.userData.soft = true   // pillow: the cat sinks into it
  box(g, .08, .9, bd, wood('#6a3a20'), B.x0 - .05, 0, bz, { kx: .02 })   // headboard against the window wall, just outside the bed's top
  part('bed')

  // the shelf wall over the bed: cubbies of books, boxes, a little TV; plants on top (pushable, below)
  const K = S.shelf, ky0 = 1.0, kd = K.z1 - K.z0, kz = (K.z0 + K.z1) / 2, kx = (K.x0 + K.x1) / 2, rows = [ky0, ky0 + .32], cols = 6, cw = (K.x1 - K.x0) / cols
  const purple = wood('#7a5ab8')
  for (const y of [ky0 - .03, ...rows.slice(1), K.y - .03]) box(g, K.x1 - K.x0 + .04, .03, kd, purple, kx, y, kz, { rz: (r() - .5) * .01 * (y < K.y - .1) })   // the top board stays level: plants stand on it
  for (let i = 0; i <= cols; i++) box(g, .03, K.y - ky0, kd, purple, K.x0 + i * cw, ky0, kz, { kx: (r() - .5) * .03 })
  box(g, K.x1 - K.x0, K.y - ky0 + .03, .01, wood('#b89ae0'), kx, ky0 - .03, K.z0 + .005)   // back panel
  const bookCols = ['#e0402a', '#ffcf3a', '#4fae4a', '#f08c2c', '#fff0a0', '#3f78d0', '#d84a8a']
  rows.forEach((y0, ri) => { for (let i = 0; i < cols; i++) {
    const x0 = K.x0 + i * cw + .025, x1 = x0 + cw - .05, what = (i + ri * 2) % 5
    if (what === 3) {   // a little TV
      box(g, .26, .2, .2, '#3c3482', x0 + cw / 2 - .02, y0, kz + .02); box(g, .19, .14, .01, '#7ad8e8', x0 + cw / 2 - .02, y0 + .03, kz + .125)
      box(g, .01, .1, .01, '#1d2456', x0 + cw / 2 - .06, y0 + .2, kz + .02, { rz: .4 }); box(g, .01, .1, .01, '#1d2456', x0 + cw / 2 + .02, y0 + .2, kz + .02, { rz: -.4 })
    } else if (what === 1) {   // two red boxes, one on the other
      box(g, cw - .1, .13, .22, '#d8382a', x0 + cw / 2 - .02, y0, kz + .02); box(g, cw - .16, .11, .2, '#e85a3a', x0 + cw / 2 - .02, y0 + .13, kz + .02, { ry: .06 })
    } else {   // books, some leaning
      let x = x0
      while (x < x1 - .03) {
        const w = .025 + r() * .03, h = .18 + r() * .1, tilt = r() < .15 ? .3 : (r() - .5) * .05
        box(g, w, h, .2, bookCols[Math.floor(r() * bookCols.length)], x + w / 2, y0, kz + .02, { rz: tilt }); x += w + .004 + (tilt > .2 ? .06 : 0)
      }
    }
  } })
  part('shelf wall')
  for (const y of [2.12]) {   // one more plank higher up with a few books (above a cat's head on the shelf)
    box(g, 1.2, .03, .1, purple, -.6, y, ROOM.z0 + .05, { rz: .015 })   // 10 cm deep: a cat leaping onto the shelf ducks its head in under the front edge at the last moment
    let x = -1.15
    while (x < -.1) { const w = .03 + r() * .03, h = .14 + r() * .08; box(g, w, h, .08, bookCols[Math.floor(r() * bookCols.length)], x, y + .03, ROOM.z0 + .045, { rz: r() < .2 ? .25 : 0 }); x += w + .01 + (r() < .2 ? .1 : 0) }
  }
  part('high shelf')

  // fish tank on a wooden stand: glass, water, gravel, three fish
  const F = S['fish tank'], fx = (F.x0 + F.x1) / 2, fz = (F.z0 + F.z1) / 2, fw = F.x1 - F.x0, fd = F.z1 - F.z0
  box(g, fw, .5, fd, wood('#9a5a2a'), fx, 0, fz); box(g, fw + .03, .04, fd + .03, wood('#7a4220'), fx, .5, fz)
  box(g, fw - .04, .3, fd - .04, new THREE.MeshLambertMaterial({ color: '#4fc0e8', transparent: true, opacity: .5, depthWrite: false }), fx, .56, fz)   // water
  box(g, fw - .04, .04, fd - .04, '#d8c08a', fx, .54, fz)   // gravel
  box(g, fw, .36, fd, new THREE.MeshLambertMaterial({ color: '#cfefff', transparent: true, opacity: .22, depthWrite: false }), fx, .54, fz)   // glass
  box(g, fw + .01, .03, fd + .01, '#3c3482', fx, F.y - .03, fz)   // lid rim
  const fishes = [0, 1, 2].map(i => { const f = new THREE.Mesh(new THREE.SphereGeometry(.025, 10, 8), mat(['#f08a2a', '#ffcf3a', '#e0402a'][i])); f.scale.set(.6, .9, 1.6); g.add(f); return f })
  part('fish tank')

  // cat tree: sisal post, two platforms (the top one is the cat's), a dangling toy
  const C = S['cat tree'], cx = (C.x0 + C.x1) / 2, cz = (C.z0 + C.z1) / 2
  box(g, .45, .05, .45, '#b8352c', cx, 0, cz)
  const px = C.x0 + .1   // the sisal post stands at the left end, where the cat scratches it from the open floor
  cyl(g, .07, .075, C.y - .05, '#d9b77a', px, .05, cz, 14)
  for (let y = .1; y < C.y - .1; y += .05) cyl(g, .076, .076, .008, '#a8844a', px, y, cz, 14)
  box(g, C.x1 - C.x0, .06, C.z1 - C.z0, '#b8352c', cx, C.y - .06, cz)
  const L1 = S['tower step'], l1x = (L1.x0 + L1.x1) / 2, l1z = (L1.z0 + L1.z1) / 2
  box(g, L1.x1 - L1.x0, .05, L1.z1 - L1.z0, '#b8352c', l1x, L1.y - .05, l1z); cyl(g, .05, .05, L1.y - .1, '#d9b77a', l1x, .05, l1z, 12)
  // the dangling toy hangs from the top platform's front edge over the step; a pendulum the cat's paws swing
  const dangle = new THREE.Group(); dangle.position.set(1.05, C.y - .06, C.z1 - .03); g.add(dangle)
  const toyCord = new THREE.Mesh(new THREE.CylinderGeometry(.003, .003, .25).translate(0, -.125, 0), mat('#e8d28a')); dangle.add(toyCord)
  const pom = new THREE.Mesh(new THREE.SphereGeometry(.035, 10, 8), mat('#e0b13a')); pom.position.y = -.25; dangle.add(pom)
  const swing = { a: V(), w: V() }   // tilt about x (z swing) and z (x swing), and their speeds
  part('cat tree')

  // cardboard box, open top
  const X = BOX, xw = X.x1 - X.x0, xd = X.z1 - X.z0, xm = (X.x0 + X.x1) / 2, zm = (X.z0 + X.z1) / 2, k = X.wall
  for (const [w, d, x, z] of [[xw, k, xm, X.z0 + k / 2], [xw, k, xm, X.z1 - k / 2], [k, xd, X.x0 + k / 2, zm], [k, xd, X.x1 - k / 2, zm]]) box(g, w, X.h, d, '#c8955a', x, 0, z)
  box(g, xw - 2 * k, X.floor, xd - 2 * k, '#9e7140', xm, 0, zm)   // its bottom, between the walls
  box(g, xw + .005, .05, .005, '#e1c48c', xm, X.h - .14, X.z1 + .0025)   // tape on the front
  part('box')

  const BOWL = { r: .07, h: .045 }
  // food and water bowls near the front; level 0 (empty) to 1 (full), the cat eats it down, a click fills it
  // one closed lathe each: foot ring, belly, rolled rim, then the glazed inside down to its floor; outside in colour, inside cream
  const PROFILE = [[0, 0], [.05, 0], [.054, .004], [.051, .009], [.06, .026], [.067, .038], [.071, .043], [.069, .046], [.064, .046], [.058, .04], [.045, .012], [0, .012]]
  const INSIDE = 8, wallR = y => .045 + (y - .012) * .013 / .028   // INSIDE: the first inner point; wallR: the inner wall's radius at height y
  const kibble = new THREE.IcosahedronGeometry(.0075, 0).scale(1, .6, 1), kr = rng(7)   // own seed: the room's r() sequence stays as it was
  const bowls = [['food', -1.04, '#2aa198'], ['water', -.81, '#a07ad6']].map(([kind, x, col]) => {
    const geo = new THREE.LatheGeometry(PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 28), n = PROFILE.length, out = new THREE.Color(col), cream = new THREE.Color('#f6ead0'), c = []
    for (let i = 0; i < geo.attributes.position.count; i++) c.push(...(i % n >= INSIDE ? cream : out).toArray())
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3))
    const b = new THREE.Mesh(geo, mat('#ffffff', { vertexColors: true })); b.position.set(x, 0, 1.1); b.castShadow = b.receiveShadow = true; g.add(b)
    const f = new THREE.Group(); g.add(f)   // what is in it: kibble on a brown bed, or water with a glint
    if (kind === 'food') {
      f.add(new THREE.Mesh(new THREE.CircleGeometry(.058, 24).rotateX(-Math.PI / 2), mat('#6b3a1c')))
      for (let k = 0; k < 70; k++) {
        const a = kr() * Math.PI * 2, d = Math.sqrt(kr()) * .05, o = new THREE.Mesh(kibble, mat(['#a8642e', '#8a4f24', '#c27a3a'][k % 3]))
        o.position.set(Math.cos(a) * d, .003 + .007 * (1 - d / .05) + kr() * .003, Math.sin(a) * d); o.rotation.set(kr() * 3, kr() * 3, kr() * 3); f.add(o)
      }
    } else {
      f.add(new THREE.Mesh(new THREE.CircleGeometry(.058, 24).rotateX(-Math.PI / 2), mat('#4fb3e6', { transparent: true, opacity: .88 })))
      const glint = new THREE.Mesh(new THREE.RingGeometry(.03, .037, 16, 1, .6, 1.3).rotateX(-Math.PI / 2), mat('#eefaff')); glint.position.y = .001; f.add(glint)
    }
    const bowl = { kind, pos: V(x, 0, 1.1), r: BOWL.r, h: BOWL.h, level: 1, mesh: f }   // r: the rim's radius, h: its height
    return bowl
  })
  const showBowls = () => { for (const b of bowls) { const y = .012 + .028 * b.level; b.mesh.position.set(b.pos.x, y, b.pos.z); b.mesh.scale.set(wallR(y) / .058, 1, wallR(y) / .058); b.mesh.visible = b.level > .02 } }
  showBowls()
  part('bowls')

  // the desk at the front, a chunky old computer turned toward you, keyboard
  const D = DESK, dx0 = D.x0, dx1 = D.x1, dz0 = D.z0, dz1 = D.z1
  box(g, dx1 - dx0, .045, dz1 - dz0, wood('#e8943a'), (dx0 + dx1) / 2, D.y - .045, (dz0 + dz1) / 2)
  for (const [x, z, k] of [[dx0 + .04, dz0 + .04, .02], [dx1 - .04, dz0 + .04, -.02], [dx0 + .04, dz1 - .04, .03], [dx1 - .04, dz1 - .04, -.01]]) box(g, .05, D.y - .045, .05, wood('#9a4f22'), x, 0, z, { kx: k })
  box(g, .4, .45, .5, wood('#a3582a'), dx1 - .24, .2, (dz0 + dz1) / 2, { kx: -.02 })   // drawers
  for (const y of [.5, .32]) box(g, .3, .025, .01, '#e8c07a', dx1 - .24, y, (dz0 + dz1) / 2 + .255)   // handles on the drawer fronts
  part('desk')
  const pc = new THREE.Group(); pc.position.set(.97, D.y, 1.28); pc.rotation.y = -.25; g.add(pc)
  box(pc, .52, .44, .3, '#e6dcb8', 0, .07, -.02)   // monitor case
  box(pc, .4, .34, .22, '#d6caa2', 0, .11, -.24, { rx: -.05 })   // the deep back of a CRT
  box(pc, .3, .07, .28, '#d6caa2', 0, 0, 0)        // stand
  const screenTex = (() => { const [c, s] = canvas(256, 200, '#0b2a2a'); s.fillStyle = '#7ef0b8'; s.font = 'bold 26px monospace'; s.fillText('catGPT', 20, 50); s.font = '18px monospace'; s.fillText('> _', 20, 90); return tex(c) })()
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(.42, .32), new THREE.MeshBasicMaterial({ map: screenTex }))
  screen.position.set(0, .29, .131); pc.add(screen)
  const screenLight = new THREE.PointLight('#7ef0b8', .6, 1.6, 2); screenLight.position.set(0, .3, .35); pc.add(screenLight)
  part('computer')
  box(g, .46, .03, .17, '#d6caa2', .87, D.y, 1.63, { ry: -.25 })   // keyboard
  for (let i = 0; i < 4; i++) box(g, .42, .0015, .02, '#b7aa82', .87 - Math.sin(-.25) * (i - 1.5) * .035, D.y + .03, 1.63 + Math.cos(.25) * (i - 1.5) * .035, { ry: -.25 })   // rows of keys, flush: the cat walks on the board
  part('keyboard')

  // ---------- pushable things ----------
  const things = []
  const add = (mesh, r, h, at, opts = {}) => {
    mesh.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true } }); g.add(mesh)
    const t = { mesh, r, h, h0: h, home: at.clone(), pos: at.clone(), vel: V(), spin: V(), q: new THREE.Quaternion(), down: false, fallen: false, roll: opts.roll ?? false, name: opts.name }
    mesh.userData.part = opts.name; things.push(t); return t
  }
  const dy = D.y
  const mug = new THREE.Group()
  mug.add(new THREE.Mesh(new THREE.CylinderGeometry(.04, .036, .09, 20), mat('#c2483a')))
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(.035, 16).rotateX(-Math.PI / 2), mat('#3b2416')); coffee.position.y = .0455; mug.add(coffee)
  const handle = new THREE.Mesh(new THREE.TorusGeometry(.022, .007, 8, 16, Math.PI), mat('#c2483a')); handle.rotation.z = -Math.PI / 2; handle.position.x = .04; mug.add(handle)
  add(mug, .045, .09, V(.07, dy + .045, 1.6), { name: 'mug' })
  const pens = new THREE.Group()
  pens.add(new THREE.Mesh(new THREE.CylinderGeometry(.035, .032, .1, 14), mat('#e0b13a')))
  for (const [x, z, col, t] of [[.01, 0, '#3b5fa0', .15], [-.012, .008, '#c2483a', -.1], [0, -.012, '#4f8a3a', .05]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, .15, 6), mat(col)); p.position.set(x, .06, z); p.rotation.z = t; pens.add(p) }
  add(pens, .04, .1, V(.49, dy + .05, 1.22), { name: 'pens' })
  const book = new THREE.Mesh(new THREE.BoxGeometry(.15, .03, .21), mat('#7d4fa3')); book.rotation.y = .3
  const bookG = new THREE.Group(); bookG.add(book)
  add(bookG, .08, .03, V(.27, dy + .015, 1.6), { name: 'book' })
  const note = new THREE.Mesh(new THREE.BoxGeometry(.1, .004, .075), mat('#f4ecc8')); note.rotation.y = -.4
  const noteG = new THREE.Group(); noteG.add(note)
  add(noteG, .05, .004, V(.3, dy + .002, 1.42), { name: 'paper note' }).paper = true
  // answer notes: screen.js prints every cat answer on one and none ever goes; it lands on a clear spot of the desk, or once the desk is full on top of what lies there,
  // and is a thing like the rest (pushed, swatted off). Paper slides over paper: notes don't shove each other, they rest on each other (support()), so 100 make piles.
  const rnd = THREE.MathUtils.randFloat
  function printNote(text) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 96
    const x = c.getContext('2d'); x.fillStyle = '#f4ecc8'; x.fillRect(0, 0, 128, 96); x.fillStyle = '#3a3550'; x.font = '14px sans-serif'
    let line = '', y = 18
    for (const w of text.split(' ')) { if (x.measureText(line + w).width > 116 && line) { x.fillText(line, 6, y); line = ''; y += 16 } line += w + ' ' }
    if (y < 96) x.fillText(line, 6, y)
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace
    const mesh = new THREE.Mesh(note.geometry, new THREE.MeshLambertMaterial({ map })); mesh.rotation.y = rnd(-.6, .6)
    const G = new THREE.Group(); G.add(mesh)
    const onDesk = things.filter(t => Math.abs(t.pos.y - dy) < .15)
    let at = null
    for (let i = 0; i < 40 && !at; i++) { const P = V(rnd(SURF[1].x0 + .07, SURF[1].x1 - .07), dy + .002, rnd(DESK.z0 + .07, DESK.z1 - .07)); if (onDesk.every(t => Math.hypot(t.pos.x - P.x, t.pos.z - P.z) > t.r + .065)) at = P }
    if (!at) {   // no clear spot: it drops onto whatever lies there
      at = V(rnd(-.03, .55), 0, rnd(1.2, 1.7))
      at.y = Math.max(dy, ...things.filter(u => u.paper && u.box?.containsPoint(BP.set(at.x, u.box.min.y, at.z))).map(u => u.box.max.y)) + .01
    }
    const t = add(G, .05, .004, at, { name: 'paper note' }); t.paper = true; mesh.castShadow = false   // 100 of them: no extra draw in the shadow pass
    t.mesh.position.copy(t.pos); bounds(t)   // ready for the tail's pushOut before the next update
    return t
  }
  const mouse = new THREE.Mesh(new THREE.SphereGeometry(.03, 12, 8), mat('#d6caa2')); mouse.scale.set(.8, .45, 1.2)
  const mouseG = new THREE.Group(); mouseG.add(mouse)
  add(mouseG, .035, .027, V(.51, dy + .0135, 1.6), { name: 'computer mouse' })
  for (const [x, flower] of [[-1.38, true], [.2, false], [1.05, true]]) {   // potted plants on top of the shelf wall
    const pl = new THREE.Group()
    pl.add(new THREE.Mesh(new THREE.CylinderGeometry(.06, .045, .1, 14), mat('#c8642e')))
    for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(new THREE.ConeGeometry(.03, .16, 6), mat(i % 2 ? '#3f9a3a' : '#6cc44a')); l.position.set(Math.cos(i * 1.3) * .025, .12, Math.sin(i * 1.3) * .025); l.rotation.set(Math.sin(i * 1.3) * .5, 0, -Math.cos(i * 1.3) * .5); pl.add(l) }
    if (flower) { const fl = new THREE.Mesh(new THREE.SphereGeometry(.03, 10, 8), mat('#e0402a')); fl.position.y = .22; pl.add(fl) }
    add(pl, .06, .1, V(x, S.shelf.y + .05, -2.45), { name: 'plant' })
  }
  const sy = S.shelf.y   // small things on the shelf for the cat to knock off, near its ends (it is only 30 cm deep: it can only push along it)
  const jingle = new THREE.Mesh(new THREE.SphereGeometry(.03, 14, 10), mat('#3b8fd0'))
  add(jingle, .03, .06, V(-1.18, sy + .03, -2.45), { roll: true, name: 'jingle ball' })
  const eraser = new THREE.Mesh(new THREE.BoxGeometry(.06, .02, .03), mat('#f08ab0')); const eraserG = new THREE.Group(); eraserG.add(eraser)
  add(eraserG, .035, .02, V(1.19, sy + .01, -2.45), { name: 'eraser' })
  const felt = new THREE.Mesh(new THREE.SphereGeometry(.03, 12, 8), mat('#4fae4a')); felt.scale.set(1.6, .6, .8); const fish = new THREE.Group(); fish.add(felt)
  add(fish, .045, .035, V(-.8, sy + .018, -2.45), { name: 'felt fish' })
  const yarn = new THREE.Mesh(new THREE.SphereGeometry(.05, 18, 12), mat('#b8352c'))
  add(yarn, .05, .1, V(-.5, .05, .1), { roll: true, name: 'yarn ball' })
  const toy = new THREE.Group()
  const tb = new THREE.Mesh(new THREE.SphereGeometry(.03, 10, 8), mat('#9a9aa6')); tb.scale.set(.8, .7, 1.4); toy.add(tb)
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(.003, .003, .09), mat('#e3a0b0')); tail.rotation.x = Math.PI / 2 - .3; tail.position.z = -.07; toy.add(tail)
  add(toy, .035, .04, V(.2, .02, -.3), { name: 'toy mouse' })

  // same small physics as the test room; things rest on the room's surfaces and the computer's half of the desk
  function support(t) {
    let y = 0
    for (const s of SUPPORT) if (t.pos.x > s.x0 && t.pos.x < s.x1 && t.pos.z > s.z0 && t.pos.z < s.z1 && s.y <= t.pos.y - t.lo + .02) y = Math.max(y, s.y)
    const p = pillowUnder(t); if (p <= t.pos.y - t.lo + .02) y = Math.max(y, p)
    t.onPillow = p > 0 && y === p
    for (const u of things) { const b = u.box; if (u.paper && b && u !== t && t.pos.x > b.min.x && t.pos.x < b.max.x && t.pos.z > b.min.z && t.pos.z < b.max.z && b.min.y < t.box.min.y - .001 && b.max.y <= t.box.min.y + .02) y = Math.max(y, b.max.y) }   // a note lying lower under it
    return y
  }
  // the pillow's top, a tilted plane (7°): things land and rest on it (the cat sinks into it instead); -1 off the pillow. Under a thing: the plane's
  // highest point under its footprint shrunk to half: a ball touches at its centre, a box at its uphill corner; this is between the two
  const PIL = { inv: pillow.quaternion.clone().invert(), top: V(0, .15, 0).applyQuaternion(pillow.quaternion).add(pillow.position), n: V(0, 1, 0).applyQuaternion(pillow.quaternion) }, PL = V()
  const pillowAt = (x, z) => { const y = PIL.top.y - (PIL.n.x * (x - PIL.top.x) + PIL.n.z * (z - PIL.top.z)) / PIL.n.y; PL.set(x, y, z).sub(PIL.top).applyQuaternion(PIL.inv); return Math.abs(PL.x) < .25 && Math.abs(PL.z) < .35 ? y : -1 }
  const pillowUnder = t => { if (pillowAt(t.pos.x, t.pos.z) < 0) return -1; const b = t.box, x = t.pos.x, z = t.pos.z, hx = (b.max.x - b.min.x) / 4, hz = (b.max.z - b.min.z) / 4; return Math.max(pillowAt(x - hx, z - hz), pillowAt(x + hx, z - hz), pillowAt(x - hx, z + hz), pillowAt(x + hx, z + hz)) }
  const prev = [], CV = []   // last contact positions and their speeds, reused every frame
  const out = (t, m) => { if (m.lengthSq() > 1e-8) t.sleep = 0; t.pos.add(m); t.mesh.position.copy(t.pos); t.box.translate(m); const n = DIFF.copy(m).normalize(), v = t.vel.dot(n); if (v < 0) t.vel.addScaledVector(n, -v) }   // (DIFF: scratch)
  function update(dt, contacts = NO_CONTACTS) {
    dt = Math.min(dt, .05)
    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i]; CV[i] ??= V()
      if (prev[i] && dt > 0) CV[i].copy(c.p).sub(prev[i]).divideScalar(dt); else CV[i].set(0, 0, 0)
      prev[i] ??= V(); prev[i].copy(c.p)
    }
    // a thing lying still for a while sleeps: no physics until a paw, the tail or a moving thing comes near (100 notes on the desk cost 3x a frame awake)
    const near = t => { for (const c of contacts) if (t.pos.distanceToSquared(c.p) < (t.r + c.r + t.h + .08) ** 2) return true; return false }
    for (const t of things) if (t.sleep > SLEEP && near(t)) t.sleep = 0
    for (const t of things) {
      if (t.sleep > SLEEP) continue
      t.lo = t.mesh.position.y - bounds(t).min.y   // centre to lowest point, as it lies now (tipped over too)
      const ground = support(t), air = t.pos.y - t.lo > ground + .002
      if (air) { t.vel.y -= 9.8 * dt; t.down = false } else {
        if (t.vel.y < -.6) {
          t.vel.y *= -.28; t.vel.x *= .6; t.vel.z *= .6
          if (!t.roll && !t.fallen && Math.random() < .8) { t.fallen = true; t.h = t.r * 1.6 }
        } else t.vel.y = 0
        t.pos.y = ground + t.lo
        const k = t.roll ? 1.2 : 6; t.vel.x *= Math.exp(-k * dt); t.vel.z *= Math.exp(-k * dt)
        if (t.roll && t.onPillow) { const g = 9.8 * 5 / 7 * PIL.n.y; t.vel.x += g * PIL.n.x * dt; t.vel.z += g * PIL.n.z * dt }   // a ball on the tilted pillow rolls downhill (5/7: rolling, not sliding)
        t.spin.multiplyScalar(Math.exp(-8 * dt))
      }
      for (let i = 0; i < contacts.length; i++) {
        const c = contacts[i], d = DIFF.copy(t.pos).sub(c.p); d.y = Math.sign(d.y) * Math.max(0, Math.abs(d.y) - t.h / 2)
        const dist = d.length(), min = t.r + c.r
        if (dist < min && dist > 1e-6) {
          const n = d.divideScalar(dist); n.y = Math.max(0, n.y) * .3; n.normalize()
          t.pos.addScaledVector(n, (min - dist) * .8)
          const push = Math.max(0, CV[i].dot(n)) + .15
          t.vel.addScaledVector(n, push * .9); t.vel.y += air ? 0 : .02
          t.spin.set(n.z * 9, 0, -n.x * 9)
        }
      }
      t.pos.addScaledVector(t.vel, dt)
      if (t.pos.y - t.lo < ground) t.pos.y = ground + t.lo   // a fast fall lands on what was under it, not past it (one frame can drop 15 cm: through the bed)
      t.pos.x = Math.min(ROOM.x1 - .1 - t.r, Math.max(ROOM.x0 + .1 + t.r, t.pos.x)); t.pos.z = Math.min(ROOM.z1 + .1 - t.r, Math.max(ROOM.z0 + t.r, t.pos.z))
      if (air) t.q.premultiply(Q.setFromEuler(E.set(t.spin.x * dt, t.spin.y * dt, t.spin.z * dt)))
      else {
        if (t.roll) { const rv = RV.set(t.vel.z, 0, -t.vel.x).multiplyScalar(dt / Math.max(t.r, .01)); t.q.premultiply(Q.setFromEuler(E.set(rv.x, 0, rv.z))) }
        else { const up = UP.set(0, 1, 0).applyQuaternion(t.q), want = t.fallen ? WANT.set(up.x, 0, up.z).lengthSq() > 1e-4 ? WANT.normalize() : WANT.set(1, 0, 0) : WANT.set(0, 1, 0)
          t.q.premultiply(Q.setFromUnitVectors(up, TILT.copy(up).lerp(want, Math.min(1, dt * 10)).normalize())) }
      }
      t.mesh.quaternion.copy(t.q)
      if (!air) { t.lo = t.mesh.position.y - bounds(t).min.y; t.pos.y = ground + t.lo }   // lying down turns it: rest on its new lowest point now, not next frame
      t.mesh.position.copy(t.pos)
      t.sleep = !air && t.vel.lengthSq() < 1e-6 && t.spin.lengthSq() < 1e-4 ? (t.sleep ?? 0) + 1 : 0
    }
    for (const t of things) if (t.sleep === 0) for (const u of things) if (u.sleep > SLEEP && u.box && t.box.min.x < u.box.max.x + .02 && t.box.max.x > u.box.min.x - .02 && t.box.min.z < u.box.max.z + .02 && t.box.max.z > u.box.min.z - .02 && t.box.min.y < u.box.max.y + .02 && t.box.max.y > u.box.min.y - .02) u.sleep = 0   // a moving thing wakes what it touches (the note under a pile, the one it lands on); one still counting to SLEEP wakes nothing
    // things don't go into the fixed pieces or into each other: the shortest way out of the footprints, then no speed into it
    // and not into the cat's tail; a few passes, since out of one piece can be into the next
    for (const t of things) if (!(t.sleep > SLEEP)) bounds(t)
    for (let pass = 0, moved = true; moved && pass < 3; pass++) {
      moved = false
      for (let i = 0; i < things.length; i++) {
        const t = things[i], st = t.sleep > SLEEP
        if (!st) for (const s of solid) { if (s.soft && t.box.min.y >= pillowUnder(t) - .005 && pillowUnder(t) > 0) continue; const m = apart(t.box, s); if (m) { out(t, m); moved = true } }   // on the pillow: not pushed off its side
        for (const c of contacts) if (c.tail) {
          TB.min.set(c.p.x - c.r, c.p.y - c.r, c.p.z - c.r); TB.max.set(c.p.x + c.r, c.p.y + c.r, c.p.z + c.r)
          const m = apart(t.box, rect(TB, RECT_B)); if (m) { out(t, m); moved = true }
        }
        for (let j = i + 1; j < things.length; j++) { const u = things[j]; if (t.paper && u.paper || st && u.sleep > SLEEP) continue; const m = apart(t.box, rect(u.box, RECT_B)); if (m) { m.multiplyScalar(.5); out(t, m); out(u, m.negate()); moved = true } }
      }
    }
    // the dangling toy: a damped pendulum; a paw (or the head) passing through the pom gives it a push
    const PV = pom.getWorldPosition(DIFF)
    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i]; if (c.tail || c.r > .03) continue
      if (c.p.distanceTo(PV) < c.r + .045) { swing.w.x -= CV[i].z * 1.8; swing.w.z += CV[i].x * 1.8 }   // a paw sweeping one way swings the pom that way (the pendulum hangs down: +z needs a turn about x the other way)
    }
    for (const k of ['x', 'z']) { swing.w[k] += (-30 * swing.a[k] - .9 * swing.w[k]) * dt; swing.a[k] = Math.max(-.7, Math.min(.7, swing.a[k] + swing.w[k] * dt)) }
    dangle.rotation.set(swing.a.x, 0, swing.a.z)
    const ft = performance.now() / 1000
    for (let i = 0; i < fishes.length; i++) { const f = fishes[i], a = ft * (.5 + i * .17) + i * 2; f.position.set(fx + Math.sin(a) * fw * .32, .66 + i * .06 + Math.sin(ft * .7 + i) * .02, fz + Math.cos(a) * fd * .3); f.rotation.y = a + Math.PI / 2 }
  }
  function reset() { for (const t of things) { t.sleep = 0; t.pos.copy(t.home); t.vel.set(0, 0, 0); t.spin.set(0, 0, 0); t.q.identity(); t.fallen = false; t.h = t.h0 } update(0) }
  // every fixed piece as a footprint (a rectangle turned about y) and a height range
  const solid = [], mine = new Set(things.map(t => t.mesh))
  g.updateMatrixWorld(true)
  g.traverse(o => {
    let top = o; while (top.parent && top.parent !== g) top = top.parent
    if (!o.isMesh || mine.has(top) || ['walls', 'roof'].includes(top.userData.part)) return
    o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, e = o.matrixWorld.elements
    const c = [0, 1, 2, 3, 4, 5, 6, 7].map(i => V(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(o.matrixWorld))
    const ax = V(e[0], 0, e[2]).lengthSq() > 1e-6 ? V(e[0], 0, e[2]).normalize() : V(1, 0, 0), az = V(-ax.z, 0, ax.x)
    const [u0, u1] = span(c, ax), [w0, w1] = span(c, az), ys = c.map(p => p.y)
    const q = [[u0, w0], [u1, w0], [u1, w1], [u0, w1]].map(([u, w]) => ax.clone().multiplyScalar(u).addScaledVector(az, w))
    solid.push({ hung: /^drawing/.test(top.userData.part), soft: o.userData.soft, q, ax, az, u0, u1, w0, w1, y0: Math.min(...ys), y1: Math.max(...ys), x0: Math.min(...q.map(p => p.x)), x1: Math.max(...q.map(p => p.x)), z0: Math.min(...q.map(p => p.z)), z1: Math.max(...q.map(p => p.z)) })
  })
  update(0)
  // a ball of radius r at p (a point of the cat) out of the walls, the fixed pieces and the things: of each box it is in, the shortest of its six ways out that lands clear of every box
  // (out of a seat's base can be into its cushion; the first way out is not always free). only: just the walls and what hangs on them. True if it moved
  const UX = V(1, 0, 0), UZ = V(0, 0, 1), SC = [{ ax: UX, az: UZ }, { ax: UX, az: UZ }], CAND = V(), BEST = V(), FREE = V()   // scratch: two box views (one is read while the other tests), three points
  function boxAt(i, only, k) {
    if (i < solid.length) return only && !solid[i].hung ? null : solid[i]
    if (only) return null
    const b = things[i - solid.length].box, c = SC[k]
    c.u0 = b.min.x; c.u1 = b.max.x; c.w0 = b.min.z; c.w1 = b.max.z; c.y0 = b.min.y; c.y1 = b.max.y; return c
  }
  const within = (p, r, s) => {   // r less 10 µm: a ball resting right on a face is out
    r -= 1e-5
    if (p.y <= s.y0 - r || p.y >= s.y1 + r) return false
    const u = p.x * s.ax.x + p.z * s.ax.z, w = p.x * s.az.x + p.z * s.az.z
    return u > s.u0 - r && u < s.u1 + r && w > s.w0 - r && w < s.w1 + r
  }
  function pushOut(p, r, only) {
    const n = solid.length + (only ? 0 : things.length), wall = () => {
      const lo = wallX(-1, p.y) + r, hi = wallX(1, p.y) - r, back = ROOM.z0 + r, x = p.x, z = p.z
      p.x = Math.min(hi, Math.max(lo, p.x)); p.z = Math.max(back, p.z); return p.x !== x || p.z !== z
    }
    let any = wall()
    for (let pass = 0; pass < 4; pass++) {
      let bd = Infinity, fd = Infinity, found = false, free = false
      for (let i = 0; i < n; i++) {
        const s = boxAt(i, only, 0); if (!s || !within(p, r, s)) continue
        found = true
        const u = p.x * s.ax.x + p.z * s.ax.z, w = p.x * s.az.x + p.z * s.az.z
        for (let k = 0; k < 6; k++) {   // out through the u0, u1, w0, w1, bottom and top faces
          const d = [u - s.u0 + r, s.u1 + r - u, w - s.w0 + r, s.w1 + r - w, p.y - s.y0 + r, s.y1 + r - p.y][k]
          CAND.copy(p)
          if (k < 2) CAND.addScaledVector(s.ax, k ? d : -d); else if (k < 4) CAND.addScaledVector(s.az, k === 3 ? d : -d); else CAND.y += k === 5 ? d : -d
          if (d < bd) { bd = d; BEST.copy(CAND) }
          if (d < fd) { let clear = CAND.x > wallX(-1, CAND.y) + r - 1e-6 && CAND.x < wallX(1, CAND.y) - r + 1e-6 && CAND.z > ROOM.z0 + r - 1e-6; for (let j = 0; j < n && clear; j++) { const o = boxAt(j, only, 1); if (o && within(CAND, r, o)) clear = false } if (clear) { fd = d; FREE.copy(CAND); free = true } }
        }
      }
      if (!found) break
      p.copy(free ? FREE : BEST); any = true
    }
    return wall() || any
  }
  const toyPos = () => { g.updateMatrixWorld(true); return pom.getWorldPosition(V()) }   // where the pom is now
  return { group: g, toyPos, surfaces: SURF, blocks: BLOCK, things, update, reset, printNote, pushOut, lamps, screenLight, panes, monitor: pc, bowls, underBed: .28,
    fill(kind) { for (const b of bowls) if (!kind || b.kind === kind) b.level = 1; showBowls() },
    eat(kind, amount) { const b = bowls.find(b => b.kind === kind), had = b.level; b.level = Math.max(0, b.level - amount); showBowls(); return had - b.level },
    surfaceAt: (x, z, y) => SURF.filter(s => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && Math.abs(s.y - y) < .05).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0] ?? SURF[0] }   // the nearest height: in the box (1 cm up), not on the floor
}
