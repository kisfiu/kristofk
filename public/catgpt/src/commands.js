// Things you can tell the cat, in English and Hungarian, matched loosely: any word order, extra words, accents optional, one typo.
// match(text) → { cmd, target, lang } | null. The dice (does it obey? slowly? the opposite?) live in talk.js, the plans in brain.js.
//
// A phrase is words separated by spaces; all of them must appear. A word is alternatives joined by |; `stem*` also takes longer forms
// (Hungarian glues endings on: ablak* = ablakhoz, ablakba), `~regex` is a regular expression, @place / @thing stand for the nouns below.
// The phrase with the most words wins, ties go to the earlier command. Phrases are written without accents (input and phrases are folded).
// Each command: id, say (the help line), action + target (for brain.hear), mood, p (how often an agreeable cat obeys), act (tiring: a tired cat
// obeys less), opp (what it does instead, now and then), star [en, hu] (what it does; $ = the place or thing).

const PLACES = { table: 'desk|table|asztal*|iroasztal*', shelf: 'shelf|shelves|bookshelf|polc*', bed: 'bed|agy|agyra|agyba|agyon|agyam*', 'window seat': 'window|windowsill|ablak*',
  'cat tree': 'tree|cattree|tower|cattower|macskafa*|karmolofa*|torony*|macskatorony*', 'fish tank': 'tank|aquarium|fishtank|akvarium*', box: 'box|carton|doboz*' }
const THINGS = { mug: 'mug|cup|borge*|bogre*|csesze*', pens: 'pen|pens|pencil*|toll|tollat|tollak*|ceruza*', book: 'book|konyv*', 'paper note': 'note|paper|jegyzet*|papir*|cetli*',
  'yarn ball': 'yarn|wool|ball|fonal*|gombolyag*|labda*', 'toy mouse': 'mouse|mice|eger*' }   // "mouse" means the toy for chasing, the computer mouse for throwing (see match)
const NOUN = [{ table: 'desk', 'window seat': 'window', 'cat tree': 'cat tower', 'fish tank': 'fish tank', mug: 'mug', pens: 'pens', book: 'book', 'paper note': 'paper note', 'computer mouse': 'computer mouse', 'yarn ball': 'yarn', 'toy mouse': 'toy mouse', bed: 'bed', shelf: 'shelf', box: 'box' },
  { table: 'asztal', 'window seat': 'ablak', 'cat tree': 'macskafa', 'fish tank': 'akvárium', mug: 'bögre', pens: 'tollak', book: 'könyv', 'paper note': 'cetli', 'computer mouse': 'egér', 'yarn ball': 'fonal', 'toy mouse': 'játékegér', bed: 'ágy', shelf: 'polc', box: 'doboz' }]
export const noun = (target, lang) => NOUN[lang === 'hu' ? 1 : 0][target] ?? (lang === 'hu' ? 'valami' : 'something')
const SKIP = new Set(['a', 'az', 'the', 'to', 'at', 'on', 'in', 'it', 'me', 'my', 'please', 'pls', 'now', 'kitty', 'cat', 'kitten', 'cica', 'cicam', 'cicus', 'cicuska', 'macska', 'hey', 'hi', 'ok', 'okay',
  'you', 'can', 'could', 'would', 'will', 'let', 'lets', 'just', 'go', 'egy', 'te', 'kerlek', 'legyszi', 'na', 'es', 'and', 'then', 'or', 'your', 'ide', 'itt', 'here', 'there', 'oda', 'ott', 'of', 'with', 'for', 'some', 'something', 'up', 'out', 'ra', 'mar', 'is'])
const SUBJECT = new Set(['i', 'we', 'they', 'he', 'she', 'my', 'our', 'their', 'his', 'her', 'its', 'ill', 'ive', 'im', 'was', 'were', 'did', 'had', 'has', 'have', 'yesterday', 'tomorrow', 'because', 'when', 'while', 'if',
  'what', 'why', 'how', 'who', 'where', 'tegnap', 'holnap', 'mert', 'amikor', 'mikor', 'miert', 'hogyan', 'milyen', 'hol', 'ma', 'en', 'volt', 'lesz', 'van', 'nem', 'nincs', 'mi', 'ki'])   // "I like to play football" is a story, not an order
const NOT_FUZZY = new Set(['gyerek', 'sheep', 'plan', 'plane', 'bell', 'tall', 'wall', 'full', 'pull', 'bull', 'sing', 'ring', 'king', 'wing', 'thing', 'lake', 'make', 'cake', 'later', 'water', 'hunter'])   // real words one typo away from a command

export const COMMANDS = [
  { id: 'come', say: 'come here · gyere ide · pspsps', action: 'come', mood: 'curious', p: .85, opp: 'away', star: ['*trots over to the desk*', '*odatrappol az asztalhoz*'],
    en: ['come here', 'come to me', 'come over', 'come closer', 'come', '~^(ps){2,}s?$', '~^cic+u?s?$', 'here kitty'], hu: ['gyere ide', 'gyere', 'jojj ide', 'jojj', 'kozelebb', 'ide'] },
  { id: 'away', say: 'go away · menj innen', action: 'away', mood: 'aloof', p: .7, opp: 'come', oppChance: .5, star: ['*stalks off to the far corner*', '*elvonul a sarokba*'],
    en: ['go away', 'shoo', 'leave me alone', 'get lost', 'scram', 'back off', 'beat it'], hu: ['menj innen', 'menj el', 'menj arrebb', 'kopj le', 'hagyj beken', 'tunj el', 'hess'] },
  { id: 'play', say: 'play · játsszunk', action: 'play', mood: 'playful', p: .8, act: true, opp: 'ignore', star: ['*bounces off to play*', '*ugrándozva játszani kezd*'],
    en: ['play*', 'lets play', 'wanna play', 'play time'], hu: ['jatsszunk', 'jatssz', 'jatek', 'jatszunk', 'jatszani'] },
  { id: 'push', say: 'throw it off · lökd le (mug, pens, book, note, mouse)', action: 'push', mood: 'playful', p: .75, act: true, opp: 'ignore', star: ['*bats the $ off*', '*lelöki: $*'],
    en: ['throw off', 'throw down', 'push off', 'push down', 'knock off', 'knock over', 'knock down', 'swat', 'toss off', 'drop it', 'push it', 'knock it', 'throw it'], hu: ['lokd le', 'dobd le', 'told le', 'ejtsd le', 'csapd le', 'lokd', 'dobd'] },
  { id: 'sleep', say: 'go to sleep · aludj', action: 'sleep', mood: 'sleepy', p: .65, opp: 'zoomies', star: ['*curls up and goes to sleep*', '*összegömbölyödik és elalszik*'],
    en: ['sleep', 'go sleep', 'nap', 'take a nap', 'bedtime', 'night night', 'good night', 'sweet dreams'], hu: ['aludj', 'alud*', 'menj aludni', 'szunyalj', 'szundi*', 'jo ejt', 'jo ejszakat'] },
  { id: 'bed', say: 'go to bed · menj ágyba', action: 'sleep', target: 'bed', mood: 'sleepy', p: .6, star: ['*hops onto the bed and curls up*', '*felugrik az ágyra és összegömbölyödik*'],
    en: ['go to bed', 'go bed', 'sleep bed', 'nap bed', 'bed time'], hu: ['menj agyba', 'agyba', 'aludj agyon', 'aludj agyban', 'aludj agyra'] },
  { id: 'goto', say: 'jump on the desk / shelf / bed / cat tree / tank · sit in the box · go to the window', action: 'goto', mood: 'curious', p: .7, act: true, opp: 'ignore', star: ['*jumps onto the $*', '*felugrik: $*'],
    en: ['jump @place', 'climb @place', 'hop @place', 'get on @place', 'get in @place', 'go in @place', 'go to @place', 'go up @place', 'sit on @place', 'sit in @place', 'up @place', 'jump up', 'come to @place'], hu: ['ugorj @place', 'masz @place', 'mesz @place', 'menj @place', 'ulj @place', 'gyere fel @place', 'fel @place', 'bujj @place', 'gyere @place'] },
  { id: 'sit', say: 'sit · ülj · stay', action: 'sit', mood: 'curious', p: .75, star: ['*sits*', '*leül*'],
    en: ['sit', 'sit down', 'sit still', 'stay', 'stay there', 'stay put', 'sit here', 'stay here'], hu: ['ulj', 'ulj le', 'ulj ide', 'maradj', 'maradj ott', 'maradj itt', 'ne mozdulj', 'maradj nyugton'] },
  { id: 'lie', say: 'lie down · feküdj le', action: 'lie', mood: 'sleepy', p: .7, star: ['*lies down in a loaf*', '*lefekszik*'],
    en: ['lie down', 'lay down', 'loaf'], hu: ['fekudj', 'fekudj le', 'fekudj ide', 'lefekudni'] },
  { id: 'down', say: 'get off the table · szállj le', action: 'down', mood: 'grumpy', p: .6, opp: 'ignore', star: ['*jumps down*', '*leugrik*'],
    en: ['get off', 'get down', 'come down', 'jump down', 'climb down', 'hop down', 'get off @place', 'go down', 'down @place'], hu: ['szallj le', 'gyere le', 'ugorj le', 'menj le', 'le @place', 'szallj le @place', 'gyere le @place'] },
  { id: 'eat', say: 'eat · egyél', action: 'food', mood: 'excited', p: .95, star: ['*runs to the bowl*', '*a tálhoz szalad*'],
    en: ['eat*', 'dinner time', 'lunch time', 'breakfast time', 'time to eat', 'feed*', 'have a snack'], hu: ['egyel*', 'edd meg', 'kajalj', 'menj enni', 'enni', 'ebedido', 'vacsoraido'] },
  { id: 'drink', say: 'drink · igyál', action: 'drink', mood: 'curious', p: .85, star: ['*goes to the water bowl*', '*a vizes tálhoz megy*'],
    en: ['drink*', 'get a drink', 'have a drink', 'thirsty', 'drink water'], hu: ['igyal*', 'szomjas', 'menj inni', 'inni', 'igyal vizet'] },
  { id: 'groom', say: 'groom · mosakodj', action: 'groom', mood: 'chatty', p: .7, star: ['*washes a paw*', '*mosakodni kezd*'],
    en: ['groom*', 'wash yourself', 'clean yourself', 'lick your paw', 'lick yourself', 'wash up'], hu: ['mosakodj', 'tisztalkodj', 'nyald meg', 'nyalogasd magad', 'mosakodni'] },
  { id: 'stretch', say: 'stretch · nyújtózz', action: 'stretch', mood: 'chatty', p: .8, star: ['*stretches, bum in the air*', '*nyújtózkodik*'],
    en: ['stretch*', 'stretch out'], hu: ['nyujtozz*', 'nyujtozkodj', 'nyujtozni'] },
  { id: 'zoomies', say: 'zoomies · rohanj', action: 'zoomies', mood: 'excited', p: .6, act: true, opp: 'sit', star: ['*goes full zoomies*', '*száguldozni kezd*'],
    en: ['zoomies', 'zoomie', 'run around', 'run', 'sprint', 'go wild', 'go crazy'], hu: ['rohanj', 'fuss', 'szaguldj', 'szaguldozz', 'szaladj', 'rohangalj', 'futkossal'] },
  { id: 'look', say: 'look at me · nézz rám', action: 'look', mood: 'happy', p: .8, star: ['*looks at you and blinks slowly*', '*rád néz és lassan pislog*'],
    en: ['look at me', 'look here', 'watch me', 'eyes on me', 'pay attention'], hu: ['nezz ram', 'nezz ide', 'figyelj', 'figyelj ram'] },
  { id: 'keyboard', say: 'walk on the keyboard and type · gépelj', action: 'keyboard', mood: 'playful', p: .7, act: true, opp: 'ignore', star: ['*pads over to the keyboard*', '*a billentyűzethez somfordál*'],
    en: ['keyboard', 'come keyboard', 'go keyboard', 'type', 'type something', 'type for me', 'walk on keyboard', 'type keyboard', 'write something', 'write me something'], hu: ['billentyuzet*', 'gyere billentyuzet*', 'menj billentyuzet*', 'gepelj', 'gepelni', 'gepelj valamit', 'irj valamit', 'irj nekem valamit'] },
  { id: 'shelf', say: 'walk on the top of the shelf and knock things off · polc teteje', action: 'shelf', mood: 'playful', p: .65, act: true, opp: 'ignore', star: ['*climbs up to the top of the shelf*', '*felmászik a polc tetejére*'],
    en: ['top shelf', 'shelf top', 'walk shelf', 'shelf walk', 'knock shelf', 'top of shelf'], hu: ['polc teteje', 'polc tetejen', 'polc tetejere', 'jarkalj polc*', 'polcon jarkalj'] },
  { id: 'window', say: 'look out of the window · nézz ki az ablakon', action: 'window', mood: 'curious', p: .8, star: ['*jumps up to the window and stares at the sky*', '*felugrik az ablakhoz és az eget bámulja*'],
    en: ['look out window', 'look out', 'stare out', 'stare window', 'watch window', 'look window', 'watch sky', 'look sky', 'sky', 'watch birds', 'watch outside'], hu: ['nezz ki', 'nezz ki ablak*', 'nezz ablak*', 'bamulj ki', 'bamulj ablak*', 'nezd az eget', 'figyeld az eget'] },
  { id: 'tower', say: 'climb the cat tower · másszon a macskatoronyra', action: 'tower', mood: 'curious', p: .7, act: true, opp: 'ignore', star: ['*climbs the cat tower, level by level*', '*szintről szintre felmászik a macskatoronyra*'],
    en: ['climb tower', 'tower', 'cat tower', 'tower top', 'top tower', 'go up tower'], hu: ['torony', 'macskatorony', 'masz torony*', 'masz fel torony*', 'felmaszni torony*'] },
  { id: 'towerplay', say: 'play with the toy on the cat tower · játssz a macskafa játékával', action: 'towerplay', mood: 'playful', p: .75, act: true, opp: 'ignore', star: ['*bats the dangling toy on the cat tower*', '*ütögeti a lógó játékot a macskatornyon*'],
    en: ['play tower', 'play toy', 'bat toy', 'dangling toy', 'tower toy', 'toy tower', 'swing toy', 'play dangling'], hu: ['jatssz torony*', 'jatssz macskafa*', 'jatssz jatekkal', 'utogesd jatek*', 'logo jatek*'] },
  { id: 'chase', say: 'chase the yarn / mouse · kergesd a fonalat', action: 'chase', mood: 'playful', p: .75, act: true, opp: 'ignore', star: ['*pounces on the $*', '*lecsap: $*'],
    en: ['chase @thing', 'catch @thing', 'hunt @thing', 'play @thing', 'pounce @thing', 'bat @thing', 'chase', 'pounce'], hu: ['kergesd', 'kergesd @thing', 'fogd el @thing', 'vadaszd @thing', 'jatssz @thing', 'kapd el @thing'] },
  { id: 'scratch', say: 'scratch the post · kaparj', action: 'scratch', mood: 'playful', p: .7, act: true, opp: 'ignore', star: ['*scratches the cat tree*', '*kaparni kezd a macskafán*'],
    en: ['scratch*', 'sharpen claws', 'sharpen your claws'], hu: ['kaparj*', 'kaparo*', 'kaparni', 'kaparjal'] },
  { id: 'knead', say: 'knead the blanket · gyúrj', action: 'knead', mood: 'happy', p: .7, act: true, opp: 'ignore', star: ['*kneads the blanket*', '*gyúrja a takarót*'],
    en: ['knead*', 'make biscuits', 'make bread'], hu: ['gyurj*', 'gyurd*', 'gyurni', 'taposd a takarot'] },
  { id: 'quiet', say: 'be quiet · hallgass', action: 'quiet', mood: 'grumpy', p: .6, opp: 'meow', star: ['*goes very quiet*', '*elcsendesedik*'],
    en: ['quiet', 'be quiet', 'shush', 'shh', 'hush', 'shut up', 'silence', 'stop meowing', 'stop talking'], hu: ['hallgass', 'csend', 'csendet', 'pszt', 'maradj csendben', 'fogd be', 'ne nyavogj', 'elhallgass'] },
  { id: 'wake', say: 'wake up · ébredj', action: 'wake', mood: 'sleepy', p: .75, star: ['*opens one eye*', '*kinyitja az egyik szemét*'],
    en: ['wake up', 'wake', 'rise and shine', 'get up', 'wakey wakey'], hu: ['ebredj*', 'kelj fel', 'kelj', 'felkelni'] },
  { id: 'paw', say: 'high five · adj pacsit', action: 'paw', mood: 'happy', p: .6, opp: 'ignore', star: ['*holds up a paw*', '*felemeli a mancsát*'],
    en: ['high five', 'give paw', 'give me paw', 'shake paw', 'give me five'], hu: ['pacsi', 'pacsit', 'adj pacsit', 'adj mancsot', 'mancsot adj'] },
  { id: 'purr', say: 'purr · dorombolj', action: 'purr', mood: 'happy', p: .75, opp: 'ignore', star: ['*purrs*', '*dorombol*'],
    en: ['purr', 'purr*', 'cuddle', 'snuggle', 'be nice'], hu: ['dorombolj', 'dorombol*', 'bujj ide', 'bujj hozzam', 'kedveskedj'] },
  { id: 'hiss', say: 'hiss · sziszegj', action: 'hiss', mood: 'angry', p: .6, opp: 'purr', star: ['*hisses and puffs up*', '*szisszen és felborzolja a bundáját*'],
    en: ['hiss', 'growl', 'show your claws', 'be angry', 'be scary'], hu: ['sziszegj', 'szisszenj', 'morogj', 'mordulj', 'mutasd a karmod'] },
  { id: 'meow', say: 'say something · mondj valamit', action: 'meow', mood: 'chatty', p: .9, star: ['*meows at you*', '*rád nyávog*'],
    en: ['say something', 'speak', 'talk to me', 'say meow', 'say hi', 'sing', 'meow for me'], hu: ['mondj valamit', 'beszelj', 'szolj', 'nyavogj', 'nyavogj egyet', 'enekelj', 'miauzz'] },
]

const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const words = text => fold(text).split(/[^a-z]+/).filter(Boolean)
const FUZZY_MIN = 5   // longer words may lose or gain a letter, from 4 two letters may swap, from 7 one may be wrong

// one letter missing, added or two swapped (and, from 7 letters, one wrong)
function near(a, b) {
  if (a === b) return true
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false
  if (a.length === b.length) {
    let i = 0; while (a[i] === b[i]) i++
    if (a[i + 1] === b[i] && a[i] === b[i + 1] && a.slice(i + 2) === b.slice(i + 2)) return true
    return a.length >= 7 && a.slice(i + 1) === b.slice(i + 1)
  }
  if (Math.max(a.length, b.length) < FUZZY_MIN) return false
  const [s, l] = a.length < b.length ? [a, b] : [b, a]; let i = 0; while (s[i] === l[i]) i++
  return s.slice(i) === l.slice(i + 1)
}
function wordIs(alt, w) {
  if (alt[0] === '~') return new RegExp(alt.slice(1)).test(w)
  if (NOT_FUZZY.has(w)) return alt === w
  if (alt.endsWith('*')) { const stem = alt.slice(0, -1); return w.startsWith(stem) || (stem.length > FUZZY_MIN && [-1, 0, 1].some(d => near(w.slice(0, stem.length + d), stem))) }
  return near(alt, w)
}
const tokenIs = (tok, w) => tok.split('|').some(alt => wordIs(alt, w))
const nounOf = (lex, w) => Object.keys(lex).find(k => tokenIs(lex[k], w))
const nounIn = (lex, ws) => { for (const w of ws) { const k = nounOf(lex, w); if (k) return k } }

const PHRASES = COMMANDS.flatMap(cmd => ['en', 'hu'].flatMap(lang => cmd[lang].map(p => ({ cmd, lang, toks: fold(p).split(' ') }))))

const skip = w => SKIP.has(w) || [...SKIP].some(s => near(s, w))
const MAX_WORDS = 9
export function match(text) {
  const ws = words(text)
  if (!ws.length || ws.length > MAX_WORDS) return null
  if (SUBJECT.has(ws[0]) && !ws.some(w => w === 'you' || w === 'please' || w === 'lets' || w === 'te')) return null
  let best = null
  for (const { cmd, lang, toks } of PHRASES) {
    const used = new Set()
    if (!toks.every(tok => { const at = ws.findIndex((w, i) => !used.has(i) && (tok === '@place' ? nounOf(PLACES, w) : tok === '@thing' ? nounOf(THINGS, w) : tokenIs(tok, w))); if (at < 0) return false; used.add(at); return true })) continue
    const left = ws.filter((w, i) => !used.has(i) && !skip(w) && !nounOf(PLACES, w) && !nounOf(THINGS, w)).length
    if (left > (toks.length > 2 ? 2 : 1)) continue   // words nobody asked for: it was chatter
    const score = toks.length * 10 - left
    if (!best || score > best.score) best = { cmd, lang, score }
  }
  if (!best) return null
  const { cmd } = best
  let target = cmd.target
  if (!target && ['goto', 'down'].includes(cmd.id)) target = nounIn(PLACES, ws)
  if (!target && cmd.id === 'push') target = nounIn(THINGS, ws)?.replace('toy mouse', 'computer mouse')
  if (!target && cmd.id === 'chase') target = nounIn(THINGS, ws) ?? 'yarn ball'
  return { cmd, target, lang: best.lang }
}

export const isHelp = text => { const w = words(text); return w.length > 0 && w.length <= 2 && w.every(x => /^(help|commands?|segitseg\w*|parancs\w*|sugo)$/.test(x)) }   // only the help words themselves: 'what commands do you know' is chat
export const HELP = ['Things you can ask the cat (EN / HU):', ...COMMANDS.map(c => c.say), 'It is a cat. It may not listen.']
