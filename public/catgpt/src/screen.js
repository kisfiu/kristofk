// The old monitor on the desk shows the chat as a green phosphor screen; a real <input> takes the typing (so a phone keyboard works),
// the cat's answer types out letter by letter while its jaw moves, a hidden log reads it to screen readers, and every answer prints a paper note.
import * as THREE from '../vendor/three.module.js'
import { reply } from './talk.js'
import { isHelp, HELP } from './commands.js'

const W = 512, H = 390, LINE = 36, COLS = 25, ROWS = 7, CPS = 26, NOTES = 12
const wrap = s => { const out = []; let line = ''
  for (const w of s.split(' ')) { if ((line + ' ' + w).trim().length > COLS && line) { out.push(line); line = '' } line = (line + ' ' + w).trim(); while (line.length > COLS) { out.push(line.slice(0, COLS)); line = line.slice(COLS) } }
  out.push(line); return out }

// state(): { asleep, hungry, annoyed, tired } for talk.js; hear({ mood, action, target, delay }): the cat reacts. Typing "help" / "segítség" prints the commands on a paper note.
export function makeScreen(room, cat, state, hear) {
  const mesh = room.monitor.children.find(o => o.isMesh && o.material.isMeshBasicMaterial)   // room.js's placeholder screen; missing: chat still works, just not on the monitor
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
  if (mesh) { mesh.material.map.dispose(); mesh.material.map = tex; mesh.material.needsUpdate = true } else console.warn('catGPT: no monitor screen mesh found')

  const form = document.getElementById('talk'), input = document.getElementById('say'), last = document.getElementById('last')
  const log = document.getElementById('log'), notes = document.getElementById('notes')
  const lines = [{ who: 'cat', text: 'catGPT ready. type to talk.', shown: 99 }]
  let typing = null, blink = 0, dirty = true, pawLine = null

  form.addEventListener('submit', e => {
    e.preventDefault()
    const said = input.value.trim(); input.value = ''; dirty = true
    if (!said) return
    if (typing) finish()
    const r = isHelp(said) ? { text: 'prrt. *prints a paper*', mood: 'chatty', action: null, paper: HELP.join('\n') } : reply(said, state())
    lines.push({ who: 'you', text: said, shown: Infinity })
    say(`You: ${said}`)
    typing = { ...r, who: 'cat', shown: 0, wait: r.mood === 'sleepy' ? 2.2 : .5, started: false }   // asleep: answers late
    lines.push(typing)
  })
  input.addEventListener('input', () => { dirty = true; cat.state.ear = [Math.random() - .5, Math.random() - .5]; cat.state.nextEar = 1.5 })   // ears turn to the keys
  // typing anywhere talks to the cat; a click on the room gives the input its focus back
  addEventListener('keydown', e => { if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input, button, textarea')) input.focus() })
  document.getElementById('c').addEventListener('pointerup', e => { if (e.pointerType === 'mouse') input.focus({ preventScroll: true }) })   // not on touch: the phone keyboard would pop up on every tap

  // the Commands button opens the same list that "help" prints (Esc or a click elsewhere closes it)
  const btn = document.getElementById('cmds'), panel = document.getElementById('cmdlist')
  const [title, ...rest] = HELP, tail = rest.pop()
  panel.replaceChildren(Object.assign(document.createElement('h2'), { textContent: title }), document.createElement('ul'), Object.assign(document.createElement('p'), { textContent: tail }))
  panel.querySelector('ul').append(...rest.map(l => Object.assign(document.createElement('li'), { textContent: l })))
  const toggle = open => { panel.hidden = !open; btn.setAttribute('aria-expanded', open) }
  btn.addEventListener('click', () => toggle(panel.hidden))
  addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false) })
  addEventListener('pointerdown', e => { if (!panel.hidden && !e.target.closest('#cmdlist, #cmds')) toggle(false) })

  function say(s) { const p = document.createElement('p'); p.textContent = s; log.append(p); while (log.children.length > 20) log.firstChild.remove() }
  function start() {
    typing.started = true
    cat.meow(Math.min(4, Math.max(1, Math.round(typing.text.split(' ').length / 2))))
    hear?.({ mood: typing.mood, action: typing.action, target: typing.target, delay: typing.delay })
    say(`Cat: ${typing.text}`)
    if (typing.paper) say(HELP.join('. '))
  }
  function finish() {
    if (!typing.started) start()
    typing.shown = typing.text.length
    const note = document.createElement('div'); note.className = 'paper'; note.textContent = typing.paper ?? typing.text
    if (typing.paper) note.style.cssText += 'white-space:pre-line;font-size:11px;line-height:1.25'
    note.style.rotate = `${(Math.random() - .5) * 7}deg`
    notes.prepend(note)
    room.printNote?.(typing.paper ? HELP[0] : typing.text)   // and a paper one on the desk, for the cat
    const live = notes.querySelectorAll('.paper:not(.fade)')
    if (live.length > NOTES) { const old = live[live.length - 1]; old.classList.add('fade'); setTimeout(() => old.remove(), 1200) }
    typing = null; dirty = true
  }

  function draw() {
    const glow = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * .7)
    glow.addColorStop(0, '#0f3a30'); glow.addColorStop(1, '#03110e')
    g.fillStyle = glow; g.fillRect(0, 0, W, H)
    g.fillStyle = '#7ef0b8'; g.fillRect(0, 0, W, 40)
    g.font = 'bold 26px monospace'; g.textBaseline = 'middle'
    g.fillStyle = '#062019'; g.fillText('catGPT', 16, 21); g.fillText(typing && !typing.started ? '…' : '=^.^=', W - 100, 21)
    const rows = []
    for (const l of lines.slice(-12)) for (const [i, w] of wrap(l.text.slice(0, l.shown)).entries()) rows.push([l.who, (i ? '  ' : l.who === 'you' ? '> ' : '  ') + w])
    const shown = rows.slice(-ROWS)
    g.font = 'bold 29px monospace'
    shown.forEach(([who, s], i) => { g.fillStyle = who === 'you' ? '#bfffe0' : '#5fd89c'; g.fillText(s, 16, 66 + i * LINE) })
    // the prompt line at the bottom, with what is being typed and a block cursor
    const y = H - 30, typed = ('> ' + input.value).slice(-COLS + 1)
    g.fillStyle = '#9dffcf'; g.fillText(typed, 16, y)
    if (blink % 1 < .55) g.fillRect(16 + g.measureText(typed).width + 2, y - 14, 16, 28)
    g.fillStyle = 'rgba(0,0,0,.28)'; for (let sy = 0; sy < H; sy += 3) g.fillRect(0, sy, W, 1)   // scanlines
    tex.needsUpdate = true
  }

  return {
    // the cat on the keyboard: a letter at a time on its own line of the screen; null ends the line (and tells the screen reader)
    paws(ch) {
      if (ch === null) { if (pawLine) say(`Cat typed: ${pawLine.text}`); pawLine = null; return }
      if (!pawLine || lines.at(-1) !== pawLine) lines.push(pawLine = { who: 'cat', text: '', shown: Infinity })
      pawLine.text += ch; dirty = true
    },
    update(dt) {
      const was = blink % 1 < .55
      blink += dt
      if (typing) {
        if ((typing.wait -= dt) <= 0) {
          if (!typing.started) start()
          typing.shown = Math.min(typing.text.length, typing.shown + dt * CPS)
          last.textContent = typing.text.slice(0, typing.shown)
          if (typing.shown >= typing.text.length) finish()
          dirty = true
        }
      }
      if (dirty || was !== (blink % 1 < .55)) { draw(); dirty = false }
    },
  }
}
