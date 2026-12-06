/** Run `start` once, the first time the window (or full-screen dialog) around `el` is shown, so a game's code loads only when it's opened. */
export function whenOpen(el: HTMLElement, start: () => unknown) {
  const win = el.closest<HTMLElement>(".window, dialog");
  const shown = () => (win instanceof HTMLDialogElement ? win.open : !win?.hidden);
  // after a deploy the old code files are gone: say so, instead of leaving a dead window
  const run = () =>
    Promise.resolve()
      .then(start)
      .catch(() => {
        el.textContent = "Couldn't load this. Reload the page to try again.";
      });
  if (!win || shown()) return void run();
  const mo = new MutationObserver(() => {
    if (!shown()) return;
    mo.disconnect();
    void run();
  });
  mo.observe(win, { attributes: true, attributeFilter: ["hidden", "open"] });
}

/** three.js logs an error before it throws without WebGL, so the 3D windows check first and say so plainly. */
export const webgl = () => !!document.createElement("canvas").getContext("webgl2");
