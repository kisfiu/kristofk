// catGPT page: renderer, fixed camera at standing height, the attic, the sky, the cat and its head, one loop.
// Everything is drawn into a texture first, then a paper pass makes it look hand-drawn in marker: wobbly ink outlines,
// streaks over every colour, violet shadows, a few dark strokes in the deepest shadows, a little paper showing through.
import * as THREE from '../vendor/three.module.js'
import { NOISE, slowFrames } from './kit.js'
import { makeRoom } from './room.js'
import { makeSky } from './sky.js'
import { loadCat } from './orange-cat.js'
import { makeCat } from './moves.js'
import { makeBrain } from './brain.js'
import { makeScreen } from './screen.js'

const canvas = document.getElementById('c')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.3
const scene = new THREE.Scene()
// you stand behind the desk, at the open front of the room
const camera = new THREE.PerspectiveCamera(50, 1, .05, 100)
const EYE = new THREE.Vector3(.38, 1.72, 3.6), AT = new THREE.Vector3(-.05, .85, -1.1)

const room = makeRoom(scene)
const sky = makeSky(scene, room)
let rig
try { rig = await loadCat() } catch (e) { document.getElementById('note').textContent = 'could not load the cat: ' + e.message; throw e }
const cat = makeCat(rig)
scene.add(cat.root)
cat.root.traverse(o => {   // alpha .5 marks cat pixels for the paper pass; a copy blend (not Normal) so three.js doesn't force alpha to 1
  if (o.isMesh && !o.material.transparent) Object.assign(o.material, { opacity: .5, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor })
})
Object.assign(cat.state, { x: -.4, z: .45, yaw: Math.PI * .75 })
cat.state.collide = (p, r) => room.pushOut(p, r)   // the tail stops at furniture and things
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches   // only sits and sleeps, no zoomies
let chat
const brain = makeBrain(cat, room, { sky, calm, type: ch => chat?.paws(ch) })   // the cat on the keyboard types on the monitor
chat = makeScreen(room, cat, () => ({ asleep: cat.state.pose === 'sleep', hungry: brain.hungry(), annoyed: brain.annoyed(), tired: brain.tired() }), r => brain.hear(r))

// paper pass
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1) })
const post = new THREE.ShaderMaterial({
  uniforms: { tColor: { value: rt.texture }, tDepth: { value: rt.depthTexture }, res: { value: new THREE.Vector2() }, dpr: { value: 1 },
    near: { value: camera.near }, far: { value: camera.far }, paper: { value: new THREE.Color('#2a2168') }, ink: { value: new THREE.Color('#151238') } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `#include <packing>
    ${NOISE}
    uniform sampler2D tColor, tDepth; uniform vec2 res; uniform float dpr, near, far; uniform vec3 paper, ink; varying vec2 vUv;
    float Z(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, near, far); }
    vec3 C(vec2 uv) { return toneMapping(texture2D(tColor, uv).rgb); }
    float lum(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
    // a field of short strokes at one angle, broken up so it reads as hand hatching
    float strokes(vec2 px, float ang, float gap, float seed) {
      vec2 d = vec2(cos(ang), sin(ang)), n = vec2(-d.y, d.x);
      float v = dot(px, n) / gap + vn(vec3(px * .02, seed)) * .8, row = floor(v);
      float along = dot(px, d) / (gap * 4.) + h21(vec2(row, seed)) * 10.;
      float dash = step(.3, fract(along)) * step(.25, vn(vec3(row, along * .5, seed)));
      return smoothstep(.5, .15, abs(fract(v) - .5) * 2.) * dash;
    }
    void main() {
      vec2 px = gl_FragCoord.xy / dpr, texel = 1. / res;
      // the hand wobbles: outlines are sampled a little off
      vec2 wob = (vec2(vn(vec3(px * .03, 1.)), vn(vec3(px * .03, 9.))) - .5) * 2.4 * texel * dpr;
      vec2 uv = vUv + wob;
      float z0 = Z(uv), k = 1.3 * dpr;
      float zl = Z(uv - vec2(k, 0.) * texel), zr = Z(uv + vec2(k, 0.) * texel), zd = Z(uv - vec2(0., k) * texel), zu = Z(uv + vec2(0., k) * texel);
      float edge = smoothstep(.035, .11, abs(zl + zr + zd + zu - 4. * z0) / z0);
      vec3 cl = C(uv - vec2(k, 0.) * texel), cr = C(uv + vec2(k, 0.) * texel), cd = C(uv - vec2(0., k) * texel), cu = C(uv + vec2(0., k) * texel);
      float cat = step(texture2D(tColor, vUv).a, .7);   // cat pixels (its meshes write alpha .5)
      edge = max(edge, smoothstep(.16, .38, length(cr - cl) + length(cu - cd)) * .7);
      edge *= smoothstep(30., 12., z0);   // the sky gets no outlines
      edge *= 1. - cat;   // no ink on the cat itself: its outline is drawn just outside it, so thin legs keep their colour as they cross
      vec3 c = C(vUv);
      float l = pow(lum(c), 1. / 2.2);
      c = max(mix(vec3(lum(c)), c, 1.3), 0.);   // marker colours are strong
      c = mix(c, c * vec3(.75, .7, 1.06), (1. - l) * .25);   // shadows go violet, not grey
      // marker streaks over everything, a few darker strokes in the deepest shadows
      float s1 = strokes(px, 1.45, 4., 1.), s2 = strokes(px, .78, 5., 2.), s3 = strokes(px, 1.52, 6., 3.);
      s1 *= 1. - cat; s2 *= 1. - cat; s3 *= 1. - cat;   // screen-fixed hatching would crawl over the moving cat
      c = mix(c, c * .78, s1 * .22);
      c = mix(c, c * 1.15 + .02, s3 * smoothstep(.35, .8, l) * .25);
      c = mix(c, c * .5 + paper * .2, s2 * (1. - smoothstep(.06, .24, l)) * .55);
      float tooth = vn(vec3(px * .9, 4.)) * .6 + vn(vec3(px * .23, 5.)) * .4;
      c = mix(c, paper, smoothstep(.62, .9, tooth) * .12 * (1. - cat));
      c = mix(c, ink, edge * .92);
      c *= mix(.86, 1., smoothstep(1.1, .4, length((vUv - .5) * vec2(1.25, 1.))));
      gl_FragColor = linearToOutputTexel(vec4(c, 1.));
    }`,
})
const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post))

// quality 2 / 1 / 0: pixel ratio (up to 2 / 1 / .75) and the sun's shadow (2048 / 1024 / off); one step down whenever 3 s of frames run under 40 fps.
// ?quality=0|1|2 pins a step (no stepping)
const pinned = new URLSearchParams(location.search).get('quality')
let quality = pinned == null ? 2 : clampQ(+pinned), slow = slowFrames()
function clampQ(q) { return Math.max(0, Math.min(2, Math.round(q) || 0)) }
function setQuality(q) {
  quality = clampQ(q)
  scene.traverse(o => {
    if (!o.isLight || !o.shadow) return
    o.userData.shadows ??= o.castShadow   // which lights cast one at all (the sun)
    o.castShadow = o.userData.shadows && quality > 0
    const n = quality === 2 ? 2048 : 1024
    if (o.castShadow && o.shadow.mapSize.x !== n) { o.shadow.mapSize.set(n, n); o.shadow.map?.dispose(); o.shadow.map = null }
  })
  resize()
}
function resize() {
  const w = innerWidth, h = innerHeight, dpr = quality === 2 ? Math.min(devicePixelRatio, w < 700 ? 1.25 : 2) : quality === 1 ? 1 : .75   // phones: the paper pass and sky shader run on every pixel
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false)
  rt.setSize(w * dpr, h * dpr); post.uniforms.res.value.set(w * dpr, h * dpr); post.uniforms.dpr.value = dpr
  camera.aspect = w / h
  camera.fov = Math.min(100, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(25)) * Math.max(1, 1.5 / camera.aspect))))   // narrow screens: wider lens so the room still fits; past 100° a phone shows a tiny room and a tiny cat
  camera.position.copy(EYE); camera.lookAt(AT); camera.updateProjectionMatrix()
}
addEventListener('resize', resize); setQuality(quality)

function render() {
  renderer.setRenderTarget(rt); renderer.render(scene, camera)
  renderer.setRenderTarget(null); renderer.render(postScene, postCam)
}

const note = document.getElementById('note')
document.getElementById('tidy').onclick = () => room.reset()   // only this tidies: things stay where they fell
// you: click the cat = pet it (hold = keep stroking); click a bowl = fill it; hold the mouse on the floor = a light dot it chases
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorAt = new THREE.Vector3(), FLOOR = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const dotMesh = new THREE.Mesh(new THREE.CircleGeometry(.018, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff3040', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
dotMesh.add(new THREE.Mesh(new THREE.CircleGeometry(.045, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff2030', transparent: true, opacity: .35, blending: THREE.AdditiveBlending, depthWrite: false })))
dotMesh.visible = false; scene.add(dotMesh)
let held = null   // what the pointer went down on: 'cat' or the floor (with a timer before the dot shows)
function aim(e) {
  const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1)
  ray.setFromCamera(ndc, camera)
  const onCat = cat.contacts().some(c => ray.ray.distanceSqToPoint(c.p) < (c.r + .03) ** 2)
  return { onCat, floor: ray.ray.intersectPlane(FLOOR, floorAt) && floorAt.clone() }
}
canvas.addEventListener('pointerdown', e => {
  const a = aim(e); canvas.setPointerCapture(e.pointerId)
  if (a.onCat) { held = 'cat'; brain.pet(true); return }
  ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -.04), floorAt)
  const bowl = room.bowls.find(b => Math.hypot(b.pos.x - floorAt.x, b.pos.z - floorAt.z) < .09)
  if (bowl) { room.fill(bowl.kind); held = null; return }
  held = a.floor ? { since: performance.now(), at: a.floor } : null
})
canvas.addEventListener('pointermove', e => {
  if (!held || held === 'cat') return
  const a = aim(e); if (a.floor) held.at = a.floor
})
canvas.addEventListener('pointerup', () => { if (held === 'cat') brain.pet(false); held = null; dotMesh.visible = false; brain.dot(null) })
canvas.addEventListener('pointercancel', () => { held = null; dotMesh.visible = false; brain.dot(null) })
function pointer() {   // the dot shows after a short hold, so a plain click on the floor doesn't start a chase
  if (!held || held === 'cat' || performance.now() - held.since < 250) return
  dotMesh.position.set(held.at.x, .004, held.at.z); dotMesh.visible = true; brain.dot(held.at)
}

let shown = ''
function tick(dt, t) {
  sky.update(dt, t); pointer()
  brain.update(dt); cat.update(dt, t); room.update(dt, cat.contacts()); chat.update(dt)
  const s = sky.state(), label = `${s.sky} · ${String(Math.floor(s.hour)).padStart(2, '0')}:${String(Math.round(s.hour % 1 * 60)).padStart(2, '0')}${s.temp != null ? ` · ${Math.round(s.temp)}°` : ''} · ${brain.doing()}`
  if (label !== shown) note.textContent = shown = label
}
const ctl = { speed: 1 }   // the admin panel's clock: 0 pauses, .25 slow motion, 4 = four normal steps a frame
Object.assign(window, { cat, room, brain, sky, chat, tick, ctl, render, setQuality, quality: () => quality, view: { renderer, scene, camera } })   // for headless checks
let last = performance.now() / 1000, vt = last   // vt: the cat's clock, which the admin panel can slow down or speed up
renderer.setAnimationLoop(() => { const t = performance.now() / 1000, dt = Math.min(t - last, .05); if (slow(t - last) && pinned == null && quality > 0) setQuality(quality - 1); last = t; for (let k = ctl.speed; k > 0; k--) { const d = dt * Math.min(1, k); tick(d, vt += d) } render() })
document.addEventListener('visibilitychange', () => { last = performance.now() / 1000; slow = slowFrames() })   // a hidden tab's gap is not a slow frame
if (new URLSearchParams(location.search).has('admin')) import('./admin.js').then(m => m.makeAdmin())   // ?admin: the command centre
