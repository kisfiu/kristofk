// The Mobile Version's scene: renderer, studio light, camera, the phone (razr-model.ts), its keys and the phone OS
// (razr-os.ts) drawn on its screen (razr-draw.ts). Loaded on the dialog's first open; renders only while it's open.
import {
  ACESFilmicToneMapping,
  AlwaysDepth,
  DirectionalLight,
  type Intersection,
  LessEqualDepth,
  type Mesh,
  type MeshBasicMaterial,
  type MeshStandardMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  type Quaternion,
  Raycaster,
  Scene,
  Vector2,
  type Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import hdri from "../assets/razr/studio_small_09_512.hdr?url";
import { draw, drawCli, loadIcons, loadWallpaper } from "./razr-draw";
import { buildRazr, OPEN } from "./razr-model";
import { type Frame, idle, type Key, type PhoneNode, press, screenText } from "./razr-os";
import { beep, soundOn, toggleSound } from "./sound";

interface Press {
  rest: Vector3;
  quat: Quaternion;
  axis?: Vector3;
  depth?: number;
  sink?: boolean;
  screen?: boolean;
  key?: string;
}

const KEYBOARD: Record<string, Key> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  Enter: "ok",
  Backspace: "clear",
  Home: "end",
};

export function initRazr(dialog: HTMLDialogElement, menu: PhoneNode[]) {
  const canvas = dialog.querySelector("canvas")!;
  const status = dialog.querySelector<HTMLElement>("[data-status]")!;
  const flipBtn = dialog.querySelector<HTMLButtonElement>("[data-flip]")!;

  // ---------- renderer, light, camera (as in the standalone viewer) ----------
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap; // soft since three r180
  const scene = new Scene();
  scene.environmentIntensity = 1.4;
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  new HDRLoader().load(hdri, (t) => {
    scene.environment = pmrem.fromEquirectangular(t).texture;
    t.dispose();
  });
  const sun = new DirectionalLight(0xffffff, 0.9);
  sun.position.set(90, 160, 140);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 50, far: 500 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.12;
  scene.add(sun);
  const camera = new PerspectiveCamera(35, 1, 5, 3000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minDistance = 40;
  controls.maxDistance = 600;

  const R = buildRazr(renderer);
  scene.add(R.phone);
  const sctx = R.screenCanvas.getContext("2d")!;
  const cctx = R.cliCanvas.getContext("2d")!;
  const screenMat = R.screenMat as MeshBasicMaterial;
  const cliMat = R.cli.material as MeshBasicMaterial;
  const gapMat = R.gapShade.material as MeshBasicMaterial;

  // Fit the open phone (about 185 mm tall, and wider than its 53 mm seen at an angle) into the view, seen from a little right of and above its screen.
  function fitView() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const d = Math.max(94 / tan, 54 / (tan * camera.aspect));
    camera.position.set(0.25, 0.3, 1).normalize().multiplyScalar(d);
    controls.target.set(0, 0, 0);
  }
  new ResizeObserver(fitView).observe(canvas);

  // ---------- the phone OS ----------
  let stack: Frame[] = idle();
  let maxScroll = 0;
  let minute = -1;
  function redraw() {
    maxScroll = draw(sctx, stack, menu, soundOn());
    R.screenTex.needsUpdate = true;
    drawCli(cctx);
    R.cliTex.needsUpdate = true;
    minute = new Date().getMinutes();
    status.textContent = screenText(stack, menu);
  }
  loadIcons(menu, redraw);

  function osKey(key: Key) {
    const [next, effect] = press(stack, key, menu, maxScroll);
    stack = next;
    if (effect && "open" in effect) window.open(effect.open, "_blank", "noopener");
    if (effect && "toggle" in effect) toggleSound();
    redraw();
  }

  // ---------- open / close the flip, backlight ----------
  let openT = 0;
  let target = 0;
  let awakeUntil = 0;
  let lit = 1;
  const wake = () => {
    awakeUntil = performance.now() + 10000;
  };
  function setFlip(v: number) {
    target = v;
    wake();
    flipBtn.textContent = v ? "Close phone" : "Open phone";
  }
  flipBtn.addEventListener("click", () => setFlip(target ? 0 : 1));

  // ---------- pressing keys ----------
  const ray = new Raycaster();
  const ndc = new Vector2();
  function hitAt(e: MouseEvent): Intersection | undefined {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.intersectObject(R.phone, true)[0];
  }
  const pressOf = (o: Object3D) => o.userData.press as Press | undefined;
  function pressableOf(o: Object3D | null) {
    while (o && !pressOf(o)) o = o.parent;
    return o;
  }
  function setPressed(o: Object3D, down: boolean) {
    const p = pressOf(o)!;
    if (p.screen) return;
    o.position.copy(p.rest);
    o.quaternion.copy(p.quat);
    if (p.sink) {
      // a pushed plate key sits below the plate: draw it over the plate while held
      const m = (o as Mesh).material as MeshStandardMaterial;
      m.depthFunc = down ? AlwaysDepth : LessEqualDepth;
      o.renderOrder = down ? 1 : 0;
    }
    if (down && p.axis && p.depth) o.position.addScaledVector(p.axis, p.depth);
  }
  /** The key a press on `o` at `point` means: the nav ring and the volume key depend on where they are pressed. */
  function keyAt(o: Object3D, point: Vector3): Key | null {
    const name = pressOf(o)?.key;
    if (name === "nav") {
      const { x, y } = o.worldToLocal(point.clone());
      return Math.abs(x) > Math.abs(y) ? (x > 0 ? "right" : "left") : y > 0 ? "up" : "down";
    }
    if (name === "volume") return o.parent!.worldToLocal(point.clone()).y > o.position.y ? "up" : "down";
    return name && name !== "voice" ? (name as Key) : null;
  }

  let pressed: Object3D | null = null;
  // capture phase on the dialog runs before OrbitControls, so a key press never starts a rotate
  dialog.addEventListener(
    "pointerdown",
    (e) => {
      if (e.target !== canvas) return;
      canvas.focus({ preventScroll: true });
      const hit = hitAt(e);
      const o = hit && pressableOf(hit.object);
      if (!hit || !o) return;
      controls.enabled = false;
      pressed = o;
      setPressed(o, true);
      wake();
      const key = keyAt(o, hit.point);
      if (!key) return;
      beep("key");
      if (openT > 0.5) osKey(key); // with the flip shut only the screens light up
    },
    { capture: true },
  );
  addEventListener("pointerup", () => {
    if (!pressed) return;
    setPressed(pressed, false);
    pressed = null;
    controls.enabled = true;
  });
  // a double press on the body opens or closes the flip, never one on the keypad
  canvas.addEventListener("dblclick", (e) => {
    const hit = hitAt(e);
    if (hit && !pressableOf(hit.object) && !R.onKeypad(hit)) setFlip(target ? 0 : 1);
  });
  // on the document: a click on the canvas can leave focus on <body>, outside the dialog
  document.addEventListener("keydown", (e) => {
    if (!dialog.open) return;
    if ((e.target as Element).closest("button") && (e.key === "Enter" || e.key === " ")) return;
    if (e.key === " ") {
      e.preventDefault();
      setFlip(target ? 0 : 1);
      return;
    }
    const key = KEYBOARD[e.key] ?? (/^[0-9*#]$/.test(e.key) ? (e.key as Key) : null);
    if (!key || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    wake();
    if (!target)
      setFlip(1); // typing on a shut phone opens it first
    else osKey(key);
  });

  // ---------- loop: only while the dialog is open ----------
  let last = 0;
  function frame(now: number) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    openT += (target - openT) * (1 - Math.exp(-dt * 6));
    R.hinge.rotation.x = Math.PI - openT * OPEN;
    R.phone.position.y = -openT * 34; // keep the phone centred as it grows
    lit += ((performance.now() < awakeUntil ? 1 : 0.25) - lit) * (1 - Math.exp(-dt * 8));
    for (const m of R.glowMats) m.emissiveIntensity = openT * lit * m.userData.glow;
    screenMat.color.setScalar(0.03 + 0.97 * openT * lit);
    cliMat.color.setScalar(0.03 + 0.97 * (1 - openT) * lit);
    gapMat.opacity = 1 - Math.min(1, openT * 4);
    R.gapShade.visible = openT < 0.25;
    if (new Date().getMinutes() !== minute) redraw(); // the clocks
    controls.update();
    renderer.render(scene, camera);
  }
  let opening = 0;
  function onOpen() {
    loadWallpaper(redraw); // the desktop may show another one since the last open
    stack = idle();
    redraw();
    fitView();
    last = performance.now();
    renderer.setAnimationLoop(frame);
    canvas.focus();
    clearTimeout(opening);
    opening = window.setTimeout(() => setFlip(1), 600); // shut at first, then it flips open
  }
  function onClose() {
    clearTimeout(opening);
    renderer.setAnimationLoop(null);
    openT = target = 0;
    flipBtn.textContent = "Open phone";
  }
  dialog.addEventListener("close", onClose);
  new MutationObserver(() => dialog.open && onOpen()).observe(dialog, { attributes: true, attributeFilter: ["open"] });
  dialog.querySelector("[data-loading]")?.remove();
  if (dialog.open) onOpen(); // it may have been closed again while the phone was being built
}
