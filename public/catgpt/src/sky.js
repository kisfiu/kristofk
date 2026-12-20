// The sky over the glass roof: real Budapest weather from Open-Meteo (refreshed every 30 min), sun and moon by
// Budapest time, stars, clouds, rain running down the glass, snow settling on the panes, fog, storm with lightning.
// ?weather=clear|partly|cloudy|fog|rain|snow|storm and ?hour=22 force a sky. Fetch fails → clear sky by the clock.
// Also owns the light: sun or moon through the roof (the one shadow light), sky light, lamps on when it is dark.
import * as THREE from '../vendor/three.module.js'
import { NOISE, clamp } from './kit.js'
import { roofY } from './room.js'

const BUDAPEST = { lat: 47.4979, lon: 19.0402 }
export const WEATHER_URL = `https://api.open-meteo.com/v1/forecast?latitude=${BUDAPEST.lat}&longitude=${BUDAPEST.lon}` +
  '&current=weather_code,is_day,temperature_2m,cloud_cover,wind_speed_10m&daily=sunrise,sunset&timezone=Europe%2FBudapest&forecast_days=1'

// WMO weather code → kind of sky (same mapping as the KK site)
export function skyFor(code) {
  if (code <= 1) return 'clear'
  if (code === 2) return 'partly'
  if (code === 3) return 'cloudy'
  if (code === 45 || code === 48) return 'fog'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 95) return 'storm'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain'
  return 'cloudy'
}
const FORCE = { clear: [0, 5], partly: [2, 45], cloudy: [3, 95], fog: [45, 100], rain: [61, 90], snow: [73, 92], storm: [95, 100] }
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const dayOfYear = d => Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5)
export function budapestHour(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Budapest', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]))
  return +p.hour + p.minute / 60
}
// sunrise and sunset (Budapest clock hours) without the network: day length by season, solar noon 11:45 CET / 12:45 CEST
export function clockSun(doy) {
  const len = 12 + 3.9 * Math.sin(2 * Math.PI * (doy - 80) / 365), noon = doy >= 88 && doy <= 300 ? 12.75 : 11.75
  return { rise: noon - len / 2, set: noon + len / 2 }
}
// sun or moon direction (room space: -z is south, -x east) and the sun's elevation in degrees
export function sunAt(hour, rise, set, doy) {
  const peak = 42.5 + 23.4 * Math.sin(2 * Math.PI * (doy - 80) / 365)
  const day = hour > rise && hour < set
  const f = day ? (hour - rise) / (set - rise) : ((hour - set + 24) % 24) / (24 - set + rise)
  const away = day ? 0 : Math.min((hour - set + 24) % 24, (rise - hour + 24) % 24)
  const elev = day ? peak * Math.sin(Math.PI * f) : -Math.min(away, 4) * 12
  const a = Math.PI * f, e = THREE.MathUtils.degToRad(day ? Math.max(elev, 2) : 18 + 30 * Math.sin(Math.PI * f))   // at night: the moon's arc
  return { elev, day, dir: new THREE.Vector3(-Math.cos(a) * Math.cos(e), Math.sin(e), -Math.sin(a) * Math.cos(e)).normalize() }
}
// weather numbers → what to draw
export function look(w) {
  const sky = skyFor(w.code)
  const precip = sky === 'storm' ? 1 : sky === 'snow' ? 1 : sky === 'rain' ? (w.code <= 57 ? .35 : w.code >= 80 ? .8 : .7) : 0
  return { sky, cloud: clamp(Math.max(w.cloud / 100, precip ? .85 : 0)), rain: sky === 'rain' || sky === 'storm' ? precip : 0, snow: sky === 'snow' ? 1 : 0,
    fog: sky === 'fog' ? 1 : 0, storm: sky === 'storm' ? 1 : 0, wind: w.wind ?? 8 }
}
async function fetchWeather() {
  const r = await fetch(WEATHER_URL); if (!r.ok) throw new Error('open-meteo ' + r.status)
  const j = await r.json(), h = s => { const [hh, mm] = s.slice(11, 16).split(':'); return +hh + mm / 60 }
  return { code: j.current.weather_code, cloud: j.current.cloud_cover, wind: j.current.wind_speed_10m, temp: j.current.temperature_2m, rise: h(j.daily.sunrise[0]), set: h(j.daily.sunset[0]) }
}

const C = (hex) => new THREE.Color(hex)
const SKY = { night: [C('#0a1250'), C('#26268a')], dusk: [C('#1e2c9e'), C('#3a8acc')], day: [C('#2458d0'), C('#4ea2e8')] }

export function makeSky(scene, room, params = new URLSearchParams(location.search)) {
  const forced = FORCE[params.get('weather')], forcedHour = params.has('hour') ? +params.get('hour') : null
  let doy = dayOfYear(new Date())   // re-read every 10 s below: the page stays open for days
  let w = { code: forced ? forced[0] : 0, cloud: forced ? forced[1] : 0, wind: 8, ...clockSun(doy), source: forced ? 'forced' : 'clock' }
  async function refresh() {
    if (forced) return
    try { w = { ...w, ...(await fetchWeather()), source: 'open-meteo', at: Date.now() } } catch (e) { if (w.source !== 'open-meteo' || Date.now() - w.at > 6 * 3600e3) w = { ...w, code: 0, cloud: 0, ...clockSun(doy), source: 'clock (fetch failed)' } }   // keep the last good weather over a failed refresh, for up to 6 h (then its sunrise and sunset go stale)
  }
  refresh(); setInterval(refresh, 30 * 60e3)

  // dome
  const U = { sunDir: { value: new THREE.Vector3() }, moonDir: { value: new THREE.Vector3() }, zen: { value: C('#000') }, hor: { value: C('#000') },
    cloud: { value: 0 }, cloudCol: { value: C('#fff') }, sunVis: { value: 0 }, moonVis: { value: 0 }, stars: { value: 0 }, fog: { value: 0 }, fogCol: { value: C('#888') },
    flash: { value: 0 }, time: { value: 0 }, wind: { value: 8 } }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: U,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `${NOISE}
      uniform vec3 sunDir, moonDir, zen, hor, cloudCol, fogCol; uniform float cloud, sunVis, moonVis, stars, fog, flash, time, wind; varying vec3 vDir;
      float fbm(vec3 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * vn(p); p *= 2.03; a *= .5; } return s; }
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = mix(hor, zen, pow(clamp(d.y, 0., 1.), .4));
        // clouds on a flat layer overhead, drifting with the wind
        vec2 uv = d.xz / (max(d.y, 0.) + .22) * .9 + vec2(1., .4) * time * wind * .0012;
        float n = fbm(vec3(uv * 1.4, time * .012)), thr = mix(.78, .2, cloud);
        float m = smoothstep(thr, thr + .22, n) * smoothstep(-.05, .1, d.y);
        m = max(m, smoothstep(.85, 1., cloud) * .92);
        // stars and moon behind the clouds
        vec3 p = d * 230.; vec3 cell = floor(p); float h = h31(cell);
        float star = step(.991, h) * smoothstep(.32, 0., length(fract(p) - .5)) * (.6 + .4 * sin(time * (1. + h * 5.) + h * 40.));
        c += vec3(1., .95, .85) * star * stars * 3. * (1. - m);
        float ms = dot(d, moonDir);
        c += (vec3(1., .96, .8) * smoothstep(.9991, .9994, ms) * 3. + vec3(.5, .55, .9) * pow(max(ms, 0.), 60.) * .25) * moonVis * (1. - m * .85);
        float ss = dot(d, sunDir);
        c += (vec3(1., .9, .6) * smoothstep(.9989, .9993, ss) * 12. + vec3(1., .75, .45) * (pow(max(ss, 0.), 40.) * .5 + pow(max(ss, 0.), 6.) * .06)) * sunVis * (1. - m * .9);
        vec3 cc = cloudCol * (.7 + .6 * smoothstep(thr, thr + .5, n)) + vec3(1., .8, .5) * pow(max(ss, 0.), 5.) * sunVis * .4;
        c = mix(c, cc, m);
        float ink = 1. - smoothstep(0., fwidth(n) * 1.6, abs(n - thr - .05));   // drawn outline round each cloud
        c = mix(c, vec3(.06, .05, .2), ink * smoothstep(-.02, .12, d.y) * step(cloud, .9) * .85);
        c = mix(c, fogCol, fog * (.75 + .25 * (1. - d.y)));
        c += vec3(.85, .8, 1.) * flash * (.4 + .8 * m);
        gl_FragColor = vec4(c, 1.);
      }`,
  }))
  dome.position.set(0, 0, 0); dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome)

  // the glass: one mesh of uneven panes; uv in metres, v = 0 at each pane's lower edge (snow piles there)
  const pos = [], uv = []
  for (const c of room.panes) {
    const L = c[0].distanceTo(c[3])
    const q = [[c[0], 0, 0], [c[1], c[0].distanceTo(c[1]), 0], [c[2], c[3].distanceTo(c[2]), L], [c[3], 0, L]]
    for (const k of [0, 1, 2, 0, 2, 3]) { const [P, u, v] = q[k]; pos.push(P.x, P.y - .02, P.z); uv.push(u + c[0].x, v) }
  }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  const G = { rain: { value: 0 }, snow: { value: 0 }, time: { value: 0 }, flash: { value: 0 }, tint: { value: C('#b8c2ff') }, lit: { value: 1 } }
  const glass = new THREE.Mesh(gg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: G,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `${NOISE}
      uniform float rain, snow, time, flash, lit; uniform vec3 tint; varying vec2 vUv;
      float h21b(vec2 p) { return h21(p + 17.3); }
      void main() {
        vec2 p = vUv; vec3 col = tint * lit; float a = .07;
        // running drops: each column has a drop sliding down at its own speed, a thin wet trail above it
        if (rain > 0.) {
          float cx = floor(p.x / .035), hc = h21(vec2(cx, 3.));
          float sp = .25 + hc * .6, y = p.y + time * sp + hc * 9.;
          vec2 cell = vec2(cx, floor(y / .45)), f = vec2(fract(p.x / .035) - .5, fract(y / .45));
          float on = step(1. - rain * .55, h21b(cell));
          float drop = smoothstep(.22, .1, length(vec2(f.x * .035, (f.y - .15) * .45 * .7)) / .006 * .1);
          float trail = smoothstep(.12, .0, abs(f.x)) * smoothstep(.15, .9, f.y) * .35;
          // still beads
          vec2 b = p / .018; float bh = h21(floor(b)); float bead = step(1. - rain * .12, bh) * smoothstep(.3, .15, length(fract(b) - .5 - (bh - .5) * .3));
          float w = max(on * max(drop, trail), bead * .8);
          col = mix(col, vec3(.85, .9, 1.) * lit + .3, w); a = max(a, w * .55);
        }
        // snow piled on the lower edge of each pane, flakes stuck on the glass
        if (snow > 0.) {
          float edge = snow * (.13 + .08 * vn(vec3(p.x * 9., 1., 0.)));
          float pile = smoothstep(edge, edge - .012, p.y);
          vec2 s = p / .03; float sh = h21(floor(s)); float flake = step(.7, sh) * smoothstep(.32, .12, length(fract(s) - .5)) * snow;
          float w = max(pile, flake * .85);
          col = mix(col, vec3(.93, .95, 1.) * (.35 + .65 * lit), w); a = max(a, w * .95);
        }
        col += flash * .4;
        gl_FragColor = vec4(col, a);
      }`,
  }))
  glass.renderOrder = 2; scene.add(glass)

  // falling rain and snow outside, above the roof
  const N = 700, fall = new Float32Array(N * 3), seg = new Float32Array(N * 6)
  const spawn = (i, anywhere) => {
    const x = -2.6 + Math.random() * 5.2, z = -4.5 + Math.random() * 8.5, floorY = roofY(x) + .05
    fall.set([x, anywhere ? floorY + Math.random() * 3.5 : floorY + 3.5, z], i * 3)
  }
  for (let i = 0; i < N; i++) spawn(i, true)
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(fall, 3)), new THREE.PointsMaterial({ color: '#f2f4ff', size: .07, transparent: true, opacity: .9, depthWrite: false }))
  const streaks = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(seg, 3)), new THREE.LineBasicMaterial({ color: '#b8c4ee', transparent: true, opacity: .45, depthWrite: false }))
  flakes.frustumCulled = streaks.frustumCulled = false; scene.add(flakes, streaks)

  // light
  const sun = new THREE.DirectionalLight('#fff0d8', 0); sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: .5, far: 16 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02
  sun.target.position.set(0, 0, .6); scene.add(sun, sun.target)
  const hemi = new THREE.HemisphereLight('#9fc8f0', '#e0703a', .6); scene.add(hemi)
  const fill = new THREE.AmbientLight('#5a4fa0', .5); scene.add(fill)   // never pitch black: the paper glows a little

  let flash = 0, nextFlash = 3, hourNow = forcedHour ?? budapestHour(), hourT = 0, state = {}
  const tmp = new THREE.Color()
  function update(dt, t) {
    if ((hourT += dt) > 10 && forcedHour === null) { hourT = 0; hourNow = budapestHour(); doy = dayOfYear(new Date()) }
    const L = look(w), S = sunAt(hourNow, w.rise, w.set, doy), e = S.elev
    const dusk = sstep(-14, 2, e), day = sstep(-2, 14, e)
    const zen = tmp.copy(SKY.night[0]).lerp(SKY.dusk[0], dusk).lerp(SKY.day[0], day).clone(), hor = SKY.night[1].clone().lerp(SKY.dusk[1], dusk).lerp(SKY.day[1], day)
    const grey = C(day > .5 ? '#8f9cc8' : '#262a5c'), o = L.cloud * .8 + L.storm * .2
    zen.lerp(grey.clone().multiplyScalar(L.storm ? .45 : 1), o * .8); hor.lerp(grey, o * .7)
    U.zen.value.copy(zen); U.hor.value.copy(hor)
    U.sunDir.value.copy(S.day ? S.dir : S.dir.clone().negate()); U.moonDir.value.copy(S.day ? S.dir.clone().negate() : S.dir)
    U.sunVis.value = day; U.moonVis.value = 1 - dusk * .9; U.stars.value = 1 - dusk
    U.cloud.value = L.cloud
    // clouds: dark violet at night, glowing orange round sunset, warm cream by day; storms grey them
    U.cloudCol.value.set('#3a3880').lerp(C('#ff8a3a'), dusk * (1 - day * .85)).lerp(C('#fff2dc'), day * .85).lerp(C('#57557a'), L.storm * .8).lerp(C('#c9cad8'), L.cloud > .9 && day > .5 ? .5 : 0)
    U.fog.value = L.fog * .85; U.fogCol.value.set(day > .5 ? '#9aa6c4' : '#2a2c5a')
    U.time.value = t; U.wind.value = L.wind
    // lightning: a flash, sometimes a second one right after
    if (L.storm) { if ((nextFlash -= dt) < 0) { flash = 1; nextFlash = Math.random() < .3 ? .18 : 3 + Math.random() * 7 } }
    flash = Math.max(0, flash - dt * 6); U.flash.value = G.flash.value = flash
    G.rain.value = L.rain; G.snow.value = L.snow; G.time.value = t; G.lit.value = .35 + .65 * Math.max(day, .2)
    // falling stuff
    flakes.visible = L.snow > 0; streaks.visible = L.rain > 0
    const gust = L.wind * .02
    for (let i = 0; i < N; i++) {
      const k = i * 3
      if (flakes.visible) { fall[k] += Math.sin(t * 1.3 + i) * .15 * dt + gust * .3 * dt; fall[k + 1] -= .5 * dt }
      else if (streaks.visible) { fall[k] += gust * dt; fall[k + 1] -= 6 * dt }
      if (fall[k + 1] < roofY(fall[k]) + .03) spawn(i, false)
      if (streaks.visible) { const j = i * 6; seg[j] = fall[k]; seg[j + 1] = fall[k + 1]; seg[j + 2] = fall[k + 2]; seg[j + 3] = fall[k] - gust * .03; seg[j + 4] = fall[k + 1] + .16; seg[j + 5] = fall[k + 2] }
    }
    flakes.geometry.attributes.position.needsUpdate = true; streaks.geometry.attributes.position.needsUpdate = true
    // sun or moon through the roof
    const shine = S.day ? sstep(0, 12, e) * 2.6 * (1 - .8 * L.cloud) * (1 - .7 * L.fog) : .45 * (1 - .85 * L.cloud) * (1 - .7 * L.fog)
    sun.color.set(S.day ? '#fff0d8' : '#9fb0ff').lerp(C('#ffb070'), S.day ? 1 - sstep(4, 20, e) : 0)
    sun.intensity = shine + flash * 3; sun.position.copy(S.dir).multiplyScalar(8).add(sun.target.position)
    hemi.color.copy(hor).lerp(C('#ffffff'), .3); hemi.intensity = .25 + .9 * day * (1 - .3 * L.cloud) + flash * 2.5
    const dark = 1 - sstep(-4, 10, e) * (1 - .5 * L.cloud * L.storm)
    for (const l of room.lamps) { l.light.intensity = dark * 2.4; l.bulb.material.color.set(dark > .3 ? '#fff1c4' : '#9a8f78') }
    state = { sky: L.sky, hour: +hourNow.toFixed(2), elev: +e.toFixed(1), source: w.source, temp: w.temp, sun: S.day && shine > .8 ? S.dir.toArray() : null }   // sun: direction to a sun bright enough to lie in
  }
  return { update, state: () => state }
}
