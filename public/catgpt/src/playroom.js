// A plain test room for the cat: floor, two walls, a table with things on it, a chair, a cardboard box, a low shelf.
// Things on the table are pushable: they slide, tip off edges, fall, bounce and roll (small own physics, no library).
// The real attic room (plan step 2) replaces the look later; surfaces and things keep this shape.
import * as THREE from '../vendor/three.module.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const mat = (color, rough = .8) => new THREE.MeshStandardMaterial({ color, roughness: rough })
function box(w, h, d, m, x, y, z, parent) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
  o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o
}

export const ROOM = { x0: -1.7, x1: 1.7, z0: -1.25, z1: 1.3 }
// surfaces the cat can stand on: top height and footprint (x0, x1, z0, z1)
const SURF = [
  { name: 'floor', y: 0, x0: ROOM.x0, x1: ROOM.x1, z0: ROOM.z0, z1: ROOM.z1 },
  { name: 'table', y: .72, x0: .15, x1: 1.25, z0: -.75, z1: -.1 },
  { name: 'chair', y: .45, x0: -.35, x1: .07, z0: -.15, z1: .27 },
  { name: 'box', y: .3, x0: -1.05, x1: -.65, z0: .15, z1: .5 },
  { name: 'shelf', y: .85, x0: -1.05, x1: -.15, z0: -1.25, z1: -.93 },
]
// on the floor the cat walks round these (the table and chair it walks under)
const BLOCK = [SURF[3], SURF[4]]

export function makeRoom(scene) {
  const g = new THREE.Group(); scene.add(g)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 3.2), mat('#b98a5e', .9))
  floor.rotation.x = -Math.PI / 2; floor.position.z = .05; floor.receiveShadow = true; g.add(floor)
  for (let i = -8; i <= 8; i++) box(.004, .001, 3.2, mat('#8d6440'), i * .22, .0005, .05, g)   // plank lines
  box(4, 2.4, .05, mat('#7d86b8', .95), 0, 1.2, ROOM.z0 - .025, g)   // back wall
  box(.05, 2.4, 3.2, mat('#8b78a8', .95), ROOM.x0 - .025, 1.2, .05, g)   // left wall
  // table
  const wood = mat('#8a5a33', .7), T = SURF[1]
  box(T.x1 - T.x0, .035, T.z1 - T.z0, wood, (T.x0 + T.x1) / 2, T.y - .0175, (T.z0 + T.z1) / 2, g)
  for (const x of [T.x0 + .05, T.x1 - .05]) for (const z of [T.z0 + .05, T.z1 - .05]) box(.045, T.y - .035, .045, wood, x, (T.y - .035) / 2, z, g)
  // chair
  const C = SURF[2], cw = mat('#a7643a', .7)
  box(C.x1 - C.x0, .03, C.z1 - C.z0, cw, (C.x0 + C.x1) / 2, C.y - .015, (C.z0 + C.z1) / 2, g)
  for (const x of [C.x0 + .03, C.x1 - .03]) for (const z of [C.z0 + .03, C.z1 - .03]) box(.03, C.y - .03, .03, cw, x, (C.y - .03) / 2, z, g)
  box(C.x1 - C.x0, .42, .03, cw, (C.x0 + C.x1) / 2, C.y + .21, C.z0 + .015, g)
  // cardboard box
  const X = SURF[3]
  box(X.x1 - X.x0, X.y, X.z1 - X.z0, mat('#c49a62', .95), (X.x0 + X.x1) / 2, X.y / 2, (X.z0 + X.z1) / 2, g)
  box(X.x1 - X.x0 + .002, .05, .002, mat('#b08754'), (X.x0 + X.x1) / 2, X.y - .1, X.z1 + .001, g)   // tape
  // low shelf with books
  const S = SURF[4], sw = mat('#6e4a2e', .75)
  box(S.x1 - S.x0, S.y, S.z1 - S.z0, sw, (S.x0 + S.x1) / 2, S.y / 2, (S.z0 + S.z1) / 2, g)
  const colors = ['#c0504d', '#4f81bd', '#9bbb59', '#e8b04a', '#8064a2', '#4bacc6']
  for (let i = 0; i < 14; i++) box(.035 + (i % 3) * .008, .2 + (i * 7 % 5) * .02, .2, mat(colors[i % 6]), S.x0 + .08 + i * .055, .12 + (i * 7 % 5) * .01, S.z1 + .005, g)

  // things on the table: c = centre, r = push radius, h = height; a lying-down shape for when they fall over
  const things = []
  const add = (mesh, r, h, at, opts = {}) => {
    mesh.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true } }); g.add(mesh)
    const t = { mesh, r, h, home: at.clone(), pos: at.clone(), vel: V(), spin: V(), q: new THREE.Quaternion(), down: false, fallen: false, roll: opts.roll ?? false, name: opts.name }
    things.push(t); return t
  }
  const mug = new THREE.Group()
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.04, .036, .09, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#e9e2d0', roughness: .4, side: THREE.DoubleSide }))
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(.036, 24), mat('#e9e2d0', .4)); bottom.rotation.x = -Math.PI / 2; bottom.position.y = -.044
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(.038, 24), mat('#3b2416', .2)); coffee.rotation.x = -Math.PI / 2; coffee.position.y = .03
  const handle = new THREE.Mesh(new THREE.TorusGeometry(.022, .007, 8, 16, Math.PI), mat('#e9e2d0', .4)); handle.rotation.z = -Math.PI / 2; handle.position.x = .04
  mug.add(body, bottom, coffee, handle)
  add(mug, .045, .09, V(.55, T.y + .045, -.32), { name: 'mug' })
  const yarn = new THREE.Mesh(new THREE.SphereGeometry(.035, 20, 14), mat('#c43d5a', .95))
  add(yarn, .035, .07, V(.95, T.y + .035, -.25), { roll: true, name: 'yarn' })
  const pen = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .14, 8), mat('#2a5db0', .4)); pen.rotation.z = Math.PI / 2
  const penG = new THREE.Group(); penG.add(pen)
  add(penG, .03, .012, V(.75, T.y + .006, -.2), { roll: true, name: 'pen' })
  const book = new THREE.Mesh(new THREE.BoxGeometry(.15, .03, .21), mat('#3f7a52', .8))
  add(book, .08, .03, V(1.05, T.y + .015, -.55), { name: 'book' })
  const pot = new THREE.Group()
  pot.add(new THREE.Mesh(new THREE.CylinderGeometry(.045, .035, .08, 16), mat('#b5603d', .9)))
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(.06, 10, 8), mat('#4f8a3a', .9)); leaf.position.y = .08; leaf.scale.y = 1.3; pot.add(leaf)
  add(pot, .05, .08, V(.35, T.y + .04, -.6), { name: 'plant' })

  function support(t) {   // the highest surface under a thing's centre, below its bottom
    let y = 0
    for (const s of SURF) if (t.pos.x > s.x0 && t.pos.x < s.x1 && t.pos.z > s.z0 && t.pos.z < s.z1 && s.y <= t.pos.y - t.h / 2 + .02) y = Math.max(y, s.y)
    return y
  }
  const prev = []
  function update(dt, contacts = []) {
    dt = Math.min(dt, .05)
    const cv = contacts.map((c, i) => prev[i] ? c.p.clone().sub(prev[i]).divideScalar(dt) : V())
    contacts.forEach((c, i) => { prev[i] = c.p.clone() })
    for (const t of things) {
      const ground = support(t), air = t.pos.y - t.h / 2 > ground + .002
      if (air) { t.vel.y -= 9.8 * dt; t.down = false } else {
        if (t.vel.y < -.6) {   // bounce, and fall over if it can
          t.vel.y *= -.28; t.vel.x *= .6; t.vel.z *= .6
          if (!t.roll && !t.fallen && Math.random() < .8) { t.fallen = true; t.h = t.r * 1.6 }
        } else t.vel.y = 0
        t.pos.y = ground + t.h / 2
        const k = t.roll ? 1.2 : 6; t.vel.x *= Math.exp(-k * dt); t.vel.z *= Math.exp(-k * dt)   // friction: balls and pens roll on
        t.spin.multiplyScalar(Math.exp(-8 * dt))
      }
      for (const [i, c] of contacts.entries()) {   // the cat pushes
        const d = t.pos.clone().sub(c.p); d.y = Math.sign(d.y) * Math.max(0, Math.abs(d.y) - t.h / 2)   // things are upright columns, not balls
        const dist = d.length(), min = t.r + c.r
        if (dist < min && dist > 1e-6) {
          const n = d.divideScalar(dist); n.y = Math.max(0, n.y) * .3; n.normalize()
          t.pos.addScaledVector(n, (min - dist) * .8)
          const push = Math.max(0, cv[i].dot(n)) + .15
          t.vel.addScaledVector(n, push * .9).add(V(0, air ? 0 : .02, 0))
          t.spin.set(n.z * 9, 0, -n.x * 9)
        }
      }
      t.pos.addScaledVector(t.vel, dt)
      if (t.pos.y - t.h / 2 < ground) t.pos.y = ground + t.h / 2   // a fast fall lands on what was under it, not past it
      t.pos.x = Math.min(ROOM.x1 - t.r, Math.max(ROOM.x0 + t.r, t.pos.x)); t.pos.z = Math.min(ROOM.z1 - t.r, Math.max(ROOM.z0 + t.r, t.pos.z))
      if (air) t.q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(t.spin.x * dt, t.spin.y * dt, t.spin.z * dt)))
      else {   // settle upright, or on its side once it has fallen over; balls keep rolling
        if (t.roll) { const rv = V(t.vel.z, 0, -t.vel.x).multiplyScalar(dt / Math.max(t.r, .01)); t.q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rv.x, 0, rv.z))) }
        else { const up = V(0, 1, 0).applyQuaternion(t.q), want = t.fallen ? V(up.x, 0, up.z).lengthSq() > 1e-4 ? V(up.x, 0, up.z).normalize() : V(1, 0, 0) : V(0, 1, 0)
          t.q.premultiply(new THREE.Quaternion().setFromUnitVectors(up, up.clone().lerp(want, Math.min(1, dt * 10)).normalize())) }
      }
      t.mesh.position.copy(t.pos); t.mesh.quaternion.copy(t.q)
    }
  }
  function reset() { for (const t of things) { t.pos.copy(t.home); t.vel.set(0, 0, 0); t.spin.set(0, 0, 0); t.q.identity(); t.fallen = false; t.h = t.name === 'mug' ? .09 : t.name === 'plant' ? .08 : t.name === 'book' ? .03 : t.name === 'pen' ? .012 : .07 } update(0) }
  update(0)
  return { group: g, surfaces: SURF, blocks: BLOCK, things, update, reset, surfaceAt: (x, z, y) => SURF.filter(s => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && Math.abs(s.y - y) < .05)[0] ?? SURF[0] }
}
