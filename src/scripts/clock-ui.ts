import { monthCells } from "./clock-logic";

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);

// ---------- taskbar clock ----------
const clock = $("#clock")!;
const cal = $("#calendar")!;
let month = new Date(); // the month the calendar shows

function drawMonth() {
  const y = month.getFullYear();
  const m = month.getMonth();
  cal.querySelector("[data-cal-title]")!.textContent = new Date(y, m, 1).toLocaleDateString([], {
    month: "long",
    year: "numeric",
  });
  const today = new Date();
  const cells = monthCells(y, m);
  let html = "";
  for (let r = 0; r < cells.length; r += 7) {
    html += `<tr>${cells
      .slice(r, r + 7)
      .map((d) => {
        const isToday = d === today.getDate() && m === today.getMonth() && y === today.getFullYear();
        return `<td${isToday ? ' aria-current="date"' : ""}>${d ?? ""}</td>`;
      })
      .join("")}</tr>`;
  }
  cal.querySelector("[data-cal-days]")!.innerHTML = html;
}

const tick = () => {
  const now = new Date();
  clock.textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  clock.title = now.toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  if (!cal.matches(":popover-open")) return;
  const [h, mi, se] = [now.getHours(), now.getMinutes(), now.getSeconds()];
  const turn = (hand: string, deg: number) =>
    cal.querySelector(`[data-hand="${hand}"]`)!.setAttribute("transform", `rotate(${deg} 50 50)`);
  turn("h", (h % 12) * 30 + mi / 2);
  turn("m", mi * 6 + se / 10);
  turn("s", se * 6);
  cal.querySelector("[data-cal-time]")!.textContent = `${now.toLocaleTimeString()} · ${clock.title}`;
};
for (const b of cal.querySelectorAll<HTMLElement>("[data-cal]")) {
  b.addEventListener("click", () => {
    month = new Date(month.getFullYear(), month.getMonth() + Number(b.dataset.cal), 1);
    drawMonth();
  });
}
cal.addEventListener("toggle", (e) => {
  if ((e as ToggleEvent).newState !== "open") return;
  month = new Date();
  drawMonth();
  tick();
});
tick();
setInterval(tick, 1_000);
