// Draws the Mobile Version's phone OS into the RAZR's main screen canvas (352×440 = the real 176×220 at 2x),
// in a mid-2000s Motorola look: status bar, blue title bar, 3×3 icon menu, lists, soft key labels.
import { COLS, type Frame, type PhoneNode, softKeys } from "./razr-os";

const W = 352;
const H = 440;
const STATUS = 34;
const TITLE = 40;
const SOFT = 42;
const TOP = STATUS + TITLE;
const BODY = H - TOP - SOFT;
const FONT = 'Tahoma, Verdana, "DejaVu Sans", sans-serif';
const LINE = 26;
const PAD = 14;

// ---------- images: the desktop's own icon sprite and its current wallpaper ----------
const icons = new Map<string, HTMLImageElement>();
let wallpaper: HTMLImageElement | null = null;

/** Load every icon the menu uses from the page's SVG sprite. */
export function loadIcons(menu: PhoneNode[], onLoad: () => void) {
  const sprite = document.querySelector("svg.sprite");
  const names = new Set(
    menu.flatMap((n) => [n.icon, ...(n.items ?? []).map((c) => c.icon)]).filter(Boolean) as string[],
  );
  for (const name of sprite ? names : []) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 48 48">${sprite!.innerHTML}<use href="#i-${name}"/></svg>`;
    const img = new Image();
    img.onload = onLoad;
    img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    icons.set(name, img);
  }
}

/** Take the wallpaper the desktop shows right now: the Globe's country if one is set, else the weather's Hortobágy. */
export function loadWallpaper(onLoad: () => void) {
  const place = document.documentElement.hasAttribute("data-place");
  const wall = document.querySelector(place ? ".wallpaper" : ".wallpaper svg");
  const url = wall && /url\("?([^")]+)"?\)/.exec(getComputedStyle(wall).backgroundImage)?.[1];
  if (!url || wallpaper?.src === new URL(url, location.href).href) return;
  wallpaper = new Image();
  wallpaper.onload = onLoad;
  wallpaper.src = url;
}

const ready = (img: HTMLImageElement | null | undefined): img is HTMLImageElement =>
  !!img && img.complete && img.naturalWidth > 0;

// ---------- pieces ----------
function bar(ctx: CanvasRenderingContext2D, y: number, h: number, from: string, to: string) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  ctx.fillStyle = g;
  ctx.fillRect(0, y, W, h);
}

function statusBar(ctx: CanvasRenderingContext2D, now: Date, overlay: boolean) {
  if (!overlay) bar(ctx, 0, STATUS, "#2b2f36", "#0d0f13");
  ctx.fillStyle = "#fff";
  for (let i = 0; i < 5; i++) ctx.fillRect(10 + i * 7, 24 - i * 3.5, 5, 4 + i * 3.5); // signal
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.strokeRect(W - 46, 9, 32, 16); // battery
  ctx.fillRect(W - 14, 13, 3, 8);
  ctx.fillRect(W - 43, 12, 26, 10);
  if (!overlay) {
    ctx.font = `bold 18px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(now.toTimeString().slice(0, 5), W / 2, STATUS / 2 + 1);
  }
}

function titleBar(ctx: CanvasRenderingContext2D, text: string) {
  bar(ctx, STATUS, TITLE, "#3d7fd6", "#123f8f");
  ctx.fillStyle = "#fff";
  ctx.font = `bold 21px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, W / 2, STATUS + TITLE / 2 + 1, W - 20);
}

function softBar(ctx: CanvasRenderingContext2D, [left, right]: [string, string], menuKey: boolean) {
  bar(ctx, H - SOFT, SOFT, "#2b2f36", "#0d0f13");
  ctx.fillStyle = "#fff";
  ctx.font = `bold 19px ${FONT}`;
  ctx.textBaseline = "middle";
  const y = H - SOFT / 2 + 1;
  ctx.textAlign = "left";
  ctx.fillText(left, 10, y);
  ctx.textAlign = "right";
  ctx.fillText(right, W - 10, y);
  if (menuKey) for (let i = 0; i < 9; i++) ctx.fillRect(W / 2 - 9 + (i % 3) * 7, y - 9 + Math.floor(i / 3) * 7, 4, 4);
}

function highlight(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "#8cc4ff");
  g.addColorStop(1, "#2f6fd0");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
}

/** Split text into lines that fit `width`; "== Heading ==" lines are kept apart so they can be drawn bold. */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const out: { text: string; head: boolean }[] = [];
  for (const para of text.split("\n")) {
    const head = /^== .* ==$/.test(para);
    const words = (head ? para.slice(3, -3) : para).split(" ");
    ctx.font = `${head ? "bold " : ""}19px ${FONT}`;
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(next).width > width) {
        out.push({ text: line, head });
        line = w;
      } else line = next;
    }
    out.push({ text: line, head });
  }
  return out;
}

// ---------- screens ----------
function idleScreen(ctx: CanvasRenderingContext2D, now: Date) {
  if (ready(wallpaper)) {
    // cover: crop the wide desktop photo to the tall screen, keeping its middle (the bridge)
    const s = H / wallpaper.naturalHeight;
    ctx.drawImage(wallpaper, (W - wallpaper.naturalWidth * s) / 2, 0, wallpaper.naturalWidth * s, H);
  } else bar(ctx, 0, H, "#0b2a5c", "#3fa9e8");
  bar(ctx, 0, STATUS + 6, "rgba(0,0,0,.45)", "rgba(0,0,0,0)");
  statusBar(ctx, now, true);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,.7)";
  ctx.shadowBlur = 6;
  ctx.fillStyle = "#fff";
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillText("KK Mobile", W / 2, 66);
  ctx.font = `bold 76px ${FONT}`;
  ctx.fillText(now.toTimeString().slice(0, 5), W / 2, 170);
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillText(now.toDateString().slice(0, 10), W / 2, 204);
  ctx.shadowBlur = 0;
  softBar(ctx, softKeys({ screen: "idle" }), true);
}

function menuScreen(ctx: CanvasRenderingContext2D, menu: PhoneNode[], sel: number) {
  bar(ctx, TOP, BODY, "#f4f7fb", "#cfdbe9");
  titleBar(ctx, menu[sel]?.label ?? "Menu");
  const cw = W / COLS;
  const ch = BODY / Math.ceil(menu.length / COLS);
  menu.forEach((n, i) => {
    const x = (i % COLS) * cw;
    const y = TOP + Math.floor(i / COLS) * ch;
    if (i === sel) highlight(ctx, x + 8, y + 6, cw - 16, ch - 12);
    const img = icons.get(n.icon ?? "");
    const size = i === sel ? 76 : 64;
    if (ready(img)) ctx.drawImage(img, x + (cw - size) / 2, y + (ch - size) / 2, size, size);
    ctx.fillStyle = i === sel ? "#fff" : "#5a6878";
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(String(i + 1), x + 14, y + 10);
  });
  softBar(ctx, ["Select", "Back"], false);
}

function listScreen(ctx: CanvasRenderingContext2D, node: PhoneNode, sel: number, tones: boolean) {
  bar(ctx, TOP, BODY, "#ffffff", "#e6edf5");
  titleBar(ctx, node.label);
  const rowH = 46;
  const rows = Math.floor(BODY / rowH);
  const first = Math.max(0, Math.min(sel - rows + 1, (node.items?.length ?? 0) - rows));
  (node.items ?? []).slice(first, first + rows).forEach((c, k) => {
    const i = first + k;
    const y = TOP + k * rowH;
    if (i === sel) highlight(ctx, 4, y + 3, W - 8, rowH - 6);
    else {
      ctx.fillStyle = "#d4dde8";
      ctx.fillRect(10, y + rowH - 1, W - 20, 1);
    }
    const img = icons.get(c.icon ?? "");
    if (ready(img)) ctx.drawImage(img, 12, y + 7, 32, 32);
    ctx.fillStyle = i === sel ? "#fff" : "#1b2a3c";
    ctx.font = `${i === sel ? "bold " : ""}19px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const label = c.action === "tones" ? `${c.label}: ${tones ? "On" : "Off"}` : c.label;
    ctx.fillText(`${i + 1}. ${label}${c.href ? " ↗" : ""}`, img ? 54 : 14, y + rowH / 2 + 1, W - 70);
  });
  if (!node.items?.length) {
    ctx.fillStyle = "#5a6878";
    ctx.font = `19px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("(Empty)", W / 2, TOP + 40);
  }
  softBar(ctx, ["Select", "Back"], false);
}

/** Returns how far this page can scroll, in lines. */
function textScreen(ctx: CanvasRenderingContext2D, node: PhoneNode, scroll: number) {
  bar(ctx, TOP, BODY, "#ffffff", "#eef3f8");
  titleBar(ctx, node.label);
  const lines = wrapLines(ctx, node.text ?? "", W - PAD * 2 - 10);
  const perPage = Math.floor((BODY - 16) / LINE);
  const max = Math.max(0, lines.length - perPage);
  const from = Math.min(scroll, max);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  lines.slice(from, from + perPage).forEach((l, i) => {
    ctx.fillStyle = l.head ? "#123f8f" : "#1b2a3c";
    ctx.font = `${l.head ? "bold " : ""}19px ${FONT}`;
    ctx.fillText(l.text, PAD, TOP + 8 + i * LINE);
  });
  if (max > 0) {
    // scroll bar on the right, like the phone's
    ctx.fillStyle = "#d4dde8";
    ctx.fillRect(W - 10, TOP + 6, 5, BODY - 12);
    const h = Math.max(24, ((BODY - 12) * perPage) / lines.length);
    ctx.fillStyle = "#2f6fd0";
    ctx.fillRect(W - 10, TOP + 6 + ((BODY - 12 - h) * from) / max, 5, h);
  }
  softBar(ctx, ["", "Back"], false);
  return max;
}

/** Draw the top frame. Returns the current text page's scroll limit (0 elsewhere) for `press`. */
export function draw(ctx: CanvasRenderingContext2D, stack: Frame[], menu: PhoneNode[], tones: boolean): number {
  const top = stack[stack.length - 1];
  const now = new Date();
  ctx.clearRect(0, 0, W, H);
  let max = 0;
  if (top.screen === "idle") {
    idleScreen(ctx, now);
    return 0;
  }
  if (top.screen === "menu") menuScreen(ctx, menu, top.sel);
  else if (top.screen === "list") listScreen(ctx, top.node, top.sel, tones);
  else max = textScreen(ctx, top.node, top.scroll);
  statusBar(ctx, now, false);
  return max;
}

/** The small outside display: just the clock, as when the flip is shut. */
export function drawCli(ctx: CanvasRenderingContext2D) {
  const { width: w, height: h } = ctx.canvas;
  ctx.fillStyle = "#05070a";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#9fd3ff";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = `600 50px ${FONT}`;
  ctx.fillText(new Date().toTimeString().slice(0, 5), w / 2, h * 0.6);
}
