// The cat's head: picks what to do next and steers the body there. No AI: needs, weighted dice and a few rules.
// Needs drift with time (energy, hunger, thirst, play, affection, curiosity, warmth); the clock and the weather tilt the dice.
// Wanders, rests, sleeps (in the sun, by the radiator), eats and drinks, has zoomies at dusk, watches the rain, hides from storms,
// jumps up onto furniture and down again, swats things off the table, chases a light dot, purrs when petted.
import * as THREE from '../vendor/three.module.js'

// how the tail is carried during each kind of plan; the rest are relaxed (level or a little low, the tip hooked up)
const TAIL_OF = { come: 'greet', beg: 'greet', meow: 'greet', wake: 'greet', pet: 'greet', chase: 'hunt', bat: 'hunt', swat: 'hunt', towerplay: 'hunt', hiss: 'annoyed', leave: 'annoyed', ignore: 'annoyed' }
export const NEEDS = ['energy', 'hunger', 'thirst', 'play', 'affection', 'curiosity', 'warmth']
// needs per second; energy and warmth are 1 when full, the others 1 when urgent
export function drift(n, dt, { day = false, dusk = false, cold = false, asleep = false, warm = false } = {}) {
  const c = x => Math.min(1, Math.max(0, x))
  n.energy = c(n.energy + dt * (asleep ? 1 / 90 : -(day ? 1.5 : 1) / 700))
  n.hunger = c(n.hunger + dt / 400)
  n.thirst = c(n.thirst + dt / 450)
  n.play = c(n.play + dt * (dusk ? 2 : 1) / 250)
  n.affection = c(n.affection + dt / 350)
  n.curiosity = c(n.curiosity + dt * (asleep ? 0 : 1 / 200))
  n.warmth = c(n.warmth + dt * (warm ? 1 / 40 : cold ? -1 / 180 : -1 / 900))
  return n
}
// how much the cat wants each thing on the floor right now (0 = not at all)
export function scores(n, w) {
  const tired = 1 - n.energy, chilly = 1 - n.warmth
  if (w.calm) return { rest: .5 + tired, sleep: tired * 2 }   // reduced motion: sits and sleeps where it is
  return {
    wander: .5 + n.curiosity * .8,
    rest: .5 + tired * .8,
    sleep: tired ** 1.5 * 3 * (w.day ? 1.8 : 1),
    sun: w.sun ? .4 + tired * 2.5 + chilly * 1.5 : 0,
    radiator: w.cold ? .3 + chilly * 4 : 0,
    window: w.rain ? 2.5 + n.curiosity : n.curiosity * .5,
    hide: w.storm ? 4 : 0,
    eat: n.hunger > .45 ? n.hunger * 4 : 0,
    drink: n.thirst > .5 ? n.thirst * 3 : 0,
    zoomies: n.energy < .35 ? 0 : w.dusk ? .8 + n.play * 3 : n.play > .8 && n.energy > .6 ? .6 : 0,
    bat: n.play * 1.5,
    table: (w.left ? 1.2 : .2) * (.5 + n.curiosity + n.play * .5),
    up: .4 + n.curiosity * .8,
    come: n.affection > .6 ? n.affection * 2 : 0,
  }
}
// things it may fancy doing on its own, apart from the everyday dice above (each is also a command, see commands.js). since: seconds since it last did each
// (what it has not done for a while gets likelier: in half an hour everything comes up); w.things / w.floorThing: something to knock about, or lying on the floor
export const WHIMS = ['sit', 'lie', 'look', 'groom', 'stretch', 'quiet', 'paw', 'meow', 'hiss', 'purr', 'away', 'play', 'zoomies', 'push', 'chase', 'scratch', 'knead', 'keyboard', 'shelf', 'window', 'tower', 'towerplay', 'goto', 'bed']
export function whims(n, w = {}, since = {}) {
  const tired = 1 - n.energy, spry = n.energy > .3 ? 1 : 0
  const base = {
    sit: .5, lie: .5 + tired * .5, look: .3 + n.affection * .6, groom: .9, stretch: .5 + tired * .3, quiet: .25, paw: .1 + n.affection * .3,
    meow: .4 + n.hunger * .6 + n.affection * .3, hiss: .1 + (w.storm ? .2 : 0), purr: n.affection > .4 ? n.affection * .8 : .15, away: n.affection < .35 ? .4 : .12,
    play: spry * (.1 + n.play * .9), zoomies: spry * (.05 + n.play * .5), push: w.things ? spry * (.3 + n.play * .7) : 0, chase: w.floorThing ? spry * (.3 + n.play * .6) : 0,
    scratch: spry * (.35 + n.play * .4), knead: .25 + tired * .7, keyboard: spry * (.35 + n.curiosity * .5), shelf: spry * (.35 + n.curiosity * .5),
    window: (w.rain || w.snow ? 1.2 : .35) + n.curiosity * .3, tower: spry * .4, towerplay: spry * (.3 + n.play * .6), goto: spry * .3, bed: .2 + tired * .8,
  }
  return Object.fromEntries(WHIMS.map(k => [k, base[k] * (1 + Math.min(30, (since[k] ?? 900) / 50))]))
}
// one of the best three, by dice
export function choose(sc, rand = Math.random) {
  const top = Object.entries(sc).filter(([, k]) => k > 0).sort((a, b) => b[1] - a[1]).slice(0, 3)
  let r = rand() * top.reduce((s, [, k]) => s + k, 0)
  for (const [v, k] of top) if ((r -= k) <= 0) return v
  return top[0][0]
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
const rnd = (a, b) => a + Math.random() * (b - a)
const pick = w => { let r = Math.random() * w.reduce((s, [, k]) => s + k, 0); for (const [v, k] of w) if ((r -= k) <= 0) return v; return w[0][0] }
const edgeM = s => [Math.min(.1, (s.x1 - s.x0) / 2 - .005), Math.min(.1, (s.z1 - s.z0) / 2 - .005)]   // how far in from an edge a jump may land or start: less on a small surface (the keyboard)
const inside = (s, x, z, m = 0) => x > s.x0 + m && x < s.x1 - m && z > s.z0 + m && z < s.z1 - m

const IN_PLACE = new Set(['sit', 'lie', 'sleep', 'quiet', 'groom', 'stretch', 'look'])   // reduced motion: commands the cat can obey where it is
// a standing cat's paws reach .17 ahead of its centre, .14 behind (the hocks) and .06 to each side: keep all four on what it stands on
// (m more inside); a surface too small for the turned cat centres it. Asleep in the box its legs, stretched out to its left, stay in too
export function keepOn(s, st, m = .01) {
  const sn = Math.sin(st.yaw), cs = Math.cos(st.yaw), [a, b] = [(s.rim ? .08 : .06) + (.28 - (s.rim ? .08 : .06)) * clamp(Math.abs(st.p?.hipRoll ?? 0) / 1.2, 0, 1), s.rim ? -.08 : -.06]   // asleep on its side its legs reach 28 cm to its left, while it rolls over and after (hipRoll)
  const fw = s.rim ? .21 : .17, bw = s.rim ? -.24 : -.14   // in the box all of the cat counts, not just its paws: 8 cm to each side, 21 ahead and 24 behind (a stretch or a groom reaches further than the box is long: it sits up there instead, see rest)
  let x0 = 0, x1 = 0, z0 = 0, z1 = 0
  for (const [f, l] of [[fw, a], [fw, b], [bw, a], [bw, b]]) {
    const x = f * sn + l * cs, z = f * cs - l * sn
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z)
  }
  const fit = (v, a, b) => a <= b ? clamp(v, a, b) : (a + b) / 2
  st.x = fit(st.x, s.x0 + m - x0, s.x1 - m - x1); st.z = fit(st.z, s.z0 + m - z0, s.z1 - m - z1)
}

const wallPush = V()   // scratch
const YOU = V(.38, 1.5, 3.6)   // where the person stands (the camera)
const WINDOW = V(-1.75, 1.15, -.68)   // the big window over the window seat
const RADIATOR = V(-1.47, .2, -.68)

export function makeBrain(cat, room, { sky = { state: () => ({}) }, calm = false, type = () => {} } = {}) {   // type(ch): a letter the cat typed on the keyboard (null: it is done)
  cat.state.keepIn = p => { const y = p.y, s = here(); room.pushOut(p, .08, true); p.y = y; if (s.rim) { p.x = clamp(p.x, s.x0 + .025, s.x1 - .025); p.z = clamp(p.z, s.z0 + .025, s.z1 - .025) } }   // in the box: on its floor, not through its sides
  const st = cat.state, steps = [], solid = room.surfaces.filter(s => s.name !== 'floor' && room.blocks.some(b => b.name === s.name))   // real furniture, full footprint (the other blocks are floor the camera can't see)
  let doing = 'start', look = null, kind = 'start', stepMood = {}, heard = { mood: {}, t: 0 }
  const needs = { energy: rnd(.5, .9), hunger: rnd(.1, .4), thirst: rnd(.1, .4), play: rnd(.2, .5), affection: rnd(.2, .5), curiosity: rnd(.3, .6), warmth: rnd(.6, .9) }
  let pet = { on: false, t: 0, idle: 0, limit: 0 }, dot = null, warmSpot = false, later = null, pending = null
  const stats = { own: {}, told: {} }, lastAt = {}   // what it did by itself / when told, and when (seconds of its own time) it last did each
  let clock = 0
  const tally = (name, own = true) => { const o = own ? stats.own : stats.told; o[name] = (o[name] ?? 0) + 1; if (own) lastAt[name] = clock }
  const here = () => room.surfaceAt(st.x, st.z, st.y)
  const raised = () => room.surfaces.filter(s => s.name !== 'floor')
  const free = (x, z) => inside(room.surfaces[0], x, z, .15) && !raised().some(s => inside(s, x, z, -.12)) && room.blocks.every(b => !inside(b, x, z, -.12))   // open floor, not under anything, not where the camera can't see
  const farthest = (s, m, from, clear) => { let best = null, far = -1; for (let i = 0; i < 12; i++) { const P = randomOn(s, m), d = Math.hypot(P.x - from.x, P.z - from.z) * (!clear || route(from, P).length === 1 ? 1 : .01); if (d > far) { best = P; far = d } } return best }   // the farthest of 12 random spots from `from`; clear: in a clear straight line (zoomies)
  const surf = n => room.surfaces.find(r => r.name === n)
  const randomOn = (s, m) => { for (let i = 0; i < 40; i++) { const x = rnd(s.x0 + m, s.x1 - m), z = rnd(s.z0 + m, s.z1 - m); if (s.name !== 'floor' || room.blocks.every(b => !inside(b, x, z, -.15))) return V(x, s.y, z) } return V(st.x, st.y, st.z) }

  // floor paths: the shortest way round every block on a 10 cm grid (furniture, and floor the camera can't see), then straightened
  function route(from, to) {
    if (here().name !== 'floor') return [to]
    const F = room.surfaces[0], c = .1, nx = Math.ceil((F.x1 - F.x0) / c), nz = Math.ceil((F.z1 - F.z0) / c)
    const cell = P => [clamp(Math.floor((P.x - F.x0) / c), 0, nx - 1), clamp(Math.floor((P.z - F.z0) / c), 0, nz - 1)]
    const mid = (i, j) => V(F.x0 + (i + .5) * c, 0, F.z0 + (j + .5) * c)
    const open = (i, j) => { const P = mid(i, j); return room.blocks.every(b => !inside(b, P.x, P.z, -.1)) }
    const [si, sj] = cell(from), [gi, gj] = cell(to), prev = new Map([[si * 1000 + sj, -1]]), queue = [[si, sj]]
    while (queue.length) {   // breadth first; start and goal may sit at a block's edge
      const [i, j] = queue.shift(); if (i === gi && j === gj) break
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const a = i + di, b = j + dj, k = a * 1000 + b
        if (a < 0 || b < 0 || a >= nx || b >= nz || prev.has(k) || !((a === gi && b === gj) || open(a, b)) || (di && dj && !(open(i + di, j) && open(i, j + dj)))) continue
        prev.set(k, i * 1000 + j); queue.push([a, b])
      }
    }
    if (!prev.has(gi * 1000 + gj)) return [to]   // walled in: walk straight, as before
    const cells = []; for (let k = gi * 1000 + gj; k !== -1; k = prev.get(k)) cells.unshift(mid(Math.floor(k / 1000), k % 1000))
    cells[0] = from.clone(); cells[cells.length - 1] = to.clone()
    const clear = (A, B) => { for (let u = 0; u <= 1; u += .05 / Math.max(.05, A.distanceTo(B))) { const [i, j] = cell(A.clone().lerp(B, u)); if (!open(i, j) && !(i === gi && j === gj) && !(i === si && j === sj)) return false } return true }
    const out = []; let at = cells[0]
    for (let k = 1; k < cells.length; k++) if (k === cells.length - 1 || !clear(at, cells[k + 1])) { out.push(cells[k]); at = cells[k] }   // keep only the turns
    out[out.length - 1] = to; return out
  }

  // steps: each runs every frame until it returns true
  const go = (P, cruise, pass = false) => { let t = 0, limit = 0; return dt => {   // pass: a waypoint, walk on through it without stopping
    const dx = P.x - st.x, dz = P.z - st.z, dist = Math.hypot(dx, dz)
    limit ||= 4 + 2.5 * dist / cruise
    if ((t += dt) > limit) { cat.walk(0); return true }   // can't get there: give up, the next plan starts from here
    if (pass && dist < .08 + st.v * .25) return true
    if (dist < .035) { cat.walk(0); return st.v < .03 }
    const err = wrap(Math.atan2(dx, dz) - st.yaw), v = st.v, maxTurn = 1.8 / (1 + v * 1.1)
    // slow down to arrive, and enough to turn onto the point instead of circling it (turn radius v / turn must fit)
    const fit = maxTurn * dist / (2 * Math.abs(Math.sin(err)) + 1e-3)
    const speed = Math.min(cruise * Math.max(.3, Math.cos(err)) ** 2, fit, pass ? 9 : .08 + 1.4 * dist)   // brake early: speed builds and dies slowly
    cat.walk(Math.max(.08, speed), clamp(err * 1.8 - st.tv * .25, -1, 1) * maxTurn)   // the -tv term damps the weaving
    return false
  } }
  const face = toward => dt => {   // small steps round on the spot until it faces the point
    const err = wrap(Math.atan2(toward.x - st.x, toward.z - st.z) - st.yaw)
    if (Math.abs(err) < .12) { cat.walk(0); return st.v < .02 }
    cat.walk(.05, Math.sign(err) * Math.min(1.6, Math.abs(err) * 3)); return false
  }
  const goVia = (P, cruise, pass = false, from = V(st.x, 0, st.z)) => route(from, P).map((w, i, all) => go(w, cruise, pass || i < all.length - 1))
  const dashes = (n, speed) => { const out = []; let at = V(st.x, 0, st.z)   // zoomies: each dash starts where the last one ends; too fast to turn round anything
    for (let i = 0; i < n; i++) { const P = farthest(room.surfaces[0], .25, at, true); out.push(...goVia(P, speed(), i < n - 1, at)); at = P } return out }
  const rest = (pose, secs) => { let t = 0; return dt => { if (t === 0) { cat.walk(0); cat.set(['stretch', 'groom'].includes(pose) && here().rim ? 'sit' : pose) } t += dt; return t > secs } }
  const wait = secs => { let t = 0; return dt => (t += dt) > secs }
  const act = f => () => (f(), true)
  const jump = (L, over) => { let state = 0; return () => { if (state === 0) { cat.jump(L, () => { state = 2 }, over); state = 1 } return state === 2 } }
  const over = (...ss) => Math.max(0, ...ss.map(s => s.rim ? s.rim + .16 : 0))   // into or out of the box: leap high enough that the paws clear its rim
  const tooShort = (s, n) => s.rim && (n.x ? s.x1 - s.x0 : s.z1 - s.z0) < .42   // the box is shorter than the cat one way: in and out only along its length

  // jumping: land a little inside the target's edge nearest the cat; take off a stride outside it (from the floor) or from the edge of where it stands
  function jumpPlan(target) {
    const from = here(), [mx, mz] = edgeM(target), cx = clamp(st.x, target.x0 + mx, target.x1 - mx), cz = clamp(st.z, target.z0 + mz, target.z1 - mz)
    if (from.rim && target !== from) {   // out of the box first: no room in it to turn and leap; then the leap, before whatever was planned after it
      if (!jumpDownPlan()) return false
      steps.push(() => { const after = steps.splice(1); jumpPlan(target); steps.push(...after); return true })
      doing = 'jump to ' + target.name; return true
    }
    const edges = [0, .4, -.4, .8, -.8, 1.3, -1.3].flatMap(o => {   // the edge point nearest the cat, then a few steps along each edge (the nearest may be blocked: the box in front of the bed)
      const x = clamp(cx + o, target.x0 + mx, target.x1 - mx), z = clamp(cz + o, target.z0 + mz, target.z1 - mz)
      return [[V(-1, 0, 0), target.x0, z], [V(1, 0, 0), target.x1, z], [V(0, 0, -1), x, target.z0], [V(0, 0, 1), x, target.z1]]
    }).map(([n, x, z]) => ({ n, E: V(x, 0, z) }))
    const opts = []
    for (const { n, E } of edges) {
      if (tooShort(target, n)) continue
      const L = E.clone().addScaledVector(n, target.rim ? -.24 : -.16); L.y = target.y   // lands facing in: the hind paws need .15 (in the box the hocks behind them too)
      if (room.things.some(t => Math.hypot(t.pos.x - L.x, t.pos.z - L.z) < .15 && Math.abs(t.pos.y - target.y) < .2)) continue   // land clear of things
      let T
      if (from.name === 'floor') { T = E.clone().addScaledVector(n, .32); if (!free(T.x, T.z)) continue }
      else if (target.y - from.y > .5 && inside(from, E.x, E.z)) { T = E.clone().addScaledVector(n, .32); T.y = from.y; if (!inside(from, T.x, T.z, .08)) continue }   // a high place right overhead (shelf over the bed): take off a stride in front, not up through it
      else { T = V(clamp(E.x, from.x0 + .08, from.x1 - .08), from.y, clamp(E.z, from.z0 + .08, from.z1 - .08)); if (T.distanceTo(V(E.x, from.y, E.z)) > .45) continue }
      const dir = L.clone().sub(T).setY(0).normalize(), head = L.clone().addScaledVector(dir, .2), q = head.setY(L.y + .3).clone()   // a landing facing a wall (the shelf is no deeper than the cat is long): the head keeps off it
      if (room.pushOut(q, .06, true)) { L.x += q.x - head.x; L.z += q.z - head.z }
      const A = T.clone().addScaledVector(n, from.name === 'floor' ? .2 : 0).add(T.clone().sub(L).setY(0).normalize().multiplyScalar(from.name === 'floor' ? 0 : .14))
      if (from.name !== 'floor' && !inside(from, A.x, A.z, .03)) continue
      // high enough that the front paws, reaching .17 ahead and .12 up, pass 4 cm over the edge, not into its side
      const ue = Math.max(0, (T.x - E.x) * n.x + (T.z - E.z) * n.z - .17) / Math.hypot(L.x - T.x, L.z - T.z), dy = target.y - T.y
      const up = Math.max(over(target), ue > .05 ? (dy - .08 - dy * ue) / (4 * ue * (1 - ue)) : 0)
      opts.push({ L, T, A, up, cost: Math.hypot(T.x - st.x, T.z - st.z) - (n.x ? .4 : 0) })   // side-on leaps read better from the camera
    }
    const o = opts.sort((a, b) => a.cost - b.cost)[0]
    if (!o) return false
    steps.push(...goVia(o.A, .25, true), go(o.T, .14), face(o.L), jump(o.L, o.up), rest('stand', rnd(.4, 1)))
    doing = 'jump to ' + target.name; return true
  }
  function jumpDownPlan() {
    const s = here(), opts = [], [mx, mz] = edgeM(s)
    for (const o of [0, .3, -.3, .6, -.6]) for (const [n, E] of [[V(-1, 0, 0), V(s.x0, 0, st.z + o)], [V(1, 0, 0), V(s.x1, 0, st.z + o)], [V(0, 0, -1), V(st.x + o, 0, s.z0)], [V(0, 0, 1), V(st.x + o, 0, s.z1)]]) {   // straight off the edge, or a few steps along it
      if (tooShort(s, n)) continue
      E.x = clamp(E.x, s.x0, s.x1); E.z = clamp(E.z, s.z0, s.z1)
      if (n.x) E.z = clamp(E.z, s.z0 + mz, s.z1 - mz); else E.x = clamp(E.x, s.x0 + mx, s.x1 - mx)
      const T = E.clone().addScaledVector(n, -.18); T.y = s.y   // front paws at the edge
      const A = T.clone().addScaledVector(n, -.08)
      if (!inside(s, A.x, A.z, .02)) continue
      for (const D of s.rim ? [.34] : [.55, .45]) {   // landing this far past the edge
        const L = E.clone().addScaledVector(n, D); L.y = 0
        const below = raised().find(r => r.y < s.y && !r.rim && inside(r, L.x, L.z, .1))   // from up high (shelf) down onto what is underneath (bed)
        if (below) L.y = below.y
        else if (!free(L.x, L.z)) continue
        // push off, then fall: the arc keeps it above the top until its hind paws (.14 behind) are past the edge
        const up = s.rim ? over(s) : (s.y - L.y) / (4 * (1 - .34 / (.18 + D))) + .02
        opts.push({ L, T, A, up, cost: Math.hypot(T.x - st.x, T.z - st.z) + (s.rim && n.x * Math.sin(st.yaw) < 0 ? 1 : 0) })   // out of the box the way it faces: no room to turn round
        break
      }
    }
    const o = opts.sort((a, b) => a.cost - b.cost)[0]
    if (!o) return false
    steps.push(...(s.rim ? [] : [go(o.A, .2, true), go(o.T, .12)]), face(o.L), jump(o.L, o.up), rest('stand', rnd(.3, .8)))   // out of the box from where it stands: no room for a run-up
    doing = 'jump down'; return true
  }
  // swatting: stand behind the thing, facing the nearest edge, and paw it over
  // on the floor it bats a toy (or whatever fell) across the room instead
  function swatPlan(tries = 0, target = null, max = 4) {
    const s = here(), floor = s.name === 'floor', things = room.things.filter(t => (!target || t === target) && inside(s, t.pos.x, t.pos.z) && Math.abs(t.pos.y - t.h / 2 - s.y) < .03)
    if (!things.length || tries > max) return false
    const X = things.sort((a, b) => Math.hypot(a.pos.x - st.x, a.pos.z - st.z) - Math.hypot(b.pos.x - st.x, b.pos.z - st.z))[0]
    const ds = [[V(-1, 0, 0), X.pos.x - s.x0], [V(1, 0, 0), s.x1 - X.pos.x], [V(0, 0, -1), X.pos.z - s.z0], [V(0, 0, 1), s.z1 - X.pos.z]]
      .filter(([n]) => floor ? free(X.pos.x - n.x * .3, X.pos.z - n.z * .3) : inside(s, X.pos.x - n.x * .2, X.pos.z - n.z * .2, .05)).sort((a, b) => a[1] - b[1])
    if (!ds.length) return false
    const n = ds[floor ? ds.length - 1 : 0][0], P = X.pos.clone().addScaledVector(n, -.19); P.y = s.y   // on the floor: bat it into the open room
    const A = P.clone().addScaledVector(n, -.12)
    if (!(floor ? free(A.x, A.z) : inside(s, A.x, A.z, .04))) A.copy(P)
    let fired = false
    steps.push(act(() => { look = X.pos }), ...(floor ? goVia(A, .25, true) : [go(A, .22, true)]), go(P, .12), face(X.pos), rest('stand', rnd(.4, 1.2)),
      () => { if (!fired) { cat.swat(X.pos, n, Math.random() < .5 ? 'fL' : 'fR'); fired = true } return !cat.busy() },
      wait(.3),
      () => {   // fell? watch it go. Still there? try again
        const gone = X.pos.y < s.y - .02 || !inside(s, X.pos.x, X.pos.z)
        if (gone || floor) { steps.push(wait(.4), rest('sit', rnd(1.5, 3)), act(() => { look = null; needs.play *= .5; if (Math.random() < .4) cat.meow(2) })) }
        else swatPlan(tries + 1, target, max)
        return true
      })
    doing = (floor ? 'bat the ' : 'swat the ') + X.name; kind = floor ? 'bat' : 'swat'; return true
  }

  // a step that holds a mood (added to the pose) while it runs
  const moody = (m, step) => dt => { stepMood = typeof m === 'function' ? m() : m; return step(dt) }
  // sleep: energy (and warmth, in a warm spot) fills up; wakes with a yawn and a stretch
  const snooze = (secs, warm = false) => [rest('loaf', rnd(2, 4)),
    (() => { let t = 0; return dt => { if (t === 0) cat.set('sleep'); t += dt; warmSpot = warm; return t > secs || needs.energy >= 1 && t > 8 } })(),
    act(() => { cat.yawn(); tally('wake') }), rest('stretch', 2)]
  // walk to a floor spot, turn to a point, then do the rest there
  const goTo = (P, faceTo, ...then) => [...goVia(P, rnd(.2, .28)), face(faceTo), ...then]
  // the person: their eyes are at the front, behind the desk
  const sitForYou = secs => [act(() => { look = YOU; doing = 'come to you'; kind = 'come' }), face(YOU), rest('sit', secs), act(() => { needs.affection *= .6; if (Math.random() < .7) cat.meow(2) })]

  // a sunny spot on any surface: aim from it toward the sun, nothing of the room in the way (a low winter sun often only reaches the furniture)
  const ray = new THREE.Raycaster()
  function sunSpot() {
    const sun = sky.state().sun; if (!sun) return null
    const D = V(...sun).normalize()
    for (let i = 0; i < 60; i++) {
      const s = room.surfaces[i % room.surfaces.length], P = randomOn(s, .12); if (s.name === 'floor' && !free(P.x, P.z)) continue
      ray.set(P.clone().setY(s.y + .12), D); ray.far = 12
      if (!ray.intersectObject(room.group, true).length) return { s, P }
    }
    return null
  }
  function eatPlan(only) {   // only: 'water' for a drink, else food and water
    const plan = [], food = room.bowls.find(b => b.kind === 'food'), water = room.bowls.find(b => b.kind === 'water')
    const at = b => V(b.pos.x, 0, b.pos.z - (b.r + .23))   // walk up facing the bowl, front paws well short of its rim (turning on the spot creeps forward a little)
    // then lean in: the paws stay where they are, the body slides over them, shoulders drop, the nose goes to the rim (the pose 'eat' of moves.js);
    // eats or laps (the head bobs, now and then lifts and looks round, goes back down), then leans back out the same way
    const feedAt = (b, secs, amount) => { let t = 0, p = 0, ph = 'in', from = null, dir = null, LEAN = 0
      const FEED = .105, e = x => x * x * (3 - 2 * x), need = b.kind === 'food' ? 'hunger' : 'thirst'   // FEED: how far behind the bowl's centre the body stops, nose over the rim, paws .1 from the centre; LEAN: the way there
      return dt => {
        if (!from) { from = V(st.x, 0, st.z); dir = V(b.pos.x - st.x, 0, b.pos.z - st.z); LEAN = clamp(dir.length() - FEED, 0, .3); dir.normalize(); cat.walk(0); cat.set('eat') }
        st.yaw += wrap(Math.atan2(dir.x, dir.z) - st.yaw) * Math.min(1, dt * 8)   // squares up to the bowl: the nose has to land on it
        if (ph === 'in' && (p = Math.min(1, p + dt / 1.1)) >= 1 && ((t += dt) > 1.5 || cat.muzzle().y < b.h + .012)) { t = 0; ph = 'feed'; cat.feed(b.kind === 'food' ? 'eat' : 'drink') }   // starts when the nose is down at the rim
        else if (ph === 'feed') {
          t += dt; const got = room.eat(b.kind, amount * dt / secs * (1 - st.feedLift))   // not while the head is up
          needs[need] = Math.max(0, needs[need] - got * (b.kind === 'food' ? 3 : 4))
          if (t > secs || b.level <= 0) { ph = 'out'; cat.feed(null) }   // backs out still in the eat pose: the standing paws would reach into the bowl
        } else if (ph === 'out' && (p -= dt / .9) <= 0) { p = 0; st.x = from.x; st.z = from.z; cat.set('stand'); return true }
        st.x = from.x + dir.x * LEAN * e(p); st.z = from.z + dir.z * LEAN * e(p)
        return false
      } }
    if (only !== 'water' && food.level > .05) plan.push(...goTo(at(food), food.pos, rest('stand', .3), feedAt(food, rnd(6, 10), .34), act(() => { kind = 'drink'; doing = 'drink' })))
    if (only !== 'food' && water.level > .05) plan.push(...goTo(at(water), water.pos, rest('stand', .3), feedAt(water, rnd(4, 6), .2)))
    if (only !== 'water' && food.level <= .05) plan.push(...goTo(at(food), food.pos, act(() => { look = YOU; doing = 'empty bowl: meow at you'; kind = 'beg' }), face(YOU), rest('sit', rnd(3, 5)), act(() => cat.meow(3)), rest('sit', 2)))
    steps.push(...plan, rest('sit', rnd(1, 2)), act(() => { stepMood = {} }), rest('groom', rnd(3, 6)))
    doing = only !== 'water' && food.level > .05 ? 'eat' : 'drink'; kind = 'eat'
  }
  function hidePlan() {   // storm: crawl half under the bed, ears flat, wait it out; then back out
    const B = surf('bed'), x = pick([[rnd(-1, -.7), 1], [rnd(.2, .65), 1]]), A = V(x, 0, B.z1 + .22), U = V(x, 0, B.z1 - .02)
    const crouch = { hipY: -.06, neckLift: -.35, headPitch: -.2, ears: -1.2 }
    steps.push(...goVia(A, .3).map(s => moody(crouch, s)), moody(crouch, face(V(x, 0, B.z0))), moody(crouch, go(U, .1)),
      moody({ ears: -1.2, headPitch: -.25, neckLift: -.1 }, rest('loaf', rnd(40, 90))),
      moody(crouch, (() => { let t = 0; return dt => { t += dt; st.z += .14 * dt; return t > 1.6 } })()),   // back out
      act(() => { stepMood = {} }), rest('sit', 2), rest('groom', rnd(3, 5)))
    doing = 'hide under the bed'; kind = 'hide'
  }

  let lookout = false   // on the way to the shelf: bed first, then up
  function weather() {
    const w = sky.state(), e = w.elev ?? 30
    return { day: e > 4, dusk: e > -8 && e <= 4 && (w.hour ?? 12) > 12, sun: !!w.sun, rain: w.sky === 'rain', snow: w.sky === 'snow', storm: w.sky === 'storm',
      cold: w.sky === 'snow' || (w.temp ?? 10) < 4, calm }
  }
  let ends = 0   // plans finished (for the tests: a new plan starts when the last one ends)
  function next(forced) {   // forced: a plan name from the admin panel (floor: scores() keys, up high: swat rest sleep watch down table hop)
    ends++; look = null; stepMood = {}
    const s = here(), w = weather(), tb = room.surfaces[1], left = room.things.filter(t => inside(tb, t.pos.x, t.pos.z) && t.pos.y > tb.y).length
    if (calm && !forced) { const what = choose(scores(needs, w)); if (what === 'sleep') { steps.push(...snooze(rnd(30, 60))); doing = 'sleep'; kind = 'sleep' } else { steps.push(rest(pick([['sit', 2], ['loaf', 2]]), rnd(6, 12))); doing = 'sit'; kind = 'rest' } return }
    const floorThing = room.things.some(t => t.pos.y < .1 && inside(room.surfaces[0], t.pos.x, t.pos.z))
    const wh = Object.entries(whims(needs, { ...w, things: room.things.length > 0, floorThing }, since())).filter(([, v]) => v > 0)
    const overdue = wh.filter(([k]) => clock - (lastAt[k] ?? -300) > 1200)   // something it feels like and has not done for 20 minutes: now
    if (!forced && (overdue.length || Math.random() < (s.name === 'floor' ? .5 : .35))) {   // a whim: anything it can be asked to do, by what it feels like and how long since it last did it
      const k = overdue.length ? overdue[0][0] : pick(wh)
      const WHIM = { bed: ['sleep', 'bed'] }
      const target = k === 'goto' ? pick(room.surfaces.filter(r => !['floor', 'keyboard', 'tower step'].includes(r.name) && r !== s).map(r => [r.name, 1]))
        : k === 'push' ? pick(room.things.map(t => [t.name, 1])) : k === 'chase' ? pick(room.things.filter(t => t.pos.y < .1).map(t => [t.name, 1]))
        : undefined
      const [what, at] = WHIM[k] ?? [k, target]; perform(what, at, true, k); return
    }
    if (s.name === 'floor') {
      const sc = scores(needs, { ...w, left })
      for (const k in sc) sc[k] *= 1 + Math.min(30, (clock - (lastAt[k] ?? -900)) / 50)   // what it has not done for a while gets likelier
      if (!room.things.some(t => t.pos.y < .1 && inside(room.surfaces[0], t.pos.x, t.pos.z))) sc.bat = 0
      const od = Object.keys(sc).filter(k => sc[k] > 0 && clock - (lastAt[k] ?? -300) > 1200)   // as with the whims: what it feels like and has not done for 20 minutes comes first
      const what = forced ?? (od.length ? od[0] : choose(sc)); kind = what
      if (what !== 'window') tally(what)
      if (what === 'wander') { steps.push(...goVia(randomOn(s, .2), rnd(.2, .3)), rest('stand', rnd(.5, 2)), act(() => { needs.curiosity *= .7 })); doing = 'wander' }
      else if (what === 'rest') { steps.push(rest(pick([['sit', 3], ['loaf', 2], ['groom', 2], ['stretch', 1]]), rnd(2, 5))); doing = 'rest' }
      else if (what === 'sleep') { if (needs.energy < .3 && Math.random() < .5 && jumpPlan(surf('bed'))) { kind = 'sleep'; doing = 'to bed'; return } steps.push(...snooze(rnd(20, 50))); doing = 'nap' }
      else if (what === 'sun') {
        const spot = sunSpot()
        if (!spot || (spot.s.name !== 'floor' && !jumpPlan(spot.s))) { kind = 'rest'; steps.push(rest('sit', 2)); doing = 'rest'; return }
        steps.push(...(spot.s.name === 'floor' ? goVia(spot.P, rnd(.2, .28)) : [go(spot.P, .15)]), act(() => { doing = 'sleep in the sun' }), ...snooze(rnd(30, 60), true)); doing = 'to the sun'
      }
      else if (what === 'radiator') { steps.push(...goTo(V(-.86, 0, rnd(-.9, -.45)), RADIATOR, ...snooze(rnd(30, 60), true))); doing = 'warm up by the radiator' }
      else if (what === 'window') perform('window', undefined, true)
      else if (what === 'hide') hidePlan()
      else if (what === 'eat') eatPlan()
      else if (what === 'drink') eatPlan('water')
      else if (what === 'zoomies') {   // a few dashes across the room, at a trot (a gallop can't steer round the furniture)
        steps.push(...dashes(2 + Math.floor(Math.random() * 3), () => rnd(.6, .8)))
        steps.push(rest('stand', 1), rest('sit', rnd(1, 2)), act(() => { needs.play *= .3; needs.energy -= .1 })); doing = 'zoomies'
      }
      else if (what === 'bat') { if (!swatPlan()) { steps.push(rest('sit', 2)); doing = 'rest'; kind = 'rest' } }
      else if (what === 'come') { if (!jumpPlan(tb)) steps.push(...goTo(V(-.4, 0, 1.15), YOU)); steps.push(...sitForYou(rnd(4, 7))); doing = 'come to you'; kind = 'come' }
      else {
        const to = what === 'table' ? tb : pick(raised().map(r => [r, r.name === 'shelf' ? 2 : 1]))
        lookout = to.name === 'shelf'   // too high from the floor: via the bed
        if (!jumpPlan(lookout ? surf('bed') : to)) { lookout = false; kind = 'rest'; steps.push(rest('sit', 1)); doing = 'rest' }
        else if (what === 'up') steps.push(act(() => { needs.curiosity *= .6 }))
      }
    } else {
      if (lookout) { lookout = false; if (s.name === 'bed' && jumpPlan(surf('shelf'))) return }
      const onTable = s.name === 'table', tired = 1 - needs.energy
      const what = forced ?? pick([['swat', onTable && left ? 6 : 0], ['rest', 1.5], ['sleep', tired > .5 && s.name !== 'table' ? 3 * tired : 0], ['watch', s.name === 'window seat' ? (w.rain ? 4 : 1) : 0],
        ['down', 2 + (w.storm ? 6 : 0) + needs.hunger * 4], ['table', s.name === 'chair' ? 1.5 : 0], ['hop', 1]])
      kind = what
      if (what !== 'watch') tally(what)
      if (what === 'swat' && swatPlan()) return
      if (what === 'rest') { steps.push(rest(pick([['sit', 3], ['loaf', 2], ['groom', 1]]), rnd(2, 5))); doing = 'rest up high'; return }
      if (what === 'sleep') { steps.push(...snooze(rnd(30, 60), s.name === 'window seat')); doing = 'sleep on the ' + s.name; return }
      if (what === 'watch') return perform('window', undefined, true)
      if (what === 'table' && jumpPlan(room.surfaces[1])) return
      const higher = raised().filter(r => r.y > s.y).map(r => [r, r.name === 'shelf' ? 5 : 1])   // the shelf is the lookout: favoured, or the cat almost never gets there; jumpPlan refuses one out of reach
      if (what === 'hop' && higher.length && jumpPlan(pick(higher))) return
      kind = 'down'
      if (!jumpDownPlan()) { steps.push(rest('sit', 2)); doing = 'stuck: sit' }
    }
  }
  const since = () => Object.fromEntries(WHIMS.map(k => [k, clock - (lastAt[k] ?? -900)]))

  // you: petting (click or hold on the cat), the light dot, and words from the computer (brain.hear)
  function petStep(dt) {
    pet.t += pet.on ? dt : 0; pet.idle = pet.on ? 0 : pet.idle + dt
    needs.affection = Math.max(0, needs.affection - dt * .15)
    const blink = (st.t % 3) < .9   // slow blink: eyes close slowly, open slowly
    stepMood = pet.t > pet.limit * .7 ? { ears: -.7 } : { lid: blink ? .7 : 0, headPitch: .15, ears: .15 }
    look = YOU
    if (pet.t > pet.limit) {   // enough: ears back, off it goes
      steps.push(rest('stand', .5), ...(here().name === 'floor' ? goVia(farthest(room.surfaces[0], .3, V(st.x, 0, st.z), true), .3) : []), rest('groom', rnd(3, 5)))
      pet = { on: false, t: 0, idle: 0, limit: 0 }; doing = 'had enough petting'; kind = 'leave'; return true
    }
    return pet.idle > 3
  }
  function startPet() {
    steps.length = 0; cat.walk(0); look = YOU
    if (calm) { steps.push(rest('loaf', .1), petStep) } else steps.push(rest(here().name === 'floor' || st.pose === 'sleep' ? 'loaf' : 'sit', .1), petStep)
    pet.limit ||= rnd(7, 12); doing = 'purr'; kind = 'pet'
  }
  function chaseStep(dt) {   // the light dot: run at it, wiggle and pounce, paw at it; up high it stares, then jumps down
    if (!dot) { steps.push(rest('sit', rnd(1, 2)), act(() => { look = null })); return true }
    look = dot
    if (here().name !== 'floor') { cat.walk(0); if ((dot.t += dt) > 1.5) { kind = 'chase'; if (jumpDownPlan()) { doing = 'chase the light'; steps.push(chaseStep) } return true } return false }
    const d = Math.hypot(dot.x - st.x, dot.z - st.z), err = Math.abs(wrap(Math.atan2(dot.x - st.x, dot.z - st.z) - st.yaw))
    if (d > .25 && d < .6 && err < .3 && free(dot.x, dot.z) && (dot.cool -= dt) < 0) { dot.cool = 1.5; cat.walk(0); steps.splice(1, 0, jump(V(dot.x, 0, dot.z)), act(() => { needs.play *= .8 }), chaseStep); return true }   // pounce, then chase on
    if (d < .2) { cat.walk(0); if (!cat.busy() && (dot.cool -= dt) < 0) { dot.cool = 1; cat.swat(V(dot.x, 0, dot.z), V(dot.x - st.x, 0, dot.z - st.z), Math.random() < .5 ? 'fL' : 'fR') } return false }
    if (!dot.path || (dot.re -= dt) < 0) { dot.re = .4; dot.path = goVia(V(dot.x, 0, dot.z), .75, true) }
    if (dot.path.length && dot.path[0](dt)) dot.path.shift()
    return false
  }
  function setDot(P) {
    if (!P) { dot = null; return }
    if (dot) { dot.x = P.x; dot.y = P.y; dot.z = P.z; return }
    dot = Object.assign(V(P.x, P.y, P.z), { t: 0, cool: .5, re: 0, path: null })
    if (calm) return
    steps.length = 0; cat.walk(0); steps.push(chaseStep); doing = 'chase the light'; kind = 'chase'
  }
  // up onto the desk (down first if up somewhere else), then the steps then() gives; can't get up: in front of the desk
  function toTable(then) {
    const tb = room.surfaces[1]
    if (here() !== tb && here().name !== 'floor') jumpDownPlan()
    steps.push(() => {
      if (here() === tb) steps.push(...then())
      else { if (!jumpPlan(tb)) steps.push(...goTo(V(-.4, 0, 1.15), YOU)); steps.push(() => (steps.push(...then()), true)) }
      return true
    })
  }
  // the talking session: what you said made the cat feel (mood) and do (action) something
  const MOODS = { happy: [{ ears: .2 }, { affection: -.4 }], angry: [{ ears: -.8 }, {}], grumpy: [{ ears: -.6 }, { affection: .3 }], scared: [{ ears: -1.2 }, {}],
    sleepy: [{ lid: .3 }, { energy: -.3 }], playful: [{}, { play: .4 }], curious: [{ ears: .2 }, { curiosity: .4 }], hungry: [{}, { hunger: .4 }],
    excited: [{ ears: .3 }, { play: .2 }], aloof: [{ ears: -.3 }, { affection: -.3 }], demanding: [{ ears: .2 }, { hunger: .2 }], startled: [{ ears: -.9 }, {}], chatty: [{ ears: .15 }, {}] }   // talk.js moods too
  // commands (src/commands.js): up onto a surface (the shelf only via the bed, a jump at a time), then the steps then() gives; can't get there: a meow and a sit
  const VIA = { shelf: 'bed', 'cat tree': 'tower step', keyboard: 'table' }
  function reach(T, then, label, tries = 0) {
    steps.push(() => {
      const s = here()
      if (s === T) { steps.push(act(() => { doing = label }), ...then()); return true }
      const mid = VIA[T.name] && surf(VIA[T.name]), via = mid && s !== T && s !== mid && s.y < T.y - (T.name === 'shelf' ? .5 : .25) ? mid : T   // the shelf via the bed, the tower via its step, the keyboard via the desk
      const ok = tries < 3 && (s.name === 'floor' ? jumpPlan(via) : (via.y > s.y && jumpPlan(via)) || jumpDownPlan())
      if (ok) reach(T, then, label, tries + 1)
      else { steps.push(act(() => { look = YOU; cat.meow(1) }), rest('sit', 2)); doing = "can't get to the " + T.name }
      return true
    })
  }
  const onFloor = then => { if (here().name !== 'floor') jumpDownPlan(); steps.push(() => (steps.push(...then()), true)) }   // down first if up somewhere, then the steps
  const ahead = (d, h) => () => [V(st.x + Math.sin(st.yaw) * d, st.y + h, st.z + Math.cos(st.yaw) * d), V(Math.sin(st.yaw), 0, Math.cos(st.yaw))]   // a point in front of the cat
  const nearest = () => room.things.filter(t => t.pos.y > .1).sort((a, b) => Math.hypot(a.pos.x - st.x, a.pos.z - st.z) - Math.hypot(b.pos.x - st.x, b.pos.z - st.z))[0] ?? room.things.find(t => t.name === 'mug')
  const strike = (aim, side) => [act(() => cat.swat(...aim(), side)), () => !cat.busy(), wait(.3)]   // aim() → [point, direction], read when the paw goes
  // ---- the places and things it plays with ----
  const lazy = f => { let s; return dt => (s ??= f())(dt) }   // a step made when it first runs (what it aims at has moved by then)
  const onSurf = X => room.surfaces.find(r => inside(r, X.pos.x, X.pos.z) && Math.abs(X.pos.y - X.h / 2 - r.y) < .04)   // what a thing lies on, wherever it fell
  // go to a thing wherever it lies (floor, desk, bed, shelf, in the box) and paw it; n more swats after the first
  function toThing(X, n) {
    const s = onSurf(X), hit = k => () => { if (!swatPlan(0, X, 6)) steps.push(act(() => cat.meow(1)), rest('sit', 2)); else if (k) steps.push(hit(k - 1)); return true }
    if (!s || s.name === 'floor') onFloor(() => [hit(n)]); else reach(s, () => [hit(n)], 'at the ' + X.name)
  }
  const skyLook = V(-1.75, 1.3, -.68)
  // the window seat: sit facing out, the head follows the sky, the ears twitch, the tail sways; rain and snow keep it there longer
  const windowSteps = secs => { const w = weather(); secs ??= w.rain || w.snow || w.storm ? rnd(30, 50) : rnd(12, 22)
    return [face(WINDOW), act(() => { look = skyLook }), moody(() => { const t = st.t
      skyLook.set(-1.75, 1.35 + .3 * Math.sin(t * .35), -.68 + .35 * Math.sin(t * .23 + 1))
      return { ears: .1 + .3 * Math.max(0, Math.sin(t * 1.3)) ** 6, tailSide: .35 * Math.sin(t * .8), tailCurl: .15 + .15 * Math.sin(t * .5), lid: (t % 5) < .5 ? .5 : 0 } }, rest('sit', secs)),
      act(() => { look = null; needs.curiosity *= .3 })] }
  // the shelf top: strolls along it, lies down, then knocks what stands there off the edge (it is only 30 cm deep: it pushes along the shelf)
  const shelfSteps = () => { const T = surf('shelf'), zc = (T.z0 + T.z1) / 2
    const stroll = () => [go(V(rnd(T.x0 + .3, T.x1 - .3), T.y, zc), .14), rest('stand', rnd(.3, 1))]
    const knock = n => () => { if (swatPlan(0, null, 5)) { if (n) steps.push(knock(n - 1)) } else steps.push(rest('sit', 1)); return true }
    return [...stroll(), ...stroll(), rest('loaf', rnd(6, 10)), ...stroll(), knock(1), rest('sit', rnd(1, 3)), ...stroll(), act(() => { needs.curiosity *= .4 })] }
  // the top platform of the cat tower: sit and look around, turn by turn, then rest
  const towerSteps = () => [...[YOU, WINDOW, V(-.2, .9, -1.9), V(.9, .5, .8)].sort(() => Math.random() - .5).slice(0, 3).flatMap(P => [face(P), act(() => { look = P }), rest('sit', rnd(2.5, 5))]),
    act(() => { look = null; needs.curiosity *= .5 }), rest('loaf', rnd(3, 6))]
  // on the step: bat the dangling toy with quick turns after it as it swings
  const toyPlay = () => { const n = 4 + Math.floor(Math.random() * 3)
    return [go(V(1.07, st.y, -.8), .1), ...Array.from({ length: n }, (_, i) => [lazy(() => face(room.toyPos())), act(() => { look = room.toyPos() }),
      ...strike(() => [room.toyPos(), V(i % 2 ? .5 : -.5, 0, -1)], i % 2 ? 'fL' : 'fR'), wait(rnd(.3, .8))]).flat(), act(() => { look = null; needs.play *= .4 }), rest('sit', 2)] }
  // on the keyboard: faces along it, taps keys with alternate paws (a letter on the monitor each time), then sits on it
  const typeSteps = () => {
    const key = () => type('ghjkl;fdsa  '[Math.floor(Math.random() * 12)]), n = 6 + Math.floor(Math.random() * 6)
    return [face(V(st.x + Math.sin(st.yaw), 0, st.z + Math.cos(st.yaw))), ...Array.from({ length: n }, (_, i) => [act(() => { look = null }), ...strike(ahead(.13, 0), i % 2 ? 'fL' : 'fR'), act(key)]).flat(), rest('sit', rnd(2, 4)), act(() => { type(null); needs.curiosity *= .5 })]
  }
  function hear({ mood, action, target, delay } = {}) {
    if (MOODS[mood]) { const [m, nd] = MOODS[mood]; heard = { mood: m, t: 8 }; for (const k in nd) needs[k] = clamp(needs[k] + nd[k], 0, 1) }
    pending = null
    if (!action) return doing
    if (delay > 0) { pending = { t: delay, h: { action, target } }; return 'will ' + action + ' in a moment' }   // obeys slowly, after a pause
    if (st.jump) { later = { action, target }; return 'will ' + action + ' after landing' }
    return perform(String(action).toLowerCase().trim(), target)
  }
  // do it (told to, or by whim): replaces the plan; returns what it says it is doing
  function perform(a, target, own = false, name = a) {
    const tb = room.surfaces[1]
    tally(name, own)
    steps.length = 0; cat.walk(0); look = null
    if (st.pose === 'sleep' && !['sleep', 'ignore', 'wake'].includes(a)) steps.push(rest('loaf', .8), act(() => cat.yawn()), rest('stretch', 1.5))   // a command wakes it first
    if (a === 'purr') { startPet(); pet.t = 0; pet.on = false; pet.idle = -4 }
    else if (a === 'ignore') { steps.push(face(V(st.x * 2 - YOU.x, 0, st.z * 2 - YOU.z)), rest('groom', rnd(4, 7))); doing = 'ignore you'; kind = 'ignore' }
    else if (a === 'hiss') { steps.push(face(YOU), moody({ ears: -1.3, jaw: .45, neckLift: -.2, hipY: -.03 }, rest('stand', 1.4)), rest('stand', .4), ...(here().name === 'floor' && !calm ? goVia(farthest(room.surfaces[0], .3, V(st.x, 0, st.z), true), .35) : [])); doing = 'hiss'; kind = 'hiss' }
    else if (calm && !IN_PLACE.has(a)) { steps.push(act(() => { look = YOU; cat.meow(2) }), rest('sit', 4)); doing = 'meow at you'; kind = 'meow' }
    else if (a === 'wake') { steps.push(...(st.pose === 'sleep' ? [rest('loaf', 1), act(() => cat.yawn()), rest('stretch', 2)] : []), act(() => { look = YOU }), rest('sit', 3)); doing = 'wake up'; kind = 'wake' }
    else if (a === 'keyboard') { reach(surf('keyboard'), typeSteps, 'on the keyboard'); doing = 'go and type'; kind = 'type' }
    else if (a === 'shelf') { reach(surf('shelf'), shelfSteps, 'on top of the shelf'); doing = 'go up the shelf'; kind = 'shelf' }
    else if (a === 'window') { reach(surf('window seat'), () => windowSteps(), 'at the window'); doing = 'go to the window'; kind = 'window' }
    else if (a === 'tower') { reach(surf('cat tree'), towerSteps, 'on top of the cat tower'); doing = 'climb the cat tower'; kind = 'tower' }
    else if (a === 'towerplay') { reach(surf('tower step'), toyPlay, 'at the dangling toy'); doing = 'play at the cat tower'; kind = 'towerplay' }
    else if (a === 'come') { toTable(() => sitForYou(rnd(5, 8))); doing = 'come to you'; kind = 'come' }
    else if (a === 'food') { room.fill('food'); if (here().name !== 'floor') jumpDownPlan(); steps.push(act(() => eatPlan())); doing = 'go and eat'; kind = 'eat' }
    else if (a === 'drink') { room.fill('water'); if (here().name !== 'floor') jumpDownPlan(); steps.push(act(() => eatPlan('water'))); doing = 'go and drink'; kind = 'eat' }
    else if (a.startsWith('push')) {
      const named = room.things.filter(t => t.name === target || a.includes(t.name)), X = named[Math.floor(Math.random() * named.length)] ?? (target === undefined && a === 'push' ? nearest() : room.things.find(t => t.name === 'mug'))   // several of a name (the answer notes): any of them
      toThing(X, 0); doing = 'push the ' + X.name; kind = 'swat'
    }
    else if (a === 'play') { if (here().name !== 'floor') jumpDownPlan(); steps.push(() => { steps.push(...dashes(2, () => rnd(.6, .8)), rest('sit', 1)); doing = 'zoomies'; kind = 'zoomies'; return true }); doing = 'go and play'; kind = 'zoomies' }
    else if (a === 'sleep') { if (target === 'bed' && !calm) { reach(surf('bed'), () => snooze(rnd(30, 60)), 'sleep on the bed'); doing = 'go to bed'; kind = 'sleep' } else { steps.push(...snooze(rnd(30, 60))); doing = 'sleep'; kind = 'sleep' } }
    else if (a === 'goto') {
      const T = surf(target) ?? tb, onIt = () => T.name === 'window seat' ? windowSteps() : T.name === 'shelf' ? shelfSteps() : T.name === 'cat tree' ? towerSteps() : [face(T.name === 'box' ? V(st.x + (Math.sin(st.yaw) < 0 ? -1 : 1), 0, st.z) : YOU), act(() => { look = YOU }), rest(T.name === 'bed' ? 'loaf' : 'sit', rnd(8, 14))]   // in the box side-on, as it came in: it is longer than deep; the head turns to you
      reach(T, onIt, 'on the ' + T.name); doing = 'go to the ' + T.name; kind = 'goto'
    }
    else if (a === 'away') { onFloor(() => { const P = farthest(room.surfaces[0], .3, YOU); return [...goVia(P, .35), face(V(2 * P.x - YOU.x, 0, 2 * P.z - YOU.z)), rest('sit', rnd(3, 5)), rest('groom', rnd(3, 5))] }); doing = 'go away'; kind = 'away' }
    else if (a === 'sit') { steps.push(face(YOU), act(() => { look = YOU }), rest('sit', rnd(10, 16))); doing = 'sit'; kind = 'rest' }
    else if (a === 'lie') { steps.push(face(YOU), act(() => { look = YOU }), rest('loaf', rnd(12, 20))); doing = 'lie down'; kind = 'rest' }
    else if (a === 'down') { if (here().name === 'floor') steps.push(act(() => cat.meow(1)), rest('sit', 2)); else if (!jumpDownPlan()) steps.push(rest('sit', 2)); doing = 'get down'; kind = 'down' }
    else if (a === 'groom') { steps.push(rest('groom', rnd(6, 10))); doing = 'groom'; kind = 'rest' }
    else if (a === 'stretch') { steps.push(rest('stand', .3), act(() => cat.yawn()), rest('stretch', 3)); doing = 'stretch'; kind = 'rest' }
    else if (a === 'zoomies') { onFloor(() => [...dashes(3 + Math.floor(Math.random() * 2), () => rnd(.6, .8)), rest('stand', 1), rest('sit', rnd(1, 2)), act(() => { needs.play *= .3; needs.energy -= .1 })]); doing = 'zoomies'; kind = 'zoomies' }
    else if (a === 'look') { steps.push(face(YOU), act(() => { look = YOU }), moody(() => ({ lid: st.t % 3 < .9 ? .7 : 0, headPitch: .1, ears: .15 }), rest('sit', rnd(6, 9)))); doing = 'look at you'; kind = 'look' }
    else if (a === 'quiet') { steps.push(face(YOU), moody({ ears: -.4, lid: .35 }, rest('sit', rnd(10, 15)))); doing = 'be quiet'; kind = 'rest' }
    else if (a === 'paw') { steps.push(face(YOU), rest('sit', .5), ...strike(ahead(.3, .12), 'fR'), act(() => cat.meow(1)), rest('sit', 2)); doing = 'high five'; kind = 'paw' }
    else if (a === 'chase') {
      const X = room.things.find(t => t.name === target) ?? room.things.find(t => t.name === 'yarn ball')
      toThing(X, 1); doing = 'chase the ' + X.name; kind = 'swat'
    }
    else if (a === 'scratch' || a === 'knead') {
      const T = surf(a === 'scratch' ? 'cat tree' : 'bed'), zc = (T.z0 + T.z1) / 2, scratch = a === 'scratch', px = T.x0 + .025   // the sisal post: at the tree's left end, 7.5 cm round
      const work = () => Array.from({ length: 6 }, (_, i) => strike(scratch ? () => [V(px, .35, zc), V(1, 0, 0)] : ahead(.25, 0), i % 2 ? 'fL' : 'fR')).flat()
      if (scratch) onFloor(() => goTo(V(px - .22, 0, zc), V(px, 0, zc), ...work(), rest('stand', .5), rest('groom', 2)))
      else reach(T, () => [...work(), rest('loaf', rnd(4, 8))], 'knead the blanket')
      doing = scratch ? 'scratch the cat tree' : 'go and knead the blanket'; kind = a
    }
    else { steps.push(act(() => { look = YOU; cat.meow(1) }), rest('sit', 2)); doing = 'meow at you'; kind = 'meow' }
    return doing
  }

  const force = what => { steps.length = 0; cat.walk(0); look = null
    if (what === 'rush') { steps.push(...dashes(3, () => rnd(1.2, 1.6))); steps.push(rest('stand', 1)); doing = 'zoomies' }
    if (what === 'table') jumpPlan(room.surfaces[1])
    if (what === 'down') jumpDownPlan()
  }
  // the walls, and what hangs on them, are solid for head and body (not the paws: a swat reaches out): the deepest push moves the whole cat back, the paws follow
  const was = []   // each contact's offset from the cat a frame ago: the contacts are last frame's, so a turning head is pushed for where it will be a frame on (#18)
  function keepOffWalls(x0, z0) {   // (x0, z0): where the cat was when its contacts were measured: the plan may have moved it since
    const cs = cat.contacts(), off = cs.map(c => [c.p.x - x0, c.p.z - z0]), last = was.splice(0, Infinity, ...off)
    if (st.jump && st.jump.stage === 'air') return
    let dx = 0, dz = 0
    const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw)
    cs.forEach((c, i) => { if (c.r > .04 || (!c.tail && (c.p.x - st.x) * fx + (c.p.z - st.z) * fz < -.1)) {   // head and body, and the hind legs (not the front paws: a swat reaches out)
      const [ox, oz] = off[i], [wx, wz] = last[i] ?? off[i], px = st.x + 2 * ox - wx, pz = st.z + 2 * oz - wz, q = wallPush.set(px, c.p.y, pz)
      if (room.pushOut(q, c.r, true) && Math.abs(q.x - px) + Math.abs(q.z - pz) > Math.abs(dx) + Math.abs(dz)) { dx = q.x - px; dz = q.z - pz }
    } })
    const k = Math.min(1, .1 / (Math.hypot(dx, dz) + 1e-6)); st.x += dx * k; st.z += dz * k; if (st.jump?.from) { st.jump.from.x += dx * k; st.jump.from.z += dz * k }   // at most 10 cm a frame; it wins over keepOn (a shelf is shorter than a cat facing its wall)
  }
  return {
    update(dt) {
      const w = weather(), x0 = st.x, z0 = st.z; clock += dt
      st.lead = !st.jump && here().name === 'floor'
      drift(needs, dt, { ...w, asleep: st.pose === 'sleep', warm: warmSpot })
      heard.t -= dt
      if (later && !st.jump) { const h = later; later = null; hear(h) }   // words heard mid-leap
      if (pending && (pending.t -= dt) <= 0) { const h = pending.h; pending = null; hear(h) }   // an order obeyed after a pause
      if (kind !== 'pet') pet.t = Math.max(0, pet.t - dt * .2)   // petting tolerance comes back
      if (cat.busy() && !steps.length) { keepOffWalls(x0, z0); return }
      while (!steps.length) next()
      stepMood = {}; warmSpot = false   // steps set these again every frame they hold
      if (steps[0](dt)) steps.shift()
      if (st.feed && st.pose !== 'eat') cat.feed(null)   // interrupted at the bowl
      if (!st.jump) { const s = here(); keepOn(s, st, s.name === 'floor' || s.rim ? .05 : .01) }   // walls and edges stop it, paws and all
      keepOffWalls(x0, z0)
      if (!st.jump && st.y === 0) for (const b of solid) for (const [ahead, m] of [[0, .07], [.2, .04], [-.21, .04]]) {   // and so does furniture: a cat running wide slides along it; body, head and hind paws
        if (kind === 'hide' && b.name === 'bed') continue
        const x = st.x + Math.sin(st.yaw) * ahead, z = st.z + Math.cos(st.yaw) * ahead
        const dx = Math.min(x - b.x0 + m, b.x1 + m - x), dz = Math.min(z - b.z0 + m, b.z1 + m - z)
        if (dx > 0 && dz > 0) { if (dx < dz) st.x += x - b.x0 < b.x1 - x ? -dx : dx; else st.z += z - b.z0 < b.z1 - z ? -dz : dz }
      }
      cat.lookAt(dot && calm ? dot : look)
      cat.tail(w.storm && kind !== 'pet' || kind === 'hide' ? 'scared' : kind === 'pet' && pet.limit && pet.t > pet.limit * .7 ? 'annoyed' : TAIL_OF[kind] ?? 'relaxed')   // the tail shows the mood (moves.js TAILS); petted too long, it starts to swish
      cat.mood({ ...(w.storm && kind !== 'pet' ? { ears: -1.1 } : {}), ...(heard.t > 0 ? heard.mood : {}), ...stepMood })   // storms flatten the ears
    },
    doing: () => doing,
    stats: () => stats,
    ends: () => ends,
    kind: () => kind,
    needs,
    pet(on) { if (on && !st.jump) { if (kind !== 'pet') startPet(); pet.on = true; pet.t += Math.min(1, clock - (pet.at ?? -9)); pet.at = clock } else pet.on = false },   // a click is a stroke worth up to 1 s (fast clicking counts like holding); holding keeps stroking
    dot: setDot,
    hear,
    hungry: () => needs.hunger > .6,
    annoyed: () => (heard.t > 0 && (heard.mood.ears ?? 0) < -.25) || ['hiss', 'ignore', 'leave'].includes(kind) || pet.t > pet.limit * .7,   // told off, hissing, ignoring you, had enough petting
    tired: () => needs.energy < .25,
    force,
    plan(what) { steps.length = 0; cat.walk(0); look = null; next(what); return doing },   // admin panel: run one of the cat's own plans now
    route,
  }
}
