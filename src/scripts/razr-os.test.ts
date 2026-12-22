import { describe, expect, it } from "vitest";
import { type Frame, idle, type Key, type PhoneNode, press, toText } from "./razr-os";

const page = (label: string): PhoneNode => ({ label, text: `${label} text` });
const menu: PhoneNode[] = [
  { ...page("Resume"), icon: "resume" },
  { ...page("Contacts"), icon: "contacts" },
  { label: "Messages", icon: "text", items: [page("Fact 1"), page("Fact 2")] },
  { label: "Hobbies", icon: "folder", items: [page("Books"), page("Travel")] },
  { ...page("NGOs"), icon: "folder-heart" },
  { ...page("Side Projects"), icon: "disk" },
  { ...page("Travel"), icon: "plane" },
  { label: "Web", icon: "globe", items: [{ label: "LinkedIn", href: "https://example.com/in" }] },
  { label: "Settings", icon: "phone", items: [{ label: "Key tones", action: "tones" }] },
];
const run = (keys: Key[], stack = idle(), max = 0) =>
  keys.reduce<[Frame[], unknown]>(([s], k) => press(s, k, menu, max), [stack, null]);
const top = (s: Frame[]) => s[s.length - 1];

describe("razr os", () => {
  it("opens the menu from idle and moves around the 3×3 grid with wrapping", () => {
    expect(top(run(["ok"])[0])).toEqual({ screen: "menu", sel: 0 });
    expect(top(run(["menu", "right", "down"])[0])).toEqual({ screen: "menu", sel: 4 });
    expect(top(run(["ok", "left"])[0])).toEqual({ screen: "menu", sel: 8 });
    expect(top(run(["ok", "up"])[0])).toEqual({ screen: "menu", sel: 6 });
  });

  it("digits jump straight into a menu entry, Back and End go back", () => {
    const [s] = run(["ok", "4"]);
    expect(top(s)).toMatchObject({ screen: "list", node: { label: "Hobbies" } });
    expect(top(run(["soft-r"], s)[0])).toEqual({ screen: "menu", sel: 3 });
    expect(run(["end"], s)[0]).toEqual(idle());
    expect(run(["9"], s)[0]).toEqual(s); // Hobbies has no ninth item: the key does nothing
  });

  it("idle soft keys and side keys reach Contacts, Messages and the Web list", () => {
    expect(top(run(["soft-l"])[0])).toMatchObject({ screen: "text", node: { label: "Contacts" } });
    expect(top(run(["soft-r"])[0])).toMatchObject({ screen: "list", node: { label: "Messages" } });
    expect(top(run(["ok", "5", "browser"])[0])).toMatchObject({ screen: "list", node: { label: "Web" } });
  });

  it("text pages scroll within their limit", () => {
    const [s] = run(["ok", "ok", "down", "down", "down"], idle(), 2);
    expect(top(s)).toMatchObject({ screen: "text", scroll: 2 });
    expect(top(run(["up", "up", "up"], s, 2)[0])).toMatchObject({ scroll: 0 });
  });

  it("links and settings come back as effects for the UI", () => {
    expect(run(["ok", "8", "ok"])[1]).toEqual({ open: "https://example.com/in" });
    expect(run(["ok", "9", "1"])[1]).toEqual({ toggle: "tones" });
  });

  it("turns rendered Markdown into screen text", () => {
    const html =
      "<h2>Experience</h2><p><strong>TOPdesk</strong> &amp; co &#x27;23</p><ul><li>One</li><li>Two</li></ul>";
    expect(toText(html)).toBe("== Experience ==\nTOPdesk & co '23\n\n• One\n• Two");
    expect(toText("<dl><dt>City</dt><dd>Budapest</dd></dl>")).toBe("City: Budapest");
  });
});
