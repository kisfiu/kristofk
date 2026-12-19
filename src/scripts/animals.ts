import { announce, dragged } from "./desktop";

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);

// ---------- the wallpaper's animals talk: click a cow, a sheep or a stork for a fact about Kristóf (the bridge tells its legend) ----------
const sayings: Record<"cow" | "sheep" | "black" | "stork" | "bridge", string[]> = {
  cow: [
    "Mooo! Kristóf moved 18 teams and about 50 services from Jenkins to GitLab CI.",
    "Mooo! With his setup scripts, a new developer laptop is ready to work in about 30 minutes.",
    "Mooo! He replaced a 10-year-old wiki with GitBook and keeps hundreds of repositories in sync with it.",
    "Mooo! At IBM he kept 3000+ Linux servers patched and compliant.",
    "Mooo! He ran a 600-server high-availability environment. Steadier than a grey cattle herd.",
    "Mooo! He's building a Playwright + TypeScript test framework for every developer at TOPdesk.",
  ],
  sheep: [
    "Baa! He interviewed 18 developer teams about what slows them down, and turned it into backlog work and two OKRs.",
    "Baa! In 2022/23 he was the youngest Rotary club president in Hungary's history.",
    "Baa! He co-founded the Invisible School: 400+ children tutored, 80 volunteers today.",
    "Baa! He mentors new engineers. Baa-sically a shepherd.",
    "Baa! Seven years in infrastructure and platform engineering, from IBM to TOPdesk.",
  ],
  black: [
    "Baa! The black sheep's secret: he renovates his own flat, from the bricks up.",
    "Baa! Every flock needs a black sheep, and every team needs someone who asks how the developers feel.",
  ],
  stork: [
    "Klepp-klepp! We fly to Africa every autumn. Kristóf keeps up: 37 countries visited so far.",
    "Klepp-klepp! He flew south once too: an Erasmus semester in Santarém, Portugal.",
    "Klepp-klepp! Storks deliver babies. Kristóf delivers pipelines, setup scripts and docs to developers.",
    "Klepp-klepp! We come back to the same nest every spring. He keeps coming back to the Invisible School since 2016.",
  ],
  bridge: [
    "Legend says the bridge's ninth hole is the sun. On a clear day it shines right through the middle arch.",
    "Count the arches: nine, all stone. The sun is a bonus.",
  ],
};
const said = { cow: 0, sheep: 0, black: 0, stork: 0, bridge: 0 };
const talk = Object.assign(document.createElement("p"), { className: "animal-talk", hidden: true });
$(".desktop")!.append(talk);
let talkTimer = 0;
const hideTalk = () => {
  clearTimeout(talkTimer);
  talk.hidden = true;
};
// any press anywhere (or Esc) dismisses the bubble; a press on another animal then shows its new fact on click
document.addEventListener("pointerdown", hideTalk, true);
document.addEventListener("keydown", (e) => e.key === "Escape" && hideTalk());

document.addEventListener("click", (e) => {
  const t = e.target as Element;
  if (dragged || !(t.matches(".desktop, .desktop > .icons") || t === document.body)) return;
  // the wallpaper sits under the desktop, so look through it for an animal at the click point
  const animal = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.matches(".animal"));
  if (!animal) return;
  const kind = (["black", "cow", "stork", "bridge"] as const).find((k) => animal.classList.contains(k)) ?? "sheep";
  const lines = sayings[kind];
  talk.textContent = lines[said[kind]++ % lines.length];
  talk.hidden = false;
  const r = talk.getBoundingClientRect();
  talk.style.left = `${Math.min(Math.max(e.clientX - r.width / 2, 8), innerWidth - r.width - 8)}px`;
  talk.style.top = `${Math.max(e.clientY - r.height - 24, 8)}px`;
  announce(talk.textContent);
  clearTimeout(talkTimer);
  talkTimer = window.setTimeout(hideTalk, 7_000);
});
