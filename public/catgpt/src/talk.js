// The cat answers what you type. No AI: word count, punctuation, language and a few key words set the shape, dice do the rest.
// reply(text, catState, rng) → { text, mood, action, target?, delay? }. catState: { asleep, hungry, annoyed, tired }. rng: () => [0, 1), seeded in tests.
// action (for brain.hear): 'food' | 'hiss' | 'come' | 'purr' | 'ignore' | 'keyboard' | 'wake' | null, and the ones commands.js knows (away, push, goto, sit, ...).
// A command ("come here", "lökd le a bögrét") makes the cat obey by dice: it ignores you more when asleep, annoyed or tired, puts hungry before anything,
// sometimes obeys after a pause (delay, seconds) and sometimes does the opposite.
import { match, noun, COMMANDS } from './commands.js'

const HU_LETTERS = /[őű]/i   // only letters no other language uses: "café" or "über" are not Hungarian
const HU_WORDS = new Set(['szia', 'szevasz', 'helló', 'cica', 'cicus', 'cicám', 'cicc', 'macska', 'cicuska', 'mizu', 'hogy', 'vagy', 'igen', 'nem',
  'mit', 'mi', 'miért', 'hol', 'vagyok', 'te', 'én', 'és', 'kaja', 'enni', 'jó', 'szép', 'okos', 'ügyes', 'köszi', 'kérsz', 'szeretlek', 'jóéjt'])
const KEYS = [   // first match wins: [mood, action, star, word test]
  ['angry', 'hiss', '*hisses and puffs up*', /^(vet|vets|bath|bathtime|shower|wash|doctor|állatorvos|orvos|dokihoz|fürdés|fürdeni|fürdő|fürdetés|fürdünk)$/],
  ['excited', 'food', '*runs to the bowl*', /^(food|eat|eating|hungry|dinner|breakfast|lunch|treat|treats|tuna|fish|snack|kaja|kaját|kajcsi|enni|eszel|eszünk|étel|éhes|vacsora|reggeli|ebéd|hal|halat|tonhal|nasi|jutalomfalat)$/],
  ['curious', 'come', '*trots over to the desk*', /^(ps(ps)+s?|cic+|cicc+|cicus|kittykitty|here|come|gyere)$/],
  ['happy', 'purr', '*purrs*', /^(good|cute|pretty|love|sweet|clever|beautiful|best|nice|smart|ügyes|cuki|szép|szeretlek|okos|aranyos|drága|imádlak|édes)$/],
]
const SOUNDS = { en: ['meow', 'mrrp', 'mrow', 'prrrt', 'purr'], hu: ['miau', 'nyau', 'mrrr', 'dorrr'] }
const ASIDES = [['*pushes the mug off the desk*', 'push mug'], ['*blinks slowly*', null], ['*stares at the wall*', null], ['*licks a paw*', null], ['*rolls over*', null]]

const pick = (a, rng) => a[Math.floor(rng() * a.length)]
const STAYS = new Set(['sleep', 'bed', 'lie', 'quiet'])   // what a sleeping cat already does
const LATE = [['*blinks slowly, then*', '*lassan pislog, aztán*'], ['*finishes its wash first, then*', '*előbb befejezi a mosakodást, aztán*'], ['*stares at you for a while, then*', '*sokáig bámul, aztán*']]
const DEAF = [['*pretends not to hear*', '*úgy tesz, mintha nem hallaná*'], ['*looks at you. does not move*', '*rád néz. meg se mozdul*'], ['*turns its back*', '*hátat fordít*']]

// obey, obey late, do the opposite, or ignore: by dice, tilted by how the cat feels
function decide(cmd, cat, loud, rng) {
  const p = cmd.p * (cat.annoyed ? .35 : 1) * (cat.tired && cmd.act ? .5 : 1) * (loud ? .75 : 1)
  if (rng() < p) return rng() < .2 ? { how: 'late', cmd, delay: 3 + rng() * 4 } : { how: 'obey', cmd }
  const opp = COMMANDS.find(c => c.id === cmd.opp)
  if (opp && rng() < (cmd.oppChance ?? .3)) return { how: 'opposite', cmd: opp }
  return { how: 'ignore', cmd: null }
}

export function reply(text, cat = {}, rng = Math.random) {
  const words = text.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean)
  const letters = text.replace(/[^\p{L}]/gu, '')
  const loud = text.includes('!') || (letters.length >= 3 && letters === letters.toUpperCase() && letters !== letters.toLowerCase())
  const asks = text.trim().endsWith('?')
  const hit = match(text), cmd = hit?.cmd
  const lang = HU_LETTERS.test(text) || words.some(w => HU_WORDS.has(w)) || hit?.lang === 'hu' ? 'hu' : 'en'
  const key = cmd ? null : KEYS.find(k => words.some(w => k[3].test(w)))

  if (cat.asleep && cmd && STAYS.has(cmd.id)) return { text: '… zzz', mood: 'sleepy', action: null }
  if (cat.asleep && !(cmd && rng() < .15)) return { text: '… mrrh?', mood: 'sleepy', action: 'wake' }   // a command now and then gets through the sleep
  if (rng() < .08) return { text: '… *walks away*', mood: 'aloof', action: 'ignore' }
  if (rng() < .05) return { text: Array.from({ length: 6 + Math.floor(rng() * 8) }, () => pick('ghjkkkl;;fdsa', rng)).join(''), mood: 'playful', action: 'keyboard' }
  if (cat.hungry && (cmd ? !['food', 'drink'].includes(cmd.action) : key?.[1] !== 'food')) return { text: lang === 'hu' ? 'MIAU. MIAU. *néz a tálra*' : 'MEOW. MEOW. *stares at the bowl*', mood: 'demanding', action: 'food' }

  const d = cmd && decide(cmd, cat, loud, rng)   // before the sounds, so the dice order is: asleep, walk away, keyboard, obey, late/opposite
  const n = Math.min(40, Math.max(1, Math.round(Math.max(1, words.length) * (.4 + rng() * .8) + 1)))
  const out = Array.from({ length: n }, () => {
    const s = pick(SOUNDS[lang], rng)
    return rng() < .2 ? s.replace(/[aeiou]/g, v => v.repeat(2 + Math.floor(rng() * 3))) : s   // long vowels by dice: meeeooow
  })
  if (asks) out[n - 1] = lang === 'hu' ? 'miau?' : 'mrow?'
  let say = out.join(' ')
  if (loud) say = say.toUpperCase().replace(/\?$/, '?!') + (asks ? '' : '!')
  let mood = loud ? 'startled' : asks ? 'curious' : 'chatty', action = null
  if (cmd) {
    const L = lang === 'hu' ? 1 : 0, o = d.cmd
    const what = hit.target ? noun(hit.target, lang) : lang === 'hu' ? 'a legközelebbi holmi' : 'nearest thing'
    const star = o ? o.star[L].replace('$', what) : pick(DEAF, rng)[L]
    const quiet = o?.id === 'quiet'
    say = (d.how === 'late' ? pick(LATE, rng)[L] + ' ' : '') + star + (quiet ? ' …' : ' ' + say)
    return { text: say, mood: o ? o.mood : 'aloof', action: o ? o.action : rng() < .5 ? 'ignore' : null, ...(o && hit.target && o === cmd ? { target: hit.target } : {}), ...(d.how === 'late' ? { delay: d.delay } : {}) }
  }
  if (key) { [mood, action] = key; say = key[2] + ' ' + say }   // stars first, so a question still ends on its "?"
  else if (rng() < .12) { const [star, a] = pick(ASIDES, rng); say = star + ' ' + say; action = a }
  return { text: say, mood, action }
}
