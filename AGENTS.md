# Agent guide: KK, Kristóf's 2000s-desktop site

Read this first. It replaces a full read of the repo: the map tells you which file to open, and the
gotchas below each cost an earlier session real time. Keep it current when you change how things work.

## What it is
- A personal site styled as an early-2000s desktop. Audience: recruiters, NGO/Rotary contacts, friends. **English only.**
- Live: https://kisfiu.github.io/kristofk/ (GitHub user `kisfiu`, repo `kristofk`; the repo name is kept on purpose).
- Static Astro 7 + TypeScript strict + XP.css. No framework, no backend. Plain TS modules and platform APIs
  (Popover, View Transitions, Pointer Events, `@starting-style`, container queries, `:has()`, `@layer xp, os`).
- Load: one visitor per tab, low traffic. The only third-party call is Open-Meteo from the visitor's browser.

## Owner rules (non-negotiable)
1. **Ask before every commit and push.** Stage explicit paths, never `git add -A`.
   If other work is in progress in the tree, stage only your own hunks (`git apply --cached <patch>`).
2. **No phone number anywhere public.** The public CV says "Tel: on request" (`tools/make-public-cv.py`).
   CI runs `npm run check:pdfs` (`tools/check-public-pdfs.sh`) on every tracked PDF, every page in `src/content/items/`, and the code in `src/` and `public/` (code only flags runs that start like a phone number: `+36`, `06`, `00`). Never commit the original CV:
   one with the number reached the public git history once and had to be rewritten out (2026-11-18).
3. Commits are authored with his GitHub noreply address (repo-local git config). Never put work emails in the repo.
4. `.npmrc` pins public npm. `package-lock.json` must only reference `registry.npmjs.org`
   (the machine's default registry is a private mirror; CI can't reach it).
5. No sound that plays by itself. Keep Estonian low-key, no GitHub profile link, "Arrange icons" only in the
   desktop right-click menu (not the Start menu).

## Commands
```bash
npm run lint && npm run check && npm run test:unit      # Biome, astro check, Vitest (src/**/*.test.ts)
npm run build && npx playwright test                     # e2e runs against dist/ via astro preview :4322
BASE_PATH=/kristofk npm run build && BASE_PATH=/kristofk npx playwright test   # as deployed
npm run build && npm run lighthouse                      # perf/a11y/BP/SEO must each be >= 0.9
```
- **Always build before Playwright.** It serves whatever is in `dist/`. Build last with the base path you test.
- Playwright reuses a server already on port 4322. If another session is testing at the same time, you test
  their build. Check `curl localhost:4322` first, or run your own copy in a worktree on another port.
- Some skipped tests are normal: phone-only or desktop-only cases, and the screenshot helper.
  `SHOTS=<dir> npx playwright test -g screenshots` saves review screenshots.
- Dev server: `npm run dev` (port 4321), or `.claude/launch.json` entry `kk-site` in the parent playground.

## Map: where things live
| Job | File |
|---|---|
| Page shell, boot, welcome, taskbar, Start menu, wallpaper, windows | `src/pages/index.astro` |
| Windows, icons (drag, grid snap, selection), balloons, boot/log on/shut down | `src/scripts/desktop.ts` (exports `open`, `store`, `Role`, `role`) |
| Taskbar clock and calendar | `src/scripts/clock-ui.ts`, `clock-logic.ts` (+ test) |
| Talking animals on the wallpaper | `src/scripts/animals.ts` |
| Racka the helper (menu, tour, tips, R key) | `src/scripts/helper.ts`, `src/components/Helper.astro` |
| Live weather fetch, tray, Weather window, lightning bolt mover | `src/scripts/weather.ts` |
| WMO code → look (`clear partly cloudy fog rain snow storm`), labels, icons | `src/scripts/weather-codes.ts` (+ test) |
| Pipeline Green game | `pipeline-logic.ts` (+ test), `pipeline-ui.ts`, `components/Pipeline.astro` |
| Games folder: the Windows XP games remade (plan: `~/.claude/plans/i-d-like-to-copy-effervescent-boole.md`; XP rules exactly, own art and text) | `content/items/games.md` + items with `parent: games`. Shared: `components/MenuBar.astro` + `menubar.ts` (XP menus, F-key shortcuts while the window is active), `lazy.ts` (`whenOpen`: a game's code loads on first open), `sound.ts` (beeps, off until turned on), `scores.ts` (records, own try/catch), `.xp-dialog` styles |
| Cards for the card games | `cards.ts` (deck, shuffle, names; pure), `card-art.ts` (faces and 6 backs as SVG strings, drawn at runtime: courts are stork/Racka/grey cattle) |
| Solitaire (XP Klondike, Standard/Vegas/None scoring) | `solitaire-logic.ts` (+ test, one per XP rule), `solitaire-ui.ts` (absolute-positioned cards, drag only captures once moved so double-click still hits the card, canvas bouncing-card win), `components/Solitaire.astro` |
| FreeCell (XP rules, our own deal numbers 1–1,000,000) | `freecell-logic.ts` (+ test: supermove formula, autoplay safety, legal moves, statistics), `freecell-ui.ts` (click to pick, click to drop; keys 1–8/0/9; Racka in the top row looks towards the mouse), `components/FreeCell.astro` |
| Spider Solitaire (XP rules, 1/2/4 suits, score 500 − moves + 100 a run) | `spider-logic.ts` (+ test), `spider-ui.ts` (drag runs, deal row, M hint, save/open game, fireworks win), `components/Spider.astro`. Shared: `ask.ts` (XP message box), win/loss `Stats` + `record` in `scores.ts` |
| Hearts (XP rules; Racka, Stork, Grey Cattle as opponents) | `hearts-logic.ts` (+ test: rules, scoring, moon, 20 whole bot games; the bots live here too, Internet Hearts reuses them), `hearts-ui.ts` (name dialog, passing, trick table, score sheet, animal lines), `components/Hearts.astro`. Hand cards overlap: tests click their left edge |
| KK Game Zone (the XP Internet games, inside the Internet window: Favorites → KK Game Zone) | `zone.ts` (nicknames, chat phrases, bot replies; + test), `zone-ui.ts` (lobby, connecting screens, players, canned chat, skill, Play Again/New Opponent/Quit; games plug in via `ZoneApi`, listed in `GAMES`), markup in `components/Internet.astro`; `internet-ui.ts` has the `zone` screen and widens the window for games |
| Internet Reversi (Jenkins vs GitLab CI) | `reversi-logic.ts` (+ test; alpha-beta bot, depth by skill), `reversi-ui.ts` |
| Internet Checkers (Debrecen vs Budapest, American rules) | `checkers-logic.ts` (+ test: forced and multi-jumps, crowning stops a jump, one-square kings; own minimax, no library), `checkers-ui.ts` (your side at the bottom, hop-by-hop jumps, draw offer with your next move) |
| Internet Backgammon (azulejo board from Santarém, 5-point match) | `backgammon-logic.ts` (+ test: both-dice and higher-die rules, bar, bearing off, cube, XP's Crawford wording, bot games; positions are per side, own numbering, 25 bar, 0 off), `backgammon-ui.ts` (board drawn from your side, click a stone then a green diamond; Alt+L/D/R) |
| Internet Hearts (offline Hearts' rules and bots, nickname seats) | `internet-hearts-ui.ts` on `card-table.ts` (the table shared with Internet Spades: seats, hand, trick, bots' turn loop, timers that end with the game; Last Trick, Auto-Play, Score History via Game ▸ Show Score: the Zone sends a `zone-score` event to the board, self-closing Hand Over/Game Over panels, double-click or click + Play). Four-player games: a leaving bot is replaced by a computer player in `zone-ui.ts` `maybeLeave` |
| Internet Spades (XP rules; Team Gold = you + north partner, Team Blue) | `spades-logic.ts` (+ test, one per rule line: bidding, Nil/Double Nil, bags, 500/−200; own bots: `estimate`/`botBid`, `botPlay` makes the contract, sets the other team, protects a partner's nil), `internet-spades-ui.ts` (Show Cards / Double Nil, bid buttons in the table, then the Internet Hearts table, buttons and panels) |
| Wall Sweeper (XP Minesweeper) | `sweeper-logic.ts` (+ test, one per XP rule), `sweeper-ui.ts` (mouse chords via `buttons`, touch long-press marks), `components/Sweeper.astro` |
| Pipeline Pinball (XP 3D Pinball controls and flow, our DevEx table) | `pinball-logic.ts` (+ test: ranks, banks → green pipeline jackpot, Renovate multiplier, code review lanes, cache holes, staging table (pods, smoke tests), Parallel jobs multiball, tickets (missions), tilt meter, ball save/replay/extra balls, player rotation, high scores), `pinball-table.ts` (the layout in table units, shared by physics and drawing: walls, ramps, lamps), `pinball-ui.ts` (planck.js physics, loaded on first open; the raised ramps and the staging table (a small raised table with its own flippers, reached by the lift hole) are their own collision layers; several balls; keys and phone buttons, demo, own Web Audio for Sounds/Music), `pinball-3d.ts` (three.js: floor art as a texture, every part a lit mesh with shadows; the camera fits the cabinet into the view), `components/Pinball.astro`. Engine license: `THIRD_PARTY_NOTICES.md` |
| Globe (3D earth: Kristóf's 37 countries in gold; a click sets that country's landscape as the wallpaper, Racka says where it is; reset: the window's button or the desktop right-click menu) | `globe-logic.ts` (+ test: places, point in country, nearest place), `globe-ui.ts` (three.js + OrbitControls, the map drawn into a canvas texture from world-atlas 50m, loaded on first open), `components/Globe.astro`; photos in `src/assets/places/*.avif` (from `samples/wallpapers/*-sun.webp`); `wallpaper(id)` in `desktop.ts` sets `html[data-place]` + `--place` and remembers it (`kk-place`), which hides the weather and the animals; Racka speaks through `racka()` in `helper.ts` |
| Mobile Version (the site as a 2005 flip phone's OS, **full-screen**: a `<dialog id="win-mobile">`, not a window; `open()` in `desktop.ts` calls `showModal()` for `dialog[id^=win-]`, Esc closes it, balloons wait while it's open) | `components/Razr.astro` (the menu, built at build time from the Markdown items: Resume, Contacts, Messages = readme facts, Hobbies, NGOs, Side Projects, Travel, Web = every link once, Settings = key tones/`kk-sound`), `razr-os.ts` (+ test: key → screen state machine, `toText` for rendered Markdown), `razr-draw.ts` (the screens on a 352×440 canvas; icons from the page's own sprite, wallpaper from the desktop's current one), `razr-model.ts` (the three.js phone in mm, ported from `personal/razr-v3`; keys carry `userData.press.key`), `razr-3d.ts` (scene, HDRI `assets/razr/` (CC0), key presses (nav ring and volume by where pressed), keyboard, loop only while open). The canvas screen is mirrored into an `aria-live` line, which the tests read |
| catGPT (an orange cat in an attic that answers in cat sounds; its own plain three.js site, **copied** from the private kisfiu/catGPT repo's `main`: index.html, src/, models/, vendor/, icons/. To update, copy those again; nothing in it is built or linted here) | `public/catgpt/`, `components/CatGpt.astro` (an `<iframe>` that gets its `src` on first open; points at `catgpt/index.html` because `astro dev` serves no folder index), cat model credit in `THIRD_PARTY_NOTICES.md` |
| Internet window (dial-up → surf → favorites) | `internet-ui.ts`, `components/Internet.astro`, `public/surf/` (made by `tools/make-surf.py`) |
| All styles | `src/styles/os.css` (one file, sections marked `/* ---------- name ---------- */`) |
| Icon sprite | `src/components/Icons.astro` (`<symbol id="i-…">`) |
| Window content | `src/content/items/*.md`, schema in `src/content.config.ts`, fields in `README.md` |
| Browser tests | `tests/smoke.spec.ts` (desktop + Pixel 7 projects) |
| CI/deploy | `.github/workflows/deploy.yml`, `lighthouserc.json`, `.github/dependabot.yml` |

Storage keys: sessionStorage `kk-booted`, `kk-role`, `kk-balloon`, `kk-helper` (`off`/`greeted`);
localStorage `kk-visits`, `kk-icons` (`kk-icons-phone` on phones), `kk-place` (the Globe's wallpaper, empty for Hortobágy), `kk-sound` (`on`/`off`, all games), `kk-sweeper` (options), `kk-sweeper-best` (records), `kk-solitaire` (options, card back), `kk-solitaire-vegas` (Keep score total), `kk-freecell` (options), `kk-freecell-stats`, `kk-spider` (level, options), `kk-spider-stats`, `kk-spider-save`, `kk-hearts` (name, speed, opponent names), `kk-zone` (notice, chat at startup, skill per game), `kk-zone-reversi`, `kk-pinball` (players, sounds, music, controls), `kk-pinball-scores`; game keys use `scores.ts`/`sound.ts`, which have their own try/catch so the game modules stay testable without the desktop. Always go through `store.get/set` (private mode throws).

## How common requests are done
- **New window or text change:** add or edit a Markdown file in `src/content/items/`. A new icon goes in `Icons.astro`.
  The smoke test "every desktop icon and folder item opens its window" lists all icons, so update it.
- **New app window:** add the value to the `app` enum in `content.config.ts`, then a component and a branch in `index.astro`.
- **Wallpaper / weather look:** see the next section.
- **Renovator XP game** (the hidden mini-game, deleted 2026-12-19): restore its files from commit `7a8b87a`
  (`git checkout 7a8b87a -- src/scripts/renovation-*.ts src/components/Renovation.astro`), plus `renovation` in the `app` enum, its `i-renovator` icon, an item and a branch in `index.astro`.
- **Talking animal lines:** `sayings` in `animals.ts`. Racka's lines: `tips`, `tour`, `who` in `helper.ts`.
  Facts about Kristóf must come from his CV or what he said. Don't invent achievements.
- **After any visible change:** screenshot it with Playwright (mock the weather route) and show it.
  The owner checks visuals, and wording matters to him.

## Wallpaper system
- Six AI-generated photos in `src/assets/wallpaper/*.avif` (1689 × 931, **identical layout**):
  `sun`, `partly`, `overcast`, `snow`, `night`, `night-cloudy`. `os.css` picks one from `html[data-weather]`
  and `html[data-daylight]`, as the background of the inline click map `assets/wallpaper/animals.svg`.
- `animals.svg` has invisible `rect.animal.cow|sheep|black|stork` boxes in photo pixels. Clicks are found with
  `elementsFromPoint` because the desktop covers the wallpaper. `.storks` hide at night and in snow.
- Weather effects are overlays on `.weather` (`::before` tint, `::after` rain/snow tiles, `.bolt` + flash for storms).
  Night-specific tints exist for fog and storm.
- **Adding a photo:** generate it as an edit of `sun` ("keep every object in exactly the same place"), check
  alignment against the click boxes, convert with sharp (`.avif({ quality: 45, effort: 6 })`, ~40–110 KB),
  add the CSS rule, then update the Weather window text (`content/items/weather.md`) and the weather test.
  Big images fail Lighthouse: WebP at 270 KB scored performance 0.89.
- Screenshots of every look are kept locally in `samples/weather/` (git-ignored).

## Gotchas (each one cost a session time)
- Lightning CSS: XP.css has one invalid selector, so `errorRecovery` is on. Never put `font-stretch` in a `font` shorthand.
- View Transitions swallow clicks: use them only for boot/shutdown. Windows animate with `@starting-style`.
- Endless animations (Racka bob, rain) break "wait until animations finish". Use `settled()` in the tests.
- Tests mock Open-Meteo in `beforeEach` (clear day) and set `kk-helper=off` unless the URL has `?racka`.
  The `afterEach` fails on any console error.
- `decodeURIComponent` on the URL hash threw on `#%` and stopped every script. Window ids are plain slugs.
- CSS `url()` to `src/assets` gets the base path and hash. Files in `public/` need relative paths (no leading `/`).
- Lighthouse in CI needs `--no-sandbox` (already in `lighthouserc.json`).
- TypeScript 7 is blocked: `astro check` supports TS 5/6 only (Dependabot ignores TS majors).
- On phones, a tap near an icon snaps onto it, so animal tests pick points no icon covers.
- Astro 7 moves `astro dev` into the background (and exits) when it detects an AI agent (`CLAUDECODE`, `AI_AGENT`).
  A launcher that watches the process then sees it die: the `kk-site` launch entry passes `--ignore-lock` to stay in
  the foreground. Background servers: `npx astro dev status|logs|stop`.
- After `npm install` while `astro dev` runs, restart the dev server: its stale pre-bundled deps answer
  "504 Outdated Optimize Dep" and Vite reloads every page (looks like flicker). Packages that load lazily go in
  `optimizeDeps.include` in `astro.config.mjs`, so opening a game doesn't reload the page either.
- Icon ids in `Icons.astro` must be unique: a second `<symbol id="i-globe">` was silently ignored, so two
  icons looked the same. Check with `grep -o 'id="i-[a-z-]*"' src/components/Icons.astro | sort | uniq -d`.
- XP.css draws radios and checkboxes itself; the real inputs are invisible, so tests click the `<label>`, not `.check()`.
- Game dialogs (`<dialog>`) take Esc themselves: `desktop.ts` doesn't close the window while a `dialog[open]` exists.
- A key or click that starts an effect must not also hit the listener the effect adds: add "any key stops it" listeners on the next frame.

## Definition of done
1. Lint, type check and unit tests are clean. The e2e suite passes at `/` **and** `/kristofk`.
2. Lighthouse runs if you added assets or scripts that load at startup.
3. Tests cover new logic (one good test), and README / the Weather window / Racka text match what changed.
4. Screenshot shown, then ask to commit. After a push, check the GitHub run and the live site
   (deploy takes about 2–3 minutes).

Astro docs: https://docs.astro.build
