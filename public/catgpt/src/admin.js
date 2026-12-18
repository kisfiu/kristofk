// ?admin: the command centre, for testing. Every command obeyed at once (no dice), the cat's own plans on demand, raw moves with
// the brain switched off, the clock (pause, slow motion, fast, single steps), weather and hour, needs, bowls, tidy-up and a live readout.
import * as THREE from '../vendor/three.module.js'
import { COMMANDS, match } from './commands.js'
import { NEEDS, keepOn } from './brain.js'
import { POSES } from './moves.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const YOU = V(.38, 1.5, 3.6)   // where the person stands, as in brain.js
const PLACED = new Set(['goto', 'down']), THINGY = new Set(['push', 'chase'])
const FLOOR_PLANS = ['wander', 'rest', 'sleep', 'sun', 'radiator', 'window', 'hide', 'eat', 'drink', 'zoomies', 'bat', 'table', 'up', 'come']   // brain.js scores()
const HIGH_PLANS = ['swat', 'rest', 'sleep', 'watch', 'down', 'table', 'hop']   // brain.js, up on furniture
const MOOD = { ears: [-1.5, 1], lid: [0, 1], jaw: [0, .6], headPitch: [-1, 1], headYaw: [-1, 1], neckLift: [-1, .5] }
const SKY = ['live', 'clear', 'partly', 'cloudy', 'fog', 'rain', 'snow', 'storm']

const CSS = `
#admin { position: fixed; left: 10px; top: 34px; width: 310px; max-height: calc(100% - 44px); overflow: auto; box-sizing: border-box; padding: 6px 10px 10px;
  border-radius: 10px; border: 1px solid #ffffff30; background: #221d2cf0; font-size: 12px; z-index: 5 }
#admin > summary { font-weight: 600; cursor: pointer; padding: 2px 0 }
#admin details details { margin-top: 6px; border-top: 1px solid #ffffff20; padding-top: 4px }
#admin details details summary { cursor: pointer; opacity: .85 }
#admin button { font: inherit; margin: 2px; padding: 3px 7px; border-radius: 12px; border: 1px solid #ffffff30; background: #3a3346; color: inherit; cursor: pointer }
#admin button:hover { background: #4d4560 } #admin button.on { background: #7a5a20; border-color: #f0b860 }
#admin select, #admin input[type=text] { font: inherit; background: #15111c; color: inherit; border: 1px solid #ffffff30; border-radius: 6px; padding: 2px 4px }
#admin label { display: flex; align-items: center; gap: 6px; margin: 2px 0 } #admin label span { width: 70px; flex: none } #admin input[type=range] { flex: 1; min-width: 0 }
#admin pre { margin: 4px 0; white-space: pre-wrap; font: 11px/1.35 monospace; color: #bfe8d0 }
#admin .row { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; margin: 3px 0 } #admin .hint { opacity: .6; margin: 2px 0 }
`

export function makeAdmin({ cat, brain, room, sky, ctl, tick } = window) {
  const st = cat.state, q = new URLSearchParams(location.search)
  let on = true, mood = {}
  const think = brain.update
  brain.update = dt => {   // brain off: the cat holds whatever the raw moves set, kept inside the room and on its surface
    if (on) return think(dt)
    if (!st.jump) keepOn(room.surfaceAt(st.x, st.z, st.y), st, .05)
    cat.mood(mood)
  }

  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style)
  const el = document.createElement('details'); el.id = 'admin'; el.open = true
  const opts = list => list.map(v => `<option>${v}</option>`).join('')
  const places = room.surfaces.filter(s => !['floor', 'tower step', 'keyboard'].includes(s.name)).map(s => s.name)
  const things = room.things.map(t => t.name)
  const btn = (run, label, extra = '') => `<button data-run="${run}" ${extra}>${label}</button>`
  el.innerHTML = `<summary>Admin</summary>
    <pre id="adm-read"></pre>
    <details open><summary>Order (always obeys)</summary>
      <form class="row" id="adm-order"><input type="text" id="adm-say" placeholder="jump on the shelf · lökd le a bögrét" style="flex:1"><button>Go</button></form>
      <div class="hint" id="adm-said"></div></details>
    <details open><summary>Commands (${COMMANDS.length + 1})</summary>
      <div class="row"><span>place</span><select id="adm-place">${opts(places)}</select><span>thing</span><select id="adm-thing">${opts(things)}</select></div>
      <div class="row">${COMMANDS.map(c => btn('cmd:' + c.id, c.id + (PLACED.has(c.id) ? ' ▸place' : THINGY.has(c.id) ? ' ▸thing' : ''), `title="${c.say}"`)).join('')}${btn('cmd:ignore', 'ignore')}</div></details>
    <details><summary>The cat's own plans</summary>
      <div class="hint">On the floor</div><div class="row">${FLOOR_PLANS.map(p => btn('plan:' + p, p)).join('')}${btn('force:rush', 'rush (gallop)')}</div>
      <div class="hint">Up on furniture</div><div class="row">${HIGH_PLANS.map(p => btn('plan:' + p, p)).join('')}</div></details>
    <details><summary>Raw moves (switch the brain off)</summary>
      <label><input type="checkbox" id="adm-brain" checked> Brain on</label>
      <div class="row">${Object.keys(POSES).map(p => btn('pose:' + p, p)).join('')}</div>
      <label><span>speed <b id="adm-v">0</b></span><input type="range" id="adm-speed" min="0" max="1.6" step=".05" value="0"></label>
      <label><span>turn</span><input type="range" id="adm-turn" min="-2" max="2" step=".1" value="0"></label>
      <div class="hint">walk to .65 m/s · trot to 1.05 · gallop above</div>
      <div class="row">${btn('move:stop', 'stop')}${btn('move:meow', 'meow')}${btn('move:yawn', 'yawn')}${btn('move:swatL', 'swat left')}${btn('move:swatR', 'swat right')}${btn('move:look', 'look at you')}${btn('move:free', 'look free')}${btn('move:eat', 'eat head')}${btn('move:drink', 'drink head')}</div>
      <div class="row">${btn('move:jump', 'jump to ▸place')}${btn('move:home', 'back to the floor')}</div>
      ${Object.entries(MOOD).map(([k, [a, b]]) => `<label><span>${k}</span><input type="range" data-mood="${k}" min="${a}" max="${b}" step=".05" value="0"></label>`).join('')}
      ${btn('move:calm', 'reset face')}</details>
    <details open><summary>Clock</summary>
      <div class="row">${[0, .1, .25, .5, 1, 2, 4, 8].map(s => btn('speed:' + s, s === 0 ? 'pause' : s + '×')).join('')}</div>
      <div class="row">${btn('step:0.0333', 'step 1 frame')}${btn('step:1', 'step 1 s')}${btn('step:10', 'skip 10 s')}${btn('step:60', 'skip 1 min')}</div></details>
    <details><summary>World</summary>
      <div class="row"><span>sky</span><select id="adm-sky">${opts(SKY)}</select><span>hour</span><input type="text" id="adm-hour" size="3" placeholder="live">
        <button type="button" id="adm-reload">apply (reloads)</button></div>
      <div class="row">${btn('room:tidy', 'tidy up')}${btn('room:food', 'fill food')}${btn('room:water', 'fill water')}${btn('room:empty', 'empty bowls')}${btn('room:pet', 'pet 3 s')}</div>
      <div class="hint">Needs (1 = urgent; energy and warmth: 1 = full)</div>
      ${NEEDS.map(k => `<label><span>${k}</span><input type="range" data-need="${k}" min="0" max="1" step=".01"></label>`).join('')}</details>`
  document.body.append(el)
  const $ = s => el.querySelector(s)
  $('#adm-sky').value = q.get('weather') ?? 'live'; $('#adm-hour').value = q.get('hour') ?? ''

  const brainOn = v => { on = v; $('#adm-brain').checked = v; if (!v) { cat.walk(0); $('#adm-speed').value = 0; $('#adm-turn').value = 0 } }
  const said = s => { $('#adm-said').textContent = s }
  const center = s => V((s.x0 + s.x1) / 2, s.y, (s.z0 + s.z1) / 2)
  const ahead = d => V(st.x + Math.sin(st.yaw) * d, st.y + .02, st.z + Math.cos(st.yaw) * d)
  const forward = () => V(Math.sin(st.yaw), 0, Math.cos(st.yaw))
  const jumpTo = P => {   // into or out of the box: high enough to clear its rim
    const box = room.surfaces.find(s => s.name === 'box'), inBox = Q => Q.x > box.x0 && Q.x < box.x1 && Q.z > box.z0 && Q.z < box.z1
    st.yaw = Math.atan2(P.x - st.x, P.z - st.z); cat.jump(P, () => {}, inBox(P) || inBox(st) ? box.rim + .12 : 0)
  }
  const step = secs => { for (let i = 0; i < Math.round(secs * 30); i++) tick(1 / 30, performance.now() / 1000 + i / 30) }
  const RUN = {
    cmd(id) {
      brainOn(true)
      const c = COMMANDS.find(c => c.id === id) ?? { action: id, mood: 'aloof' }
      const target = c.target ?? (PLACED.has(id) ? $('#adm-place').value : THINGY.has(id) ? $('#adm-thing').value : undefined)
      said(id + (target ? ' → ' + target : '') + ': ' + brain.hear({ action: c.action, target, mood: c.mood }))
    },
    plan(p) { brainOn(true); said('plan ' + p + ': ' + brain.plan(p)) },
    force(p) { brainOn(true); brain.force(p); said('forced ' + p) },
    pose(p) { brainOn(false); cat.feed(null); cat.set(p); said('pose ' + p) },
    move(m) {
      brainOn(false)
      if (m === 'stop') cat.walk(0)
      if (m === 'meow') cat.meow(2)
      if (m === 'yawn') cat.yawn()
      if (m === 'swatL' || m === 'swatR') cat.swat(ahead(.25), forward(), m === 'swatL' ? 'fL' : 'fR')
      if (m === 'look') cat.lookAt(YOU)
      if (m === 'free') cat.lookAt(null)
      if (m === 'eat' || m === 'drink') { cat.set('eat'); cat.feed(m) }
      if (m === 'jump') jumpTo(center(room.surfaces.find(s => s.name === $('#adm-place').value)))
      if (m === 'home') { const F = room.surfaces[0]; jumpTo(V(Math.min(F.x1 - .3, Math.max(F.x0 + .3, st.x + forward().x * .5)), 0, Math.min(1.2, Math.max(F.z0 + .3, st.z + forward().z * .5)))) }
      if (m === 'calm') { mood = {}; el.querySelectorAll('[data-mood]').forEach(r => { r.value = 0 }) }
      said(m)
    },
    speed(s) { ctl.speed = +s; el.querySelectorAll('[data-run^="speed:"]').forEach(b => b.classList.toggle('on', b.dataset.run === 'speed:' + s)) },
    step(s) { step(+s); said('stepped ' + s + ' s') },
    room(r) {
      if (r === 'tidy') room.reset()
      if (r === 'food' || r === 'water') room.fill(r)
      if (r === 'empty') { room.eat('food', 1); room.eat('water', 1) }
      if (r === 'pet') { brainOn(true); brain.pet(true); setTimeout(() => brain.pet(false), 3000) }
      said(r)
    },
  }
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-run]'); if (!b) return
    e.preventDefault(); const [k, v] = b.dataset.run.split(':'); RUN[k](v)
  })
  $('#adm-order').onsubmit = e => {
    e.preventDefault(); const text = $('#adm-say').value, hit = match(text)
    if (!hit) return said('no command in "' + text + '"')
    brainOn(true)
    said(hit.cmd.id + (hit.target ? ' → ' + hit.target : '') + ': ' + brain.hear({ action: hit.cmd.action, target: hit.target, mood: hit.cmd.mood }))
  }
  $('#adm-brain').onchange = e => brainOn(e.target.checked)
  const drive = () => { brainOn(false); const v = +$('#adm-speed').value; $('#adm-v').textContent = v.toFixed(2); cat.walk(v, +$('#adm-turn').value) }
  $('#adm-speed').oninput = drive; $('#adm-turn').oninput = drive
  el.querySelectorAll('[data-mood]').forEach(r => { r.oninput = () => { brainOn(false); mood = { ...mood, [r.dataset.mood]: +r.value } } })
  el.querySelectorAll('[data-need]').forEach(r => { r.oninput = () => { brain.needs[r.dataset.need] = +r.value } })
  $('#adm-reload').onclick = () => {
    const p = new URLSearchParams(location.search), w = $('#adm-sky').value, h = $('#adm-hour').value.trim()
    w === 'live' ? p.delete('weather') : p.set('weather', w); h === '' ? p.delete('hour') : p.set('hour', h)
    location.search = p.toString().replace(/admin=(&|$)/, 'admin$1')
  }
  RUN.speed(String(ctl.speed))

  const read = $('#adm-read'), f = n => n.toFixed(2)
  setInterval(() => {
    const s = room.surfaceAt(st.x, st.z, st.y), w = sky.state()
    read.textContent = `${on ? brain.doing() + ' · ' + brain.kind() : 'BRAIN OFF'}\npose ${st.pose} · on ${s.name}${st.jump ? ' · jumping' : ''} · ${f(st.v)} m/s\nx ${f(st.x)} y ${f(st.y)} z ${f(st.z)} yaw ${f(st.yaw)}\n${w.sky} ${f(w.hour ?? 0)}h · clock ${ctl.speed}×`
    el.querySelectorAll('[data-need]').forEach(r => { if (document.activeElement !== r) r.value = brain.needs[r.dataset.need] })
  }, 200)
  return { el, brainOn }
}
