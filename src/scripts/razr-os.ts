// The Mobile Version's phone OS: a pure state machine driven by key names, so it's testable without three.js.
// The menu is built at build time from the site's own Markdown items (src/components/Razr.astro).

/** One menu entry: a page of text, a list of entries, a web link, or a setting. */
export interface PhoneNode {
  label: string;
  icon?: string;
  text?: string;
  items?: PhoneNode[];
  href?: string;
  action?: "tones";
}

export type Key =
  | "up"
  | "down"
  | "left"
  | "right"
  | "ok"
  | "soft-l"
  | "soft-r"
  | "menu"
  | "send"
  | "end"
  | "browser"
  | "msg"
  | "clear"
  | "*"
  | "#"
  | `${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

export type Frame =
  | { screen: "idle" }
  | { screen: "menu"; sel: number }
  | { screen: "list"; node: PhoneNode; sel: number }
  | { screen: "text"; node: PhoneNode; scroll: number };

export type Effect = { open: string } | { toggle: "tones" } | null;

export const COLS = 3;
export const idle = (): Frame[] => [{ screen: "idle" }];

/** Soft key labels shown at the bottom of the screen for the top frame. */
export function softKeys(top: Frame): [string, string] {
  if (top.screen === "idle") return ["Contacts", "Messages"];
  if (top.screen === "text") return ["", "Back"];
  return ["Select", "Back"];
}

const wrap = (i: number, n: number) => (i + n) % n;
const find = (menu: PhoneNode[], icon: string) => menu.find((n) => n.icon === icon);

/** What entering `node` does: push a screen, or an effect for the UI (open a link, flip a setting). */
function enter(stack: Frame[], node: PhoneNode | undefined): [Frame[], Effect] {
  if (!node) return [stack, null];
  if (node.href) return [stack, { open: node.href }];
  if (node.action) return [stack, { toggle: node.action }];
  if (node.items) return [[...stack, { screen: "list", node, sel: 0 }], null];
  return [[...stack, { screen: "text", node, scroll: 0 }], null];
}

/**
 * One key press. `maxScroll` is how far the current text page can scroll (the drawing knows its line count).
 * Returns the new stack (never mutated in place) and an effect for the UI, if any.
 */
export function press(stack: Frame[], key: Key, menu: PhoneNode[], maxScroll = 0): [Frame[], Effect] {
  const top = stack[stack.length - 1];
  const rest = stack.slice(0, -1);
  const back = (): [Frame[], Effect] => [stack.length > 1 ? rest : stack, null];
  if (key === "end") return [idle(), null];
  if (key === "browser") return enter(idle(), find(menu, "globe"));
  if (key === "msg") return enter(idle(), find(menu, "text"));
  switch (top.screen) {
    case "idle":
      if (key === "ok" || key === "menu") return [[...stack, { screen: "menu", sel: 0 }], null];
      if (key === "soft-l") return enter(stack, find(menu, "contacts"));
      if (key === "soft-r") return enter(stack, find(menu, "text"));
      return [stack, null];
    case "menu": {
      const n = menu.length;
      if (menu[Number(key) - 1]) return enter([...rest, { ...top, sel: Number(key) - 1 }], menu[Number(key) - 1]);
      if (key === "ok" || key === "soft-l") return enter(stack, menu[top.sel]);
      if (key === "soft-r" || key === "clear") return back();
      const step = { left: -1, right: 1, up: -COLS, down: COLS }[key as string];
      return step ? [[...rest, { ...top, sel: wrap(top.sel + step, n) }], null] : [stack, null];
    }
    case "list": {
      const items = top.node.items ?? [];
      if (items[Number(key) - 1]) return enter([...rest, { ...top, sel: Number(key) - 1 }], items[Number(key) - 1]);
      if (key === "ok" || key === "soft-l" || key === "right") return enter(stack, items[top.sel]);
      if (key === "soft-r" || key === "clear" || key === "left") return back();
      const step = { up: -1, down: 1 }[key as string];
      return step && items.length
        ? [[...rest, { ...top, sel: wrap(top.sel + step, items.length) }], null]
        : [stack, null];
    }
    case "text": {
      if (key === "soft-r" || key === "clear" || key === "left" || key === "ok") return back();
      const step = { up: -1, down: 1 }[key as string];
      if (!step) return [stack, null];
      const scroll = Math.min(Math.max(top.scroll + step, 0), maxScroll);
      return [[...rest, { ...top, scroll }], null];
    }
  }
}

/** The screen's one-line description, for the dialog's live region (screen readers can't see the canvas). */
export function screenText(stack: Frame[], menu: PhoneNode[]): string {
  const top = stack[stack.length - 1];
  if (top.screen === "idle") return "Phone idle. Press OK or Enter for the menu.";
  if (top.screen === "menu") return `Menu: ${top.sel + 1}. ${menu[top.sel]?.label}`;
  if (top.screen === "list") return `${top.node.label}: ${top.node.items?.[top.sel]?.label ?? "empty"}`;
  return `${top.node.label}. ${top.node.text ?? ""}`;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

/** Rendered Markdown HTML → plain text for a 176×220 screen: headings and bullets kept as text marks. */
export function toText(html: string): string {
  return html
    .replace(/<(h[1-6])[^>]*>/g, "\n\n== ")
    .replace(/<\/h[1-6]>/g, " ==\n")
    .replace(/<li[^>]*>/g, "\n• ")
    .replace(/<dt[^>]*>/g, "\n")
    .replace(/<\/dt>/g, ": ")
    .replace(/<(br|\/p|\/ul|\/ol|\/dl|\/pre|\/div)[^>]*>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#?\w+);/g, (m, e: string) => {
      if (ENTITIES[e]) return ENTITIES[e];
      const code = e.startsWith("#x") ? Number.parseInt(e.slice(2), 16) : e.startsWith("#") ? Number(e.slice(1)) : NaN;
      return Number.isInteger(code) ? String.fromCodePoint(code) : m;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
