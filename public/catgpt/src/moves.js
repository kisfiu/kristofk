// catGPT's cat moves: poses, walk with planted paws, meow, yawn, blink, ears, tail, looking around,
// driven onto the ready-made orange cat (src/orange-cat.js, 62 bones). Its own clip is not used.
// Cat space: facing +z, feet at y = 0, metres. Every bone turns by a delta in cat space on top of its rest turn.
import * as THREE from '../vendor/three.module.js'
import { clamp, smooth } from './kit.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
// critically damped spring (implicit, stable at any frame rate): starts and stops gently, unlike plain damping which jumps off at full speed
function spring(vel, key, x, target, w, dt) {
  const v = vel[key] ?? 0, f = 1 + 2 * dt * w, hoo = dt * w * w, det = 1 / (f + dt * hoo)
  vel[key] = (v + hoo * (target - x)) * det
  return (f * x + dt * v + dt * hoo * target) * det
}
const E = (x = 0, y = 0, z = 0, o = 'XYZ') => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, o))
const ease = u => u * u * u * (u * (u * 6 - 15) + 10)   // starts and stops without a kick (no sudden acceleration either, unlike smooth)
const SIDES = [['L', 1], ['R', -1]]   // after turning the model to face +z its l_ bones sit at +x
const TAIL = ['tail_1', 'tail_2', 'tail_3', 'tail_4', 'tail_5', 'tail_6'], TAIL_R = .015   // the tail's radius, about
const SPINE = ['spine_2', 'spine_3', 'spine_4']
const SWAY = .2   // how much of the old per-step side sway and roll is left (Kristof, 2026-12-19: the whole body went to the sides every step)
const LEGS = []
for (const [S, x] of SIDES) {
  const s = S.toLowerCase()
  // front: upper arm, forearm, wrist (aimed at the palm); hind: thigh, shin, hock (aimed at the ball of the foot)
  LEGS.push({ k: 'f' + S, front: true, x, girdle: 'spine_4', chain: [s + '_humerous', s + '_elbow', s + '_wrist'], bend: 1 })
  LEGS.push({ k: 'h' + S, front: false, x, girdle: 'hips', chain: [s + '_femur', s + '_knee', s + '_ankle'], bend: -1 })
}
export const BASE = { hipX: 0, hipY: 0, hipZ: 0, hipPitch: 0, hipRoll: 0, arch: 0, bend: 0, chest: 0, neck: 0, neckLift: 0, follow: 0,
  headPitch: 0, headYaw: 0, headRoll: 0, tailUp: 0, tailCurl: 0, tailSide: 0, tailWrap: 0, jaw: 0, lid: 0, sleepy: 0, ears: 0 }
// legs: [paw (palm / ball of the foot), joint above it (wrist / hock)] for the +x side, in the cat's floor frame or ('girdle') its shoulder / hip frame.
// Numbers are this model's own rest stance, measured.
const STAND = { f: [[.04, .027, .106], [.04, .066, .092]], h: [[.044, .026, -.142], [.044, .092, -.178]] }
const SIT_LEGS = { f: [[.036, .027, .1], [.036, .066, .088]], h: [[.05, .018, -.02], [.052, .03, -.085]] }
export const POSES = {
  stand: { p: { tailUp: 1.05, tailCurl: .5, neckLift: -.1, headPitch: .05 }, legs: STAND },
  sit: { p: { hipY: -.15, hipZ: .02, hipPitch: .62, chest: .2, neckLift: -.35, headPitch: .05, tailUp: 0, tailSide: 1.1, tailWrap: 1.4, tailCurl: -.55 }, legs: SIT_LEGS },
  loaf: { p: { hipY: -.135, hipZ: -.01, neckLift: -.15, headPitch: -.1, lid: .45, tailUp: -.15, tailSide: 1.1, tailWrap: 1.4, tailCurl: -.5, sleepy: .5 },
    legs: { f: [[.032, .016, .12], [.032, .028, .09]], h: [[.055, .016, -.06], [.06, .03, -.12]] } },
  sleep: { p: { hipY: -.15, hipRoll: 1.45, arch: .55, chest: .1, neckLift: .05, follow: 1, headPitch: .1, headYaw: -.45, lid: 1, ears: -.3,
    tailUp: -.15, tailSide: -.1, tailCurl: -.3, sleepy: 1 },   // asleep on its side, legs out; rolled over, tailUp and tailCurl turn the tail along the floor
    frame: 'girdle', legs: { f: [[.04, -.19, .14], [.04, -.16, .11]], h: [[.05, -.2, .06], [.05, -.15, .0]],
      fL: [[-.02, -.18, .13], [-.02, -.15, .1]], hL: [[-.035, -.18, .08], [-.03, -.14, .02]] } },   // the l_ legs are on top when rolled
  eat: { p: { hipY: -.05, hipPitch: -.25, chest: .8, neckLift: -1.2, headPitch: -1, tailUp: .5, tailCurl: .3 }, legs: { f: [[.04, .02, 0], [.04, .08, -.02]], h: STAND.h } },   // at a bowl: shoulders down, front paws under the chest, neck and head bent so the nose is at the rim (the head bobs and lifts in feed())
  stretch: { p: { hipY: .01, hipPitch: -.3, chest: .3, neckLift: -.1, headPitch: .35, tailUp: 1.3, tailCurl: .4, lid: .5, ears: -.2 },
    legs: { f: [[.035, .012, .3], [.035, .03, .27]], h: [[.044, .026, -.15], [.044, .095, -.185]] } },
  groom: { p: { hipY: -.15, hipZ: .02, hipPitch: .62, chest: .2, neckLift: -.1, headPitch: -.35, headYaw: .25, tailUp: 0, tailSide: 1.1, tailWrap: 1.4, tailCurl: -.55, lid: .6 },
    legs: SIT_LEGS },
}
// jumping: legs in the shoulder / hip frame while in the air
const AIR_UP = { frame: 'girdle', legs: { f: [[.03, -.1, .05], [.03, -.07, .03]], h: [[.04, -.14, -.13], [.04, -.085, -.145]] } }   // front tucked, hind pushing back
const AIR_DOWN = { frame: 'girdle', legs: { f: [[.03, -.17, .07], [.03, -.13, .065]], h: [[.045, -.12, -.03], [.045, -.07, -.08]] } }   // front reaching for the landing, hind tucked
// a cat's walk (lateral sequence LH, LF, RH, RF): long unhurried strides, paws placed almost in one line,
// the wrist curls the paw back on each swing then reaches forward, shoulder blades roll, hips sway, head low and steady
// trot (diagonal pairs) from ~.45 m/s, gallop (hind pair then front pair, spine folding and stretching) from ~.9 m/s
const GAITS = {
  // walk: lateral sequence, each hind paw lands 20 % of a stride before the front paw on its side, left and right half a stride apart (Galvez-Lopez 2011)
  walk: { off: { hR: 0, fR: .2, hL: .5, fL: .7 }, duty: .65, liftF: .032, liftH: .028, trackF: .42, trackH: .42, bob: .009 },
  trot: { off: { hR: 0, fL: .04, hL: .5, fR: .54 }, duty: .46, liftF: .045, liftH: .04, trackF: .4, trackH: .45, bob: .016 },
  gallop: { off: { hR: 0, hL: .09, fR: .42, fL: .52 }, duty: .38, liftF: .06, liftH: .05, trackF: .35, trackH: .45, bob: .02 },
}
const mix = (a, b, k) => Object.fromEntries(Object.keys(a).map(n => [n, n === 'off' ? (k < .5 ? a : b).off : a[n] + (b[n] - a[n]) * k]))
const gaitFor = v => { const t = smooth(clamp((v - .65) / .25)), g = smooth(clamp((v - 1.05) / .3)); return { ...mix(mix(GAITS.walk, GAITS.trot, t), GAITS.gallop, g), trot: t * (1 - g), gallop: g } }

// how a cat carries its tail on its feet, by mood (tailUp 0 = level straight back, -.3 = 26° down, .55 = 33° up, 1.05 = 70° up; tailCurl lifts the tip into a hook)
// relaxed: level or a little low, the tip hooked up; greeting: up with a question-mark tip; hunting: low and straight, the tip twitching; annoyed: swishing; scared: low, tucked
export const TAILS = { relaxed: { tailUp: -.25, tailCurl: .35 }, greet: { tailUp: 1.05, tailCurl: .5 }, hunt: { tailUp: -.3, tailCurl: .05 }, annoyed: { tailUp: -.05, tailCurl: .15 }, scared: { tailUp: -.75, tailCurl: -.35 } }
const RATE = { headPitch: 6, headYaw: 6.5, headRoll: 5, neck: 4.5, neckLift: 4.2, ears: 7, lid: 6, jaw: 8, hipY: 3, hipZ: 3, hipPitch: 2.7, hipRoll: 2.4, arch: 2.5, chest: 2.6, bend: 3.2,
  tailUp: 2, tailCurl: 1.8, tailSide: 1.8, tailWrap: 1.6 }
export function makeCat(rig, { height = .3 } = {}) {
  // stand the model in its rest pose, turned to face +z, scaled so the head bone is `height` up, feet on the floor
  const o = rig.cat
  const B = {}, skinned = []
  o.traverse(n => { if (n.isBone) B[n.name.replace(/^j_/, '').replace(/_\d+$/, '')] = n; if (n.isSkinnedMesh) skinned.push(n) })
  skinned[0].skeleton.pose()
  const model = new THREE.Group(), root = new THREE.Group()
  model.add(o); root.add(model)
  o.position.set(0, 0, 0); o.scale.setScalar(1); o.rotation.set(0, -Math.PI / 2, 0)
  root.updateMatrixWorld(true)
  o.scale.setScalar(height / B.head.getWorldPosition(V()).y)
  root.updateMatrixWorld(true)
  const box = new THREE.Box3()
  for (const m of skinned) { const v = V(), P = m.geometry.attributes.position; for (let i = 0; i < P.count; i += 4) box.expandByPoint(m.localToWorld(m.getVertexPosition(i, v))) }
  model.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, 0)
  for (const m of skinned) { m.castShadow = true; m.frustumCulled = false }
  root.updateMatrixWorld(true)

  const rest = {}
  for (const [n, b] of Object.entries(B)) {
    const p = b.getWorldPosition(V()), child = b.children.find(c => c.isBone)
    rest[n] = { pos: p, q: b.getWorldQuaternion(new THREE.Quaternion()), local: b.position.clone(), dir: child ? child.getWorldPosition(V()).sub(p).normalize() : V(0, 0, 1) }
  }
  const legs = LEGS.map(l => ({ ...l, b: l.chain.map(n => B[n]) }))
  // the muzzle: the most forward vertex that moves with the head or the jaw (found once, in the rest pose)
  const nose = (() => {
    let best = null, far = -Infinity; const v = V()
    for (const m of skinned) {
      const P = m.geometry.attributes.position, I = m.geometry.attributes.skinIndex, W = m.geometry.attributes.skinWeight, own = [B.head, B.jaw].map(b => m.skeleton.bones.indexOf(b))
      for (let i = 0; i < P.count; i++) {
        let k = 0; for (let c = 1; c < 4; c++) if (W.getComponent(i, c) > W.getComponent(i, k)) k = c
        if (!own.includes(I.getComponent(i, k))) continue
        const z = root.worldToLocal(m.localToWorld(m.getVertexPosition(i, v))).z
        if (z > far) { far = z; best = { m, i } }
      }
    }
    return best
  })()
  const st = {
    pose: 'stand', tailMode: 'relaxed', p: { ...BASE }, want: { ...BASE }, legs: {}, gw: 0, lift: 0, phase: 0, feet: {}, acts: [], t: 0, speed: 0, turn: 0, x: 0, z: 0, yaw: 0,
    look: null, feed: null, feedT: 0, feedLift: 0, mood: {}, blink: 0, nextBlink: 2, sacc: [0, 0], nextSacc: 1, y: 0, fly: 0, jump: null, legW: 5.5, G: gaitFor(0), paws: [], reach: {}, ear: [0, 0], nextEar: 3, eye: [0, 0], earS: [0, 0], v: 0, tv: 0, vel: {}, feedSeed: 0,
  }
  const D = {}, qa = new THREE.Quaternion(), qr = new THREE.Quaternion()
  function put(n, d) {   // bone n gets cat-space turn d on top of its rest turn
    D[n] = d; const b = B[n]
    root.getWorldQuaternion(qr); b.parent.getWorldQuaternion(qa)
    b.quaternion.copy(qa.invert().multiply(qr).multiply(d).multiply(rest[n].q))
    b.updateMatrixWorld(true)
  }
  function basis(dir, hinge) {
    const y = dir.clone().normalize(), x = hinge.clone().addScaledVector(y, -hinge.dot(y)).normalize(), z = x.clone().cross(y)
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
  }
  function aim(n, dirW, hingeW) {   // the bone's rest direction turns onto dirW, bending about hingeW
    const b = B[n], r = rest[n]
    const qw = basis(dirW, hingeW).multiply(basis(r.dir, V(1, 0, 0)).invert()).multiply(r.q)
    b.parent.getWorldQuaternion(qa)
    b.quaternion.copy(qa.invert().multiply(qw)); b.updateMatrixWorld(true)
  }
  const wp = b => b.getWorldPosition(V())
  const legTarget = (l, pose) => {
    const src = pose.legs[l.k] ?? (l.front ? pose.legs.f : pose.legs.h), m = ([x, y, z]) => V(x * l.x, y, z)
    return { toe: m(src[0]), joint: m(src[1]), frame: pose.frame ?? 'root' }
  }
  const toRoot = (l, v, frame) => frame === 'girdle' ? root.worldToLocal(wp(B[l.girdle]).add(v.clone().applyQuaternion(D[l.girdle]).applyQuaternion(root.getWorldQuaternion(qr)))) : v.clone()
  for (const l of legs) { st.legs[l.k] = legTarget(l, POSES.stand); st.feet[l.k] = { cur: V(), from: V(), land: V(), swing: false, init: false, s: 0, ph: GAITS.walk.off[l.k] } }

  // tail chain: rest direction of each segment (cat space), lengths, and points with their last positions (verlet)
  const tailRest = TAIL.map((n, i) => (n === 'tail_6' ? rest.tail_5.dir : rest[n].dir).clone())
  const tailLen = TAIL.map((n, i) => i < 5 ? rest[n].pos.distanceTo(rest[TAIL[i + 1]].pos) : rest.tail_5.pos.distanceTo(rest.tail_6.pos))
  const tp = { x: [], o: [], init: false, acc: 0 }
  // mood: slow wandering sweeps (several slow waves that never line up), now and then a flick of the tip
  const tm = { up: TAIL.map(() => 0), side: TAIL.map(() => 0), flick: null, next: 3, seed: Math.random() * 100 }
  function tailMood(dt, t, q) {
    const calm = 1 - q.sleepy, T = t + tm.seed, g = st.gw
    // slow sweeps 0.1-0.5 Hz whose size itself drifts, so the tail sometimes all but holds still
    const hold = smooth(clamp(.5 + .9 * Math.sin(T * .21) * Math.sin(T * .087 + 2)))
    const mode = st.tailMode, lash = mode === 'annoyed' ? 1 : 0, hunt = mode === 'hunt' ? 1 : 0, still = mode === 'scared' ? .15 : 1
    const sweep = (.3 * Math.sin(T * .9) + .16 * Math.sin(T * 2.1 + 1.3) + .07 * Math.sin(T * 3.3 + .4)) * (hold * (1 - hunt * .7) + lash) * calm * still * (1 - .6 * g)
      + lash * .55 * Math.sin(T * 5.5) * Math.sin(T * .37 + 1) ** 2 * calm   // annoyed: the whole tail swishes side to side, in bursts
    if ((tm.next -= dt) < 0 && !tm.flick) { tm.flick = { t: 0, dur: .12 + Math.random() * .14, side: Math.random() < .5 ? -1 : 1, big: .4 + Math.random() * .5 }; tm.next = hunt ? .4 + Math.random() * 1.4 : 3 + Math.random() * 9 }   // tip flick: 80-250 ms out and back; hunting, every second or so
    let fl = 0
    if (tm.flick) { const u = (tm.flick.t += dt) / tm.flick.dur; fl = u < 1 ? Math.sin(Math.PI * u) ** 2 * tm.flick.side * tm.flick.big * calm : 0; if (u >= 1) tm.flick = null }
    TAIL.forEach((n, i) => {
      const k = i / 5
      tm.side[i] = (i === 0 ? sweep - clamp(st.v * st.tv * .5, -.5, .5) : sweep * .25) + fl * (k > .5 ? .55 : 0)   // the root steers the sweep and swings out of turns, the tip carries the flick
      tm.up[i] = (k > .5 ? Math.abs(fl) * .25 : 0) + .05 * Math.sin(T * .8 + i) * calm
    })
  }
  function tailSim(dt, want, base) {
    const floor = (st.floorAt?.(base.x, base.z) ?? st.y) + .01
    if (!tp.init || tp.x[0].distanceTo(base) > .3) {   // first frame or a jump in place: start in the wanted shape
      tp.x = [base.clone()]; want.forEach((d, i) => tp.x.push(tp.x[i].clone().addScaledVector(d, tailLen[i])))
      tp.o = tp.x.map(v => v.clone()); tp.init = true
    }
    const h = 1 / 120
    tp.acc = Math.min(tp.acc + dt, .1)
    const from = tp.x[0].clone()
    for (let s = 0; tp.acc >= h; s++, tp.acc -= h) {
      tp.x[0].lerpVectors(from, base, Math.min(1, (s + 1) * h / Math.max(dt, h)))   // the root slides with the hips through the substeps
      for (let i = 1; i < 7; i++) {
        const x = tp.x[i], v = x.clone().sub(tp.o[i]).multiplyScalar(.985)
        tp.o[i].copy(x); x.add(v); x.y -= 9.8 * h * h
      }
      for (let it = 0; it < 2; it++) for (let i = 1; i < 7; i++) {
        const x = tp.x[i], p = tp.x[i - 1], L = tailLen[i - 1]
        x.lerp(p.clone().addScaledVector(want[i - 1], L), .3 * (1 - .8 * ((i - 1) / 5) ** .7))   // spring to the wanted shape: stiff root, loose tip that gravity bends
        x.sub(p).setLength(L).add(p)
        if (x.y < floor) { x.y = floor; tp.o[i].x += (x.x - tp.o[i].x) * .3; tp.o[i].z += (x.z - tp.o[i].z) * .3 }   // on the floor: rests and drags
        if (st.collide?.(x, TAIL_R)) tp.o[i].lerp(x, .3)   // and stops at furniture and things, rubbing a little
      }
    }
  }

  function solveLeg(l, toeW, jointW) {
    const [up, low, end] = l.b
    const hinge = V(1, 0, 0).applyQuaternion(D[l.girdle]).applyQuaternion(root.getWorldQuaternion(qr))
    const A = wp(up), l1 = A.distanceTo(wp(low)), l2 = wp(low).distanceTo(wp(end))
    // a folded leg whose paw passes right by the shoulder would whip the elbow round: keep the paw a little forward of it
    const near = (l1 + l2) * .5 - jointW.distanceTo(A)
    if (near > 0 && l.front) { const fwd = V(0, 0, 1).applyQuaternion(D[l.girdle]).applyQuaternion(qr); jointW = jointW.clone().addScaledVector(fwd, near * smooth(clamp(near / ((l1 + l2) * .25)))); toeW = toeW.clone().addScaledVector(fwd, near * smooth(clamp(near / ((l1 + l2) * .25)))) }
    const Dv = jointW.clone().sub(A), full = (l1 + l2) * .999, soft = full * .94
    let d = Dv.length()   // soft reach: the last few % ease in, so a leg never snaps straight
    if (d > soft) d = soft + (full - soft) * (1 - Math.exp(-(d - soft) / (full - soft)))
    d = Math.max(d, Math.abs(l1 - l2) + 1e-4)
    const dir = Dv.normalize(), h = hinge.clone().addScaledVector(dir, -hinge.dot(dir)).normalize()
    const ang = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1))
    aim(l.chain[0], dir.clone().applyAxisAngle(h, ang * l.bend), h)   // elbow back, knee forward
    aim(l.chain[1], jointW.clone().sub(wp(low)), h)
    aim(l.chain[2], toeW.clone().sub(wp(end)), h)
    st.reach[l.k] = +wp(end).distanceTo(jointW).toFixed(4)
  }

  // One paw's step, walking or shuffling in place: up, across and down on its own clock (s 0 to 1), so a change of pace never makes it skip.
  // Afterwards it stays planted in the world until the next one. s: how far into the step it starts (a stride's lift-off falls between two frames)
  function lift(f, s = 0) { f.from.copy(f.cur); f.fresh = f.swing = true; f.s = s }
  function swing(f, land, dt, dur, up, run = 0, T = 1) {   // run 0 to 1: quick steps have no time to wait
    if (f.fresh) { f.land.copy(land); f.fresh = false } else f.land.lerp(land, 1 - Math.exp(-(14 + 60 * run) * dt))
    const s = f.s + dt / dur; f.s = Math.min(1, s)
    f.cur.lerpVectors(f.from, f.land, THREE.MathUtils.lerp(ease(clamp((f.s - .06) / .88)), smooth(f.s), run))   // off the floor before it moves forward, down after
    f.cur.y += up * THREE.MathUtils.lerp(ease(clamp(f.s / .5)) * ease(clamp((1 - f.s) / .5)), smooth(clamp(f.s / .28)) * smooth(clamp((1 - f.s) / .38)), run)
    if (s >= 1) { f.swing = false; f.s = 0; f.ph = (s - 1) * dur / T }   // the part of the frame after landing counts too: at a trot a frame is a sixth of a stride
  }
  const swinging = l => st.feet[l.k[0] + (l.k[1] === 'L' ? 'R' : 'L')].swing   // its partner is in the air
  function plant(l) {   // from wherever the leg is now (after a leap, a swat or a roll)
    const f = st.feet[l.k]
    if (f.init) return f
    f.cur.copy(root.localToWorld(st.legs[l.k].toe.clone())); f.init = true; f.swing = false; f.s = 0
    f.ph = ((st.phase + st.G.off[l.k]) % 1 + 1) % 1
    return f
  }
  function shuffle(l, home, dt) {   // not walking: a paw that isn't where the pose wants it takes a small step there, left and right in turn, instead of sliding. At a bowl the front paws stay put and the body leans in over them
    const f = plant(l), d = Math.hypot(f.cur.x - home.x, f.cur.z - home.z)
    const free = !swinging(l) && (st.pose !== 'stand' || st.up > .5)   // getting up, the body rises first
    if (!f.swing && d > (st.pose === 'eat' ? l.front ? .14 : .05 : st.pose === 'stand' ? .03 : .01) && free) { lift(f); f.dur = .3 + d; f.up = Math.min(.022, .006 + d * .2) }
    if (f.swing) swing(f, home, dt, f.dur ?? .35, f.up ?? .015)
    else f.cur.y += (home.y - f.cur.y) * (1 - Math.exp(-10 * dt))
  }
  function gait(dt) {
    // stride time from real cats: Tc = 0.55 s / v^0.6 (Halbertsma 1983); a paw swings in a near-constant 0.1 Tc + 0.16 s, only the stance stretches
    // turning moves the paws too (17–19 cm from the body's centre), so a cat turning on the spot keeps stepping
    const v = st.v, vStep = Math.hypot(v, Math.abs(st.tv) * .18), G = st.G = gaitFor(v), T = Math.min(.55 * Math.max(vStep, .06) ** -.6, .2 / Math.max(vStep, .01)) * (1 + .04 * Math.sin(st.t * .7) * Math.sin(st.t * 1.9))   // never quite metronomic; stride capped at 20 cm, as far as this model's legs reach
    G.duty = clamp(1 - (.1 * T + .16) / T, .3, .85) * (1 - G.trot - G.gallop) + G.duty * (G.trot + G.gallop)
    st.T = T
    st.phase = (st.phase + dt / T) % 1
    const vel = V(Math.sin(st.yaw), 0, Math.cos(st.yaw)).multiplyScalar(v), c = V(st.x, 0, st.z)
    const ax = V(Math.cos(st.yaw), 0, -Math.sin(st.yaw)), side = P => (P.x - c.x) * ax.x + (P.z - c.z) * ax.z   // the cat's left, and how far to its left a point is
    for (const l of legs) {
      const f = plant(l)
      const h0 = legTarget(l, POSES.stand).toe; h0.x *= l.front ? G.trackF : G.trackH   // narrow track
      const hy = h0.y, home = root.localToWorld(h0); home.y = st.y + hy   // localToWorld changes h0 in place
      // each paw keeps to its own side: of the body's midline, and of its partner (left of the right one) by at least .65 of their walking spread: legs never cross or pass through each other
      const sd = l.k[1] === 'L' ? 1 : -1, mate = st.feet[l.k[0] + (sd > 0 ? 'R' : 'L')], gap = (1.3 + .3 * G.trot) * Math.abs(side(home))
      const short = P => Math.max(gap * .2 - sd * side(P), mate.init ? gap - sd * (side(P) - side(mate.cur)) : 0)   // and on its own side of the body's midline
      if (!f.swing) {
        const d = ((st.phase + G.off[l.k] - f.ph) % 1 + 1.5) % 1 - .5; f.ph += Math.max(0, dt / T + d * Math.min(1, dt * 2.5))   // each planted foot drifts into the gait's beat (never backwards: that made it step twice)
        // the body has pulled far away from a planted paw (a tight turn; more than half a stride, since paws land that far ahead), or the leg can't stretch to it any more: step now instead of dragging it, unless its partner is in the air (at a trot: nearly down will do)
        if (f.ph >= G.duty) lift(f, (Math.min(f.ph - G.duty, dt / T) - dt / T) / (1 - G.duty))   // swing() below adds this whole frame: only the part after lift-off counts
        else if ((Math.hypot(f.cur.x - home.x, f.cur.z - home.z) > .07 + .6 * v * T || short(f.cur) > 0 || st.reach[l.k] > .006) && (!swinging(l) || v > .4 && mate.s > .7)) lift(f)
      }
      if (f.swing) {
        // land where the paw's home will be half a stance from now: carried forward by the speed and round by the turn
        const dur = T * (1 - G.duty), lead = Math.max(0, dur * (1 - f.s) - dt) + T * G.duty * .5
        const turnAhead = st.tv * Math.min(lead, .22)   // only a little of the turn: a paw can't reach far round the body
        const land = home.sub(c).applyAxisAngle(V(0, 1, 0), turnAhead).add(c).addScaledVector(vel.clone().applyAxisAngle(V(0, 1, 0), turnAhead / 2), lead * (l.front ? 1 + .9 * G.trot : 1))   // a trot's front paws land further ahead: the body has moved on by the time they take weight, and a short step left the leg stretched out behind (turning, 3.3 cm short, now 2.2)
        st.keepIn?.(land)   // a step never lands in a wall (the brain sets keepIn): a cat facing its wall on the shelf reached through it
        const s0 = f.s
        swing(f, land, dt, dur, l.front ? G.liftF : G.liftH, G.trot + G.gallop, T)
        const out = short(f.cur); if (out > 0) f.cur.addScaledVector(ax, sd * out * (f.swing ? ease(clamp(s0 / .4)) : 1))   // round the planted partner, not through it, starting gently
      } else f.cur.y += (home.y - f.cur.y) * (1 - Math.exp(-10 * dt))
    }
  }

  function acting(t, p) {
    st.acts = st.acts.filter(a => t < a.t0 + a.dur)
    for (const a of st.acts) {
      const u = clamp((t - a.t0) / a.dur), env = Math.sin(Math.PI * u)
      if (a.kind === 'meow') {
        const k = u * a.n, open = Math.sin(Math.PI * (k % 1)) ** 2
        p.jaw = Math.max(p.jaw, .45 * open * (k < a.n ? 1 : 0)); p.headPitch += .14 * env; p.lid = Math.max(p.lid, .3 * env)
      } else if (a.kind === 'yawn') {
        const e = env ** 1.5
        p.jaw = Math.max(p.jaw, .55 * e); p.headPitch += .22 * e; p.lid = Math.max(p.lid, e); p.ears -= .4 * e
      }
    }
  }

  function update(dt, t) {
    dt = Math.min(dt, .05); st.t = t
    let pose = POSES[st.gw > .04 ? 'stand' : st.pose]   // a walking cat stops first, then sits or lies down
    const p = st.p, sp = (k, x, t, w) => spring(st.vel, k, x, t, w, dt), J = st.jump, jw = {}
    if (J) {   // crouch and wiggle, leap along an arc, land and absorb
      J.t += dt; st.speed = 0; st.v = 0
      if (J.stage === 'crouch' && J.t > .85) Object.assign(J, { stage: 'air', t: 0 })
      if (J.stage === 'air' && J.t > J.dur) { Object.assign(J, { stage: 'land', t: 0 }); st.x = J.to.x; st.y = J.to.y; st.z = J.to.z }
      if (J.stage === 'land' && J.t > .45) { st.jump = null; J.done?.() }
      if (J.stage === 'crouch') {
        const k = smooth(clamp(J.t / .4)), w = smooth(clamp((J.t - .4) / .15)) * (1 - smooth(clamp((J.t - .75) / .1)))
        Object.assign(jw, { hipY: -.06 * k, chest: -.12 * k, neckLift: -.25 * k, tailUp: -.1, hipX: .009 * w * Math.sin(J.t * 26), tailSide: .25 * w * Math.sin(J.t * 13) })   // the butt wiggle
      } else if (J.stage === 'air') {
        const u = J.t / J.dur, P = J.from.clone().lerp(J.to, u), dy = J.to.y - J.from.y
        P.y += J.arc * 4 * u * (1 - u)
        const vy = (dy + J.arc * 4 * (1 - 2 * u)) / J.dur, vh = Math.hypot(J.to.x - J.from.x, J.to.z - J.from.z) / J.dur
        st.x = P.x; st.y = P.y; st.z = P.z
        const pitch = clamp(Math.atan2(vy, vh) * .6, -.6, .6)
        Object.assign(jw, { hipPitch: pitch, tailUp: .15 - 1.2 * pitch, tailCurl: .1, neckLift: -.05 })   // the tail as a counterweight: trailing in line on the way up, swung up as the front dips for the landing
        pose = { ...(u < .45 ? AIR_UP : AIR_DOWN), p: {} }
      } else Object.assign(jw, { hipY: -.06 * (1 - smooth(clamp(J.t / .45))), chest: -.1 * (1 - J.t / .45) })
    }
    // it gets up first, then walks: legs still folded under a low body can't step (the knees whip round as a paw passes the hip)
    const tall = Math.min(...legs.map(l => (l.b[0].getWorldPosition(V()).y - root.position.y) / rest[l.chain[0]].pos.y)), up = st.up = J ? 1 : smooth(clamp((tall - .55) / .15))
    st.v = Math.max(0, sp('v', st.v, st.speed * up, st.speed * up < st.v ? 7 : 4)); st.tv = sp('tv', st.tv, st.turn * up, 6)   // speed and turning build up and die down; cats brake harder than they speed up
    st.yaw += st.tv * dt
    st.x += Math.sin(st.yaw) * st.v * dt; st.z += Math.cos(st.yaw) * st.v * dt
    const G = st.G, flight = G.gallop * .025 * Math.max(0, Math.sin(st.phase * Math.PI * 2 - 1.2))   // the gallop's flight phase
    if (Math.hypot(st.x - root.position.x, st.z - root.position.z) > .1) for (const l of legs) st.feet[l.k].init = false   // put somewhere else in one go: the paws come along
    root.position.set(st.x, st.y + flight * st.gw + st.lift, st.z); root.rotation.y = st.yaw
    root.updateMatrixWorld(true)

    Object.assign(st.want, BASE, pose.p, st.pose === 'stand' ? TAILS[st.tailMode] ?? TAILS.relaxed : {}, jw)   // on its feet the tail shows the mood; sitting and lying keep it wrapped or curled
    for (const k in st.mood) st.want[k] += st.mood[k]   // the brain's mood on top of the pose: ears flat, slow blink, crouch
    if ((st.nextSacc -= dt) < 0) { st.nextSacc = 1.5 + Math.random() * 3.5; st.sacc = [(Math.random() - .5) * .9, (Math.random() - .5) * .35] }
    const awake = 1 - st.want.sleepy
    if (st.look) {
      const L = root.worldToLocal(st.look.clone()).sub(V(0, .3, .2))
      st.want.headYaw += clamp(Math.atan2(L.x, L.z), -1.1, 1.1) * awake
      st.want.headPitch += clamp(Math.atan2(L.y, Math.hypot(L.x, L.z)), -.5, .6) * awake
    } else { st.want.headYaw += st.sacc[0] * awake; st.want.headPitch += st.sacc[1] * awake }
    if (st.speed && !st.look && st.lead) st.want.headYaw += clamp(st.turn * .4, -.6, .6) * awake   // the head leads a turn: it looks where the body is about to go (st.turn is the wish, st.tv the body's turning, which lags); st.lead: the brain allows it (on the floor only: on the shelves the head would swing into the wall)
    const g = st.gw
    if (g > .3) {   // walking: tail as the mood carries it, head lower; running: head forward, tail streaming back
      const run = G.trot * .5 + G.gallop
      const c0 = TAILS[st.tailMode] ?? TAILS.relaxed
      if (!J) Object.assign(st.want, { tailUp: c0.tailUp + (.1 - c0.tailUp) * run, tailCurl: c0.tailCurl + (.02 - c0.tailCurl) * run })   // running: out straight behind, for balance
      st.want.neckLift -= (.3 + .2 * run) * g; st.want.headPitch -= .12 * g
      st.want.bend += clamp(st.tv * .45, -.6, .6) * g   // the spine bends into the turn
    }
    // overlapping action: eyes and head move first, the body follows, the tail comes last
    for (const k in BASE) p[k] = sp('p' + k, p[k], st.want[k], J ? 9 : RATE[k] ?? 3.2)
    const q = { ...p }
    acting(t, q)
    if (st.feed && st.pose === 'eat') {   // eating: small chewing bobs and a working jaw; drinking: quick small laps; every few seconds the head comes up, looks round, goes back down
      const T = st.feedT += dt, u = (T * .25 + st.feedSeed) % 1, lift = Math.sin(Math.PI * clamp((u - .74) / .26)) ** 2, down = 1 - lift
      st.feedLift = lift
      q.neckLift += 1.1 * lift; q.headPitch += 1.0 * lift; q.headYaw += .6 * lift * Math.sin(T * 2.4); q.chest -= .45 * lift; q.ears += .3 * lift
      if (st.feed === 'eat') { q.jaw = Math.max(q.jaw, (.09 + .09 * Math.sin(T * 17)) * down); q.headPitch -= .035 * (1 + Math.sin(T * 8.5)) * down }
      else { q.jaw = Math.max(q.jaw, (.04 + .03 * Math.sin(T * 13)) * down); q.headPitch -= .05 * (1 + Math.sin(T * 13)) * down; q.neckLift -= .03 * (1 + Math.sin(T * 13 + 1)) * down }
    } else st.feedLift = 0
    if (st.pose === 'groom') { q.jaw = Math.max(q.jaw, .1 + .08 * Math.sin(t * 15)); q.headPitch += .08 * Math.sin(t * 15) }
    if ((st.nextBlink -= dt) < 0) { st.nextBlink = 2.5 + Math.random() * 4; st.blink = .16 }
    st.blink = Math.max(0, st.blink - dt)
    const lid = Math.max(q.lid, Math.sin(Math.PI * st.blink / .16) * (st.blink > 0))
    if ((st.nextEar -= dt) < 0) { st.nextEar = 2 + Math.random() * 5; st.ear = [(Math.random() - .5) * .8 * awake, (Math.random() - .5) * .8 * awake] }
    st.gw = J ? Math.max(0, st.gw - dt * 6) : smooth(clamp(Math.hypot(st.v, Math.abs(st.tv) * .1) / .12))   // legs walk as much as the body moves or turns; a jump hands the legs over to the leap (and the paws re-plant after it)
    for (const i of [0, 1]) { st.eye[i] = sp('eye' + i, st.eye[i], st.sacc[i], 16); st.earS[i] = sp('ear' + i, st.earS[i], st.ear[i], 9) }
    if (st.gw > .01) gait(dt)
    const ph = st.phase * Math.PI * 2, sw = Math.sin(ph), swF = Math.sin(ph + Math.PI * .4)   // hind and front pairs, a fifth of a stride apart
    // hips and shoulders each dip as their paws land (twice a stride, about 1 cm), the shoulders 20 % of a stride later: the trunk rocks
    const bH = st.gw * G.bob * (1 + Math.cos(4 * Math.PI * st.phase)) / 2 * (1 - G.gallop), bF = st.gw * G.bob * .8 * (1 + Math.cos(4 * Math.PI * (st.phase - .2))) / 2 * (1 - G.gallop)
    const bob = bH
    q.hipPitch += (bH - bF) / .22
    // side-to-side: a real cat's trunk glides in a near straight line while the legs step under it; these were 5x bigger and the whole body swayed every step
    const lat = st.gw * SWAY
    q.hipX += lat * .006 * sw * (1 - G.gallop)   // weight shifts a little over the supporting legs
    q.arch += st.gw * G.gallop * .32 * Math.cos(ph - .9); q.hipPitch += st.gw * G.gallop * .12 * Math.sin(ph - .9)   // gallop: the spine folds and stretches
    const breath = Math.sin(t * (st.pose === 'sleep' ? 1.6 : 2.4)) * .012

    // hips: spine_1 (tail root) and hips (hind legs) share one pivot
    const s = o.scale.x * model.scale.x, off = V(q.hipX, q.hipY - bob, q.hipZ).applyQuaternion(root.getWorldQuaternion(qr))
    for (const n of ['spine_1', 'hips']) B[n].position.copy(rest[n].local).add(off.clone().applyQuaternion(B[n].parent.getWorldQuaternion(qa).invert()).divideScalar(s))
    const dButt = E(-q.hipPitch, q.bend * .3 + lat * .07 * sw, q.hipRoll + lat * .06 * sw, 'YXZ')   // hips sway and roll over the supporting hind leg
    put('spine_1', dButt); put('hips', dButt)
    let dS = dButt
    SPINE.forEach((n, i) => { dS = dS.clone().multiply(E(q.arch / 3 + (i ? q.chest / 2 : 0) + breath * (i === 2), q.bend * .15 - lat * (.035 * sw + .03 * swF) / 3, -lat * (i === 2 ? .1 : .03) * (sw + swF))); put(n, dS) })   // spine wiggles, shoulders roll against the hips
    // neck and head: the head holds its own line in the world unless it follows the body
    const look = E(-q.headPitch + st.gw * .03 * Math.sin(2 * ph + .6), q.headYaw - lat * .04 * swF, q.headRoll, 'YXZ')   // a small nod each step, the head steady against the shoulders
    const toward = new THREE.Quaternion().slerp(dS.clone().invert().multiply(look), .25 * (1 - q.follow))
    const dN0 = dS.clone().multiply(toward).multiply(E((q.neck + q.neckLift) / 2, q.bend * .15, 0))
    put('neck_base', dN0)
    const dN1 = dN0.clone().multiply(toward).multiply(E((q.neck + q.neckLift) / 2, q.bend * .15, 0))
    put('neck_1', dN1)
    put('head', look.clone().multiply(E(-q.neckLift * .9, 0, 0)).slerp(dN1.clone().multiply(E(-q.headPitch, q.headYaw, 0, 'YXZ')), q.follow))
    put('jaw', D.head.clone().multiply(E(q.jaw * .7, 0, 0)))
    for (const [S, x] of SIDES) {
      const s = S.toLowerCase()
      put(s + '_upper_eyelid', D.head.clone().multiply(E(lid * .75, 0, 0)))
      put(s + '_lower_eyelid', D.head.clone().multiply(E(-lid * .3, 0, 0)))
      put(s + '_eye', D.head.clone().multiply(E(-st.eye[1] * .3 * awake, st.eye[0] * .3 * awake, 0)))
      const e = st.earS[x > 0 ? 0 : 1]
      put(s + '_ear', D.head.clone().multiply(E(-q.ears * .5, x * (e + q.ears * .6), x * q.ears * .5)))
    }
    // tail: the pose and mood give a wanted shape; a chain of weighted points follows that shape like soft springs,
    // stiff at the root and loose at the tip, so it lags, swings through and settles by itself when the body moves, and lies on the floor
    tailMood(dt, t, q)
    const want = [], qT = root.getWorldQuaternion(qr).clone()
    let dT = dButt
    TAIL.forEach((n, i) => {
      dT = dT.clone().multiply(E((i ? q.tailCurl / 2 : q.tailUp) + tm.up[i], (i ? q.tailWrap / 5 : q.tailSide) + tm.side[i], 0))
      want.push(tailRest[i].clone().applyQuaternion(dT).applyQuaternion(qT))
    })
    tailSim(dt, want, wp(B.tail_1))
    let hinge = V(1, 0, 0).applyQuaternion(dButt).applyQuaternion(qT)
    TAIL.forEach((n, i) => {   // aim each bone at the next point; its side axis carried down the chain so the tail never twists
      const dir = tp.x[i + 1].clone().sub(wp(B[n])).normalize()
      hinge = hinge.addScaledVector(dir, -hinge.dot(dir)).normalize()
      aim(n, dir, hinge)
    })
    // legs
    for (const l of legs) {
      const pt = legTarget(l, pose), cur = st.legs[l.k]
      let toe = toRoot(l, pt.toe, pt.frame), joint = toRoot(l, pt.joint, pt.frame)
      const sw0 = st.acts.find(a => a.kind === 'swat' && a.side === l.k)
      if (sw0) {   // swat: paw up beside the thing, strike through it, back down
        const u = clamp((t - sw0.t0) / sw0.dur), T0 = root.worldToLocal(sw0.target.clone()), d = sw0.dir.clone().transformDirection(root.matrixWorld.clone().invert())
        const up = T0.clone().addScaledVector(d, -.06).add(V(0, .07, 0)), hit = T0.clone().addScaledVector(d, .07).add(V(0, .015, 0))
        const a = smooth(clamp(u / .35)), b = smooth(clamp((u - .35) / .15)), c = smooth(clamp((u - .6) / .4))
        toe = toe.clone().lerp(up, a).lerp(hit, b).lerp(toe, c); joint = toe.clone().add(V(0, .035, -.03))
      }
      if (st.pose === 'groom' && l.k === 'fL') {
        toe = root.worldToLocal(wp(B.jaw).add(V(0, -.015, .01).applyQuaternion(root.getWorldQuaternion(qr))))
        joint = toe.clone().add(V(0, -.02, -.03))
      }
      const f = st.feet[l.k], walking = st.gw > .01, off = joint.clone().sub(toe), rate = J || sw0 ? 16 : 5.5
      if (walking || (f.init || cur.toe.y < toe.y + .03) && !J && !sw0 && pose.frame !== 'girdle' && Math.abs(st.p.hipRoll) < .3 && !(st.pose === 'groom' && l.k === 'fL')) {   // on its paws: they stand still in the world and move only by stepping
        if (!walking) shuffle(l, root.localToWorld(toe.clone()), dt)
        const had = cur.joint.clone().sub(cur.toe).applyAxisAngle(V(1, 0, 0), -(cur.curl ?? 0))
        for (const a of 'xyz') { had[a] = sp(l.k + 'o' + a, had[a], off[a], rate); st.vel[l.k + 't' + a] = st.vel[l.k + 'j' + a] = 0 }
        cur.curl = (.4 + ((l.front ? 1.5 : .8) - .4) * st.gw) * Math.sin(Math.PI * Math.min(1, f.s * (1.2 + .15 * G.trot))) ** 2   // the paw curls back under the wrist / hock, then reaches out
        cur.toe.copy(root.worldToLocal(f.cur.clone())); cur.joint.copy(cur.toe).add(had.applyAxisAngle(V(1, 0, 0), cur.curl))
      } else {
        f.init = f.swing = false; cur.curl = 0
        for (const [c, w, nm] of [[cur.toe, toe, 't'], [cur.joint, joint, 'j']]) for (const a of 'xyz') { c[a] = sp(l.k + nm + a, c[a], w[a], rate); st.vel[l.k + 'o' + a] = 0 }
      }
      const toeL = cur.toe.clone(), jointL = cur.joint.clone()
      if (walking && l.front) {   // the shoulder blade rides up while its leg carries the weight, drops while it swings
        const sc = B[l.chain[0].replace('humerous', 'scap')], up = .005 * st.gw * (1 - 2 * Math.sin(Math.PI * f.s) ** 2)
        sc.position.copy(rest[l.chain[0].replace('humerous', 'scap')].local).add(V(0, up, 0).applyQuaternion(qr).applyQuaternion(sc.parent.getWorldQuaternion(qa).invert()).divideScalar(o.scale.x * model.scale.x))
      }
      solveLeg(l, root.localToWorld(toeL), root.localToWorld(jointL))
    }
    // rolling over to sleep swings the legs and body down through what it lies on (12 cm from a loaf): lift the whole cat by as much as it sinks, easing it back down as it settles
    let need = 0
    if (Math.abs(st.p.hipRoll) > .05) {
      let low = Infinity
      for (const [n, r] of [['l_palm', .022], ['r_palm', .022], ['l_wrist', .02], ['r_wrist', .02], ['l_ankle', .02], ['r_ankle', .02], ['l_ball', .02], ['r_ball', .02], ['spine_2', .07], ['spine_4', .065], ['hips', .065]]) low = Math.min(low, wp(B[n]).y - r)
      need = clamp(st.y + st.lift - low, 0, .14)
    }
    const rise = Math.max(0, need - st.lift)
    if (rise > 0) { st.lift = need; root.position.y += rise; root.updateMatrixWorld(true) }   // up at once, this frame (the pose is already there)
    else st.lift += (need - st.lift) * Math.min(1, dt * 6)   // down gently
    st.paws = ['l_palm', 'r_palm'].map(n => wp(B[n]))
  }

  return {
    root, bones: B, state: st, update,
    set(pose) { if (POSES[pose]) { st.pose = pose; if (pose !== 'stand') st.speed = 0 } },
    walk(speed, turn = 0) { st.speed = speed; st.turn = turn; if (speed) st.pose = 'stand' },
    meow(n = 2) { st.acts.push({ kind: 'meow', t0: st.t, dur: .42 * n + .15, n }) },
    yawn() { st.acts.push({ kind: 'yawn', t0: st.t, dur: 2.8 }) },
    lookAt(v) { st.look = v },
    tail(mode) { st.tailMode = TAILS[mode] ? mode : 'relaxed' },   // relaxed | greet | hunt | annoyed | scared
    feed(mode) { if (mode && !st.feed) { st.feedT = 0; st.feedSeed = Math.random() * .5 }; st.feed = mode },   // 'eat' | 'drink' | null: the head work above, with pose 'eat'
    muzzle() { return nose.m.localToWorld(nose.m.getVertexPosition(nose.i, V())) },   // where the cat's nose is
    mood(m = {}) { st.mood = m },
    // leap to a point (world; y = the surface it lands on), facing the way the cat already faces
    jump(to, done, over = 0) { const from = V(st.x, st.y, st.z), d = from.distanceTo(to); st.jump = { stage: 'crouch', t: 0, from, to: to.clone(), dur: .3 + .22 * d, arc: Math.max(over, .08 + Math.max(0, to.y - from.y) * .35 + .05 * d), done }; st.speed = 0; st.pose = 'stand' },   // over: the least arc, to clear a box's rim
    swat(target, dir, side = 'fL') { st.acts.push({ kind: 'swat', t0: st.t, dur: .9, target: target.clone(), dir: dir.clone().normalize(), side }) },
    busy() { return !!st.jump || st.acts.some(a => a.kind === 'swat') },
    contacts() {   // what the cat can push things with: its front paws and its body
      return [...tp.x.slice(2).map(p => ({ p, r: TAIL_R, tail: true })), ...st.paws.map(p => ({ p, r: .022 })), ...['l_wrist', 'r_wrist', 'l_ankle', 'r_ankle', 'l_ball', 'r_ball'].map(n => ({ p: wp(B[n]), r: .02 })), { p: wp(B.spine_2), r: .07 }, { p: wp(B.spine_4), r: .065 }, { p: wp(B.hips), r: .065 }, { p: wp(B.head), r: .05 }]
    },
    debug() {
      let low = Infinity; const v = V()
      for (const m of skinned) { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i += 3) low = Math.min(low, m.localToWorld(m.getVertexPosition(i, v)).y) }
      return { pose: st.pose, reach: st.reach, low: +low.toFixed(4), head: wp(B.head).toArray().map(v => +v.toFixed(3)) }
    },
  }
}
