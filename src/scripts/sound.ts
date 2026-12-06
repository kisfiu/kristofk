// Tiny Web Audio beeps for the games, no sound files. Off until the player turns it on; one switch for all games.
type Kind = "key" | "knock" | "thud" | "pop" | "scrape" | "ding" | "error" | "fanfare";
const NOTES: Record<Kind, [freq: number, ms: number, wave: OscillatorType][]> = {
  key: [[1200, 40, "square"]],
  knock: [[220, 50, "square"]],
  thud: [[90, 120, "triangle"]],
  pop: [[880, 40, "sine"]],
  scrape: [[140, 60, "sawtooth"]],
  ding: [
    [880, 90, "sine"],
    [1320, 140, "sine"],
  ],
  error: [
    [300, 120, "square"],
    [220, 180, "square"],
  ],
  fanfare: [
    [523, 120, "triangle"],
    [659, 120, "triangle"],
    [784, 120, "triangle"],
    [1047, 300, "triangle"],
  ],
};
const KEY = "kk-sound";

let on = false;
try {
  on = localStorage.getItem(KEY) === "on";
} catch {}
let ctx: AudioContext | null = null;
/** The one AudioContext for every game, made on the first sound. */
export const audio = () => (ctx ??= new AudioContext());

export const soundOn = () => on;

export function toggleSound() {
  on = !on;
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {}
  if (on) beep("ding");
  return on;
}

/** One note on the shared AudioContext, `at` seconds from now. It ignores the kk-sound switch: beep checks it, Pinball has its own. */
export function tone(freq: number, ms: number, wave: OscillatorType, at = 0, vol = 0.07) {
  const c = audio();
  const t = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = wave;
  o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + ms / 1000);
}

export function beep(kind: Kind) {
  if (!on) return;
  let at = 0;
  for (const [freq, ms, wave] of NOTES[kind]) {
    tone(freq, ms, wave, at, 0.08);
    at += ms / 1000;
  }
}
