// The Mobile Version's 3D phone: a silver 2005 flip phone ("KOTOROLA"), every part a lit three.js mesh, in
// millimetres measured off reference photos (Wikimedia Commons, CC BY-SA; the photos are not shipped).
// Ported from Kristóf's standalone viewer (personal/razr-v3); scene, input and the OS live in razr-3d.ts.
import * as THREE from "three";
import { TessellateModifier } from "three/examples/jsm/modifiers/TessellateModifier.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Millimetres, measured off the reference photos in ./reference (98 x 53 x 13.9 mm closed).
// World: closed phone spans y -49..49, keypad face at z = 0, back of base at z = -T.
const W = 53,
  T = 7.0,
  GAP = 0.9,
  TF = 6.0; // base, gap, flip thickness
const HINGE_Y = 45,
  HZ = GAP / 2,
  BR = 4.3; // hinge axis and barrel radius
export const OPEN = THREE.MathUtils.degToRad(160);

type PathLike = Pick<CanvasRenderingContext2D, "moveTo" | "lineTo" | "quadraticCurveTo">;

export function buildRazr(renderer: THREE.WebGLRenderer) {
  // ---------- geometry helpers ----------
  function roundedRect<S extends THREE.Path = THREE.Shape>(
    w: number,
    h: number,
    r: number,
    s: S = new THREE.Shape() as unknown as S,
  ) {
    const x = -w / 2,
      y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
    s.lineTo(x + w, y + h - r);
    s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    s.lineTo(x + r, y + h);
    s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    s.lineTo(x, y + r);
    s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    return s;
  }
  // Extrude a 2D outline to depth d (centred on z = 0); the bevel rounds the edges without growing the outline.
  const extrude = (shape: THREE.Shape | THREE.Shape[], d: number, b: number, steps = 1) =>
    new THREE.ExtrudeGeometry(shape, {
      depth: d - 2 * b,
      bevelEnabled: true,
      steps,
      bevelThickness: b,
      bevelSize: b,
      bevelOffset: -b,
      bevelSegments: 5,
      curveSegments: 32,
    }).translate(0, 0, -(d - 2 * b) / 2);
  const slab = (w: number, h: number, d: number, r: number, b = Math.min(d * 0.35, 1.2)) =>
    extrude(roundedRect(w, h, r), d, b);
  function disc(ro: number, ri: number, d: number, b = Math.min(d * 0.3, 0.15)) {
    const s = new THREE.Shape().absarc(0, 0, ro, 0, Math.PI * 2);
    if (ri) s.holes.push(new THREE.Path().absarc(0, 0, ri, 0, Math.PI * 2, true));
    return extrude(s, d, b);
  }
  // Move vertices with f(v), then weld and recompute normals so the bent surface shades smoothly.
  function warp(g: THREE.BufferGeometry, f: (v: THREE.Vector3) => void) {
    const p = g.attributes.position,
      v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      f(v.fromBufferAttribute(p, i));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.deleteAttribute("normal");
    g = mergeVertices(g, 1e-3);
    g.computeVertexNormals();
    return g;
  }
  function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  // Flat detail glued onto a surface: casts no shadow, ignored by clicks.
  function decal(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
  ) {
    const m = mesh(geo, mat, parent, x, y, z);
    m.rotation.set(rx, ry, 0);
    m.userData.decal = true;
    m.raycast = () => {};
    return m;
  }
  function canvasTex(
    wPx: number,
    hPx: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    srgb = true,
  ) {
    const c = Object.assign(document.createElement("canvas"), { width: wPx, height: hPx });
    draw(c.getContext("2d")!, wPx, hPx);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }
  const slotShape = (w: number, h: number) => roundedRect(w, h, Math.min(w, h) / 2 - 0.01);
  // Thin band along a shallow arc: a "smile" slot or a seam line.
  function arcBand(w: number, sag: number, thick: number) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.quadraticCurveTo(0, -2 * sag, w / 2, 0);
    s.lineTo(w / 2, -thick);
    s.quadraticCurveTo(0, -2 * sag - thick, -w / 2, -thick);
    return s;
  }

  // ---------- materials ----------
  // Smooth value noise in [0, 1], periodic over `cells` so textures made from it tile.
  function valueNoise(cells: number) {
    const g = Array.from({ length: cells * cells }, () => Math.random());
    const at = (i: number, j: number) => g[(j % cells) * cells + (i % cells)];
    return (u: number, v: number) => {
      const x = u * cells,
        y = v * cells,
        i = Math.floor(x),
        j = Math.floor(y),
        fx = x - i,
        fy = y - j;
      const sx = fx * fx * (3 - 2 * fx),
        sy = fy * fy * (3 - 2 * fy);
      return (
        (at(i, j) * (1 - sx) + at(i + 1, j) * sx) * (1 - sy) + (at(i, j + 1) * (1 - sx) + at(i + 1, j + 1) * sx) * sy
      );
    };
  }
  // Short random hairlines, kept off the tile edges so they don't break at the seams.
  function scratches(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, style: string, len: number) {
    ctx.strokeStyle = style;
    ctx.lineWidth = 1;
    for (let k = 0; k < n; k++) {
      const x = w * (0.1 + 0.8 * Math.random()),
        y = h * (0.1 + 0.8 * Math.random()),
        a = Math.random() * Math.PI,
        l = len * (0.3 + Math.random());
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
  }
  // Bead-blasted anodised aluminium: fine isotropic grain as a bump map, tiled every 8 mm.
  const grain = canvasTex(
    256,
    256,
    (ctx: CanvasRenderingContext2D, w: number, h: number) => {
      const img = ctx.createImageData(w, h);
      for (let i = 0; i < img.data.length; i += 4) {
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 128 + (Math.random() - 0.5) * 120;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    },
    false,
  );
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.repeat.set(1 / 8, 1 / 8);
  // Satin anodising (photo): soft, uneven sheen and a few faint hairline scratches, as a roughness map tiled every 40 mm.
  const aluRough = canvasTex(
    512,
    512,
    (ctx: CanvasRenderingContext2D, w: number, h: number) => {
      const n1 = valueNoise(4),
        n2 = valueNoise(16),
        img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const r = 0.46 + 0.04 * (n1(x / w, y / h) - 0.5) + 0.02 * (n2(x / w, y / h) - 0.5),
            i = (y * w + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = r * 255;
          img.data[i + 3] = 255;
        }
      ctx.putImageData(img, 0, 0);
      scratches(ctx, w, h, 30, "rgba(60, 60, 60, 0.35)", 40);
    },
    false,
  );
  aluRough.wrapS = aluRough.wrapT = THREE.RepeatWrapping;
  aluRough.repeat.set(1 / 40, 1 / 40);

  // metallic silver-grey: the photo's near-white comes from its white backdrop, matching it here read as white plastic
  const alu = new THREE.MeshPhysicalMaterial({
    color: 0xc4c7ca,
    metalness: 0.7,
    roughness: 1,
    roughnessMap: aluRough,
    bumpMap: grain,
    bumpScale: 0.15,
    clearcoat: 0.3,
    clearcoatRoughness: 0.3,
  }); // clear anodic layer: soft broad highlight
  const chrome = new THREE.MeshPhysicalMaterial({ color: 0xd4d7da, metalness: 0.9, roughness: 0.2 });
  const brushed = new THREE.MeshPhysicalMaterial({ color: 0xc8cbce, metalness: 0.85, roughness: 0.3 });
  const satin = new THREE.MeshPhysicalMaterial({ color: 0xc8cbce, metalness: 0.75, roughness: 0.35 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x4a4e55, metalness: 0.8, roughness: 0.45 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x8e9298, roughness: 0.8 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x030304,
    roughness: 0.04,
    specularIntensity: 0.6,
    envMapIntensity: 0.8,
  });
  const greyGlass = new THREE.MeshPhysicalMaterial({
    color: 0x8e8b80,
    metalness: 0.55,
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  }); // light warm grey mirror, photo ~#7d7a6e
  const black = new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: 0.85 });
  const seam = new THREE.MeshStandardMaterial({ color: 0x6a6e74, metalness: 0.6, roughness: 0.6 });

  // Everything lit by the keypad backlight; userData.glow = full-on intensity.
  const glowMats = [];

  // ---------- keypad plate: one etched, mirror-polished sheet ----------
  // Layout coordinates below (rows, icons, keys) are the photo-4900 measurements. Photo 4.webp, scaled by the plate's
  // width, shows every row ~4 % further down and the plate 59 mm tall, with round shapes still round: so positions are
  // spread down from the plate top by KS, sizes are not.
  const KTOP = 36.7,
    KS = 1.04,
    KY = (y: number) => KTOP - (KTOP - y) * KS; // layout y -> world y
  const PX0 = -21.8,
    PW = 43.6,
    PY0 = KY(-20.1),
    PH = 56.8 * KS,
    PPM = 28; // plate bounds in world mm, px per mm
  const kx = (x: number) => x - PX0,
    ky = (y: number) => (KTOP - y) * KS; // layout mm -> canvas mm
  const KP = {
    // per-map colours; orm packs roughness in G and metalness in B
    albedo: {
      bg: "#d4d4ce",
      line: "#e4e6df",
      edge: "#5a5f66",
      send: "#5bc866",
      end: "#e0663a",
      border: "#5c6066",
      icon: "#33403f",
    },
    glow: {
      bg: "#000000",
      line: "#3d9bff",
      edge: null,
      send: "#3dff6a",
      end: "#ff5a2a",
      border: "#000000",
      icon: "#000000",
    }, // icons stay dark (photo)
    orm: {
      bg: "#0059ff",
      line: "#008c00",
      edge: null,
      send: "#008c00",
      end: "#008c00",
      border: "#00b300",
      icon: "#008c00",
    },
  };
  const ROW_B = [8.4, 1.8, -5.2, -12.3, -19.1]; // digit row lines (sides of line r, middle of line r - 1), photo 4900
  const NAV = new THREE.Vector3(-0.3, 19.0, 0.02); // 5-way centre: level with the bracket dividers
  const PLATE_R = 2.4,
    PLATE_SAG = 0.9; // the plate's bottom edge curves down 0.9 mm in the middle (user crop 11)
  // Plate outline in canvas mm (y down): rounded corners, bottom corners raised by the sag, curved bottom edge.
  function platePath<P extends PathLike>(p: P, flipY = false) {
    const Y = (y: number) => (flipY ? PH / 2 - y : y),
      X = (x: number) => (flipY ? x - PW / 2 : x),
      r = PLATE_R,
      b = PH - PLATE_SAG;
    p.moveTo(X(r), Y(0));
    p.lineTo(X(PW - r), Y(0));
    p.quadraticCurveTo(X(PW), Y(0), X(PW), Y(r));
    p.lineTo(X(PW), Y(b - r));
    p.quadraticCurveTo(X(PW), Y(b), X(PW - r), Y(b));
    p.quadraticCurveTo(X(PW / 2), Y(PH + PLATE_SAG), X(r), Y(b));
    p.quadraticCurveTo(X(0), Y(b), X(0), Y(b - r));
    p.lineTo(X(0), Y(r));
    p.quadraticCurveTo(X(0), Y(0), X(r), Y(0));
    return p;
  }
  // world y of the plate's bottom edge at x (the quadratic above, close enough as a parabola)
  const plateBottomY = (x: number) => PY0 + PLATE_SAG * Math.min(1, (x / (PW / 2 - PLATE_R)) ** 2);

  function drawKeypad(ctx: CanvasRenderingContext2D, c: (typeof KP)[keyof typeof KP]) {
    ctx.scale(PPM, PPM);
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, PW, PH);
    ctx.lineCap = ctx.lineJoin = "round";
    const poly = (pts: [number, number][]) => {
      ctx.beginPath();
      pts.forEach(([x, y], i: number) => {
        ctx[i ? "lineTo" : "moveTo"](kx(x), ky(y));
      });
    };
    // Polyline with every corner rounded, like the etched channels on the real plate.
    const round = (pts: [number, number][], r = 2.0) => {
      ctx.beginPath();
      ctx.moveTo(kx(pts[0][0]), ky(pts[0][1]));
      for (let i = 1; i < pts.length - 1; i++)
        ctx.arcTo(kx(pts[i][0]), ky(pts[i][1]), kx(pts[i + 1][0]), ky(pts[i + 1][1]), r);
      const [x, y] = pts[pts.length - 1];
      ctx.lineTo(kx(x), ky(y));
    };
    const circle = (x: number, y: number, r: number) => {
      ctx.beginPath();
      ctx.arc(kx(x), ky(y), r, 0, Math.PI * 2);
    };
    // Etched channels: a thin pale line between dark edges (albedo only), the pale line alone elsewhere.
    const etch = (shape: () => void) => {
      if (c.edge) {
        ctx.strokeStyle = c.edge;
        ctx.lineWidth = 0.8;
        shape();
        ctx.stroke();
      }
      ctx.strokeStyle = c.line;
      ctx.lineWidth = 0.4;
      shape();
      ctx.stroke();
    };
    const mirror = (pts: [number, number][]): [number, number][] => pts.map(([x, y]) => [-x, y]);
    // pocket edge, rounded like the plate
    ctx.strokeStyle = c.border;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    platePath(ctx);
    ctx.stroke();

    // All positions measured off photo 4900 against the plate's own edges (15.9 px/mm across, 16.1 down).
    // upper section: soft keys and menu are one U-∩-U meander with long smooth steps
    etch(() =>
      round([
        [-19.0, 34.8],
        [-19.0, 29.4],
        [-8.6, 29.4],
        [-4.9, 35.1],
        [4.3, 35.1],
        [8.0, 29.4],
        [19.15, 29.4],
        [19.15, 34.8],
      ]),
    );
    etch(() => circle(NAV.x, NAV.y, 10.5));
    for (const flipX of [false, true]) {
      // browser/send and messages/end brackets, divider in line with the nav centre
      const m = flipX ? mirror : (p: [number, number][]) => p;
      etch(() =>
        round(
          m([
            [-10.4, 27.4],
            [-18.85, 27.4],
            [-18.85, 10.9],
            [-10.4, 10.9],
          ]),
          1.5,
        ),
      );
      etch(() =>
        round(
          m([
            [-17.9, NAV.y],
            [-11.9, NAV.y],
          ]),
        ),
      );
    }
    // digit grid: each row line runs along the top of the side keys, takes a long S down under the middle key and
    // back up, with legs down the plate edges that stop ~1.9 mm short of the next line. No line under * and #.
    for (let r = 0; r < 4; r++) {
      const top = ROW_B[r],
        bot = ROW_B[r + 1];
      etch(() =>
        round([
          [-19.3, bot + 1.9],
          [-19.3, top],
          [-8.8, top],
          [-4.7, bot],
          [4.4, bot],
          [8.4, top],
          [19.3, top],
          [19.3, bot + 1.9],
        ]),
      );
    }

    // labels
    ctx.fillStyle = ctx.strokeStyle = c.line;
    for (const x of [-12.75, 12.6]) {
      circle(x, 33.4, 0.55);
      ctx.fill();
    } // soft key dots
    ctx.fillRect(kx(-2.1), ky(32.45), 3.8, 0.7); // menu
    // browser and messages icons are dark grey prints on the plate (photo), with lattice / fold detail
    ctx.strokeStyle = c.icon;
    ctx.lineWidth = 0.45;
    circle(-14.8, 23.3, 1.9);
    ctx.stroke(); // browser globe
    ctx.beginPath();
    ctx.ellipse(kx(-14.8), ky(23.3), 0.85, 1.9, 0, 0, Math.PI * 2);
    ctx.stroke();
    for (const dy of [-0.95, 0, 0.95]) {
      const hw = Math.sqrt(1.9 ** 2 - dy ** 2);
      poly([
        [-14.8 - hw, 23.3 + dy],
        [-14.8 + hw, 23.3 + dy],
      ]);
      ctx.stroke();
    }
    ctx.strokeRect(kx(12.65), ky(24.9), 3.6, 3.2); // messages: envelope with a Y fold
    poly([
      [12.65, 24.9],
      [14.45, 23.4],
      [16.25, 24.9],
    ]);
    ctx.stroke();
    poly([
      [14.45, 23.4],
      [14.45, 21.7],
    ]);
    ctx.stroke();
    ctx.strokeStyle = c.line;
    // canvas angles: 0 = right, -PI/2 = up
    const arc = (x: number, y: number, r: number, a0: number, a1: number, color: string, wdt: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = wdt;
      ctx.beginPath();
      ctx.arc(kx(x), ky(y), r, a0, a1);
      ctx.stroke();
    };
    // send (photo): bold green arc on the left, thinner one on the right, a ringed dot between
    arc(-14.8, 15.1, 1.8, Math.PI - 0.95, Math.PI + 0.95, c.send, 0.75);
    arc(-14.8, 15.1, 1.8, -0.95, 0.95, c.send, 0.45);
    arc(-14.8, 15.1, 0.95, 0, Math.PI * 2, c.send, 0.22);
    ctx.fillStyle = c.send;
    circle(-14.8, 15.1, 0.45);
    ctx.fill();
    // end: upper half-arc, lower half-arc and a bar down the middle, all red-orange
    arc(14.45, 15.1, 1.8, Math.PI + 0.3, Math.PI * 2 - 0.3, c.end, 0.75);
    arc(14.45, 15.1, 1.8, 0.3, Math.PI - 0.3, c.end, 0.3); // lower half-arc is a thin line
    ctx.strokeStyle = c.end;
    ctx.lineWidth = 0.6;
    poly([
      [14.45, 16.1],
      [14.45, 14.0],
    ]);
    ctx.stroke();

    // digits; letters sit just right of the digit in the left and middle columns, just left of it on the right
    ctx.fillStyle = ctx.strokeStyle = c.line;
    ctx.textBaseline = "middle";
    const digits = [
      ["1", "-.@"],
      ["2", "ABC"],
      ["3", "DEF"],
      ["4", "GHI"],
      ["5", "JKL"],
      ["6", "MNO"],
      ["7", "PQRS"],
      ["8", "TUV"],
      ["9", "WXYZ"],
      ["*", "_"],
      ["0", "+↑"],
      ["#", ""],
    ];
    const rowY = [5.5, -1.8, -8.8, -16.0];
    digits.forEach(([n, l], i) => {
      const col = i % 3,
        y = rowY[Math.floor(i / 3)];
      ctx.textAlign = "center";
      const star = n === "*"; // the plate's star is a bold digit-sized asterisk; the font's sits small and high
      ctx.font = `500 ${star ? 7 : 4.4}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      ctx.fillText(n, kx([-16.5, -0.4, 16.0][col]), ky(y - (star ? 1.3 : 0)));
      ctx.font = '600 1.3px "Helvetica Neue", Helvetica, Arial, sans-serif';
      ctx.textAlign = col === 2 ? "right" : "left";
      ctx.fillText(l, kx([-13.9, 1.9, 13.8][col]), ky(y + (i === 0 || i === 9 ? 0.2 : 0.9)));
    });
    ctx.lineWidth = 0.22; // shift icon before # (two overlapping squares)
    ctx.strokeRect(kx(10.0), ky(-15.3), 1.1, 1.1);
    ctx.strokeRect(kx(10.5), ky(-15.8), 1.1, 1.1);
  }
  // Polished plate (photo): blotchy mirror reflections and fine scratches. Vary the plate's roughness 0.1..0.5 with
  // smooth noise (the etched lines keep theirs), then add hairlines.
  function mottle(ctx: CanvasRenderingContext2D) {
    const { width: w, height: h } = ctx.canvas,
      img = ctx.getImageData(0, 0, w, h),
      d = img.data,
      n1 = valueNoise(5),
      n2 = valueNoise(17);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i + 2] > 200) d[i + 1] = 255 * (0.08 + 0.3 * n1(x / w, y / h) + 0.12 * n2(x / w, y / h)); // metal only
      }
    ctx.putImageData(img, 0, 0);
    scratches(ctx, w, h, 140, "rgba(0, 150, 255, 0.4)", 70);
  }
  const keypadTex = (mode: keyof typeof KP) =>
    canvasTex(
      PW * PPM,
      PH * PPM,
      (ctx: CanvasRenderingContext2D) => {
        drawKeypad(ctx, KP[mode]);
        if (mode === "orm") mottle(ctx);
      },
      mode !== "orm",
    );
  const keypadOrm = keypadTex("orm");
  const plateMat = new THREE.MeshPhysicalMaterial({
    map: keypadTex("albedo"),
    emissiveMap: keypadTex("glow"),
    emissive: 0xffffff,
    emissiveIntensity: 0,
    metalness: 0.82,
    roughness: 1,
    metalnessMap: keypadOrm,
    roughnessMap: keypadOrm,
    color: 0xf0f3f8,
  }); // lighter neutral silver mirror (photo)
  plateMat.userData = { glow: 0.8 };
  glowMats.push(plateMat);

  // ---------- phone structure ----------
  const phone = new THREE.Group();
  const base = new THREE.Group(); // keypad half
  phone.add(base);
  const hinge = new THREE.Group(); // rotates the flip about the x axis
  hinge.position.set(0, HINGE_Y, HZ);
  phone.add(hinge);
  const flip = new THREE.Group(); // screen half, modelled lying open-flat: y = distance from the hinge axis
  hinge.add(flip);

  function pressable(o: THREE.Object3D, data: Record<string, unknown>) {
    o.userData.press = { rest: o.position.clone(), quat: o.quaternion.clone(), ...data };
  }

  let baseBody: THREE.Mesh;
  // ---------- base body: one side profile (z, y) extruded across the width ----------
  const KEY_FACE = PY0 - 0.7,
    LIP_END = -30.7; // keypad face ends, lip panel ends (the chin ramp starts)
  const CHIN_TOP = -33.6,
    STRIP = 1.0; // chin top at the centre, 0.85 mm under the flip's bottom edge (-32.75); strip height (user crops)
  // Flip bottom corner: flipOutline's corner Bezier (ctrl (26.15, 75.6)) scaled about its control point by k,
  // k = 1 on the inner face and 0.72 on the outer face. d = depth below the flip's inner face (0..TF).
  const flipCornerK = (d: number) => 1 - 0.28 * THREE.MathUtils.clamp(d / TF, 0, 1);
  // y of the closed flip's bottom corner curve at |x|, for corner scale k
  function flipCornerY(ax: number, k: number) {
    const r = 6.9 * k,
      u = THREE.MathUtils.clamp((26.15 - ax) / r, 0, 1),
      t = 1 - Math.sqrt(u); // u = (1 - t)^2
    return HINGE_Y - (75.6 + 0.4 * k * u - r * t * t);
  }
  {
    const p = new THREE.Shape();
    p.moveTo(0, 40.6); // top of keypad face, just under the barrel
    p.lineTo(0, KEY_FACE); // keypad face
    p.lineTo(0.5, LIP_END); // shallow lip panel below the keypad (photo 4.webp: ~9 mm)
    p.quadraticCurveTo(0.5, CHIN_TOP, 5.6, CHIN_TOP); // J-shaped ramp down from the lip to the chin
    p.lineTo(GAP + TF, CHIN_TOP - STRIP); // chamfer: the thin light strip under the flip
    p.lineTo(GAP + TF, -43);
    p.quadraticCurveTo(GAP + TF, -49, GAP + TF - 6, -49); // big rounded chin end (side photos)
    p.lineTo(-T + 2, -49);
    p.quadraticCurveTo(-T, -49, -T, -47);
    p.lineTo(-T, 42.2);
    p.quadraticCurveTo(-T, 45.2, -T + 3, 45.2); // back panel top: the barrel shows above it (photo 4902)
    p.lineTo(-2.4, 45.2); // hidden inside the barrel
    p.lineTo(0, HINGE_Y);
    p.lineTo(0, 40.6);
    let g: THREE.BufferGeometry = extrude(p, W, 1.6, 106).rotateY(-Math.PI / 2); // profile x -> world z, extrusion -> world x
    // Bottom edge is an arc in the real phone: corners sit ~3 mm higher than the centre.
    const ss = THREE.MathUtils.smoothstep;
    g = warp(g, (v: THREE.Vector3) => {
      // back panel top edge (photo 4902): 45.0 at the corners, sloping to 43.5 at |x| 9.3, then a notch to 42.6 for the barrel
      if (v.y > 42.2 && v.z < -0.5) {
        const ax = Math.abs(v.x);
        const top =
          ax < 9.3
            ? THREE.MathUtils.lerp(42.6, 43.5, ss(ax, 8.6, 9.3))
            : THREE.MathUtils.lerp(43.5, 45.0, Math.min(1, (ax - 9.3) / 12.7));
        v.y -= (45.2 - top) * ss(v.y, 42.2, 45.2);
        return;
      }
      if (v.y < -38) v.y += 4 * (v.x / 26.5) ** 2 * Math.min(1, (-38 - v.y) / 11);
      else if (v.y < -22) {
        // Chin top runs parallel to the flip's curved bottom edge (same 1.8 mm sag, 0.85 mm gap). Only the raised front
        // part moves, so the low lip under the closed flip stays clear of it.
        const ax = Math.abs(v.x);
        // the lip panel's bottom edge (z 0.5) and everything below it curve with it, so the panel's bottom is a smile too
        const centre = v.y + 1.8 * Math.min(1, (ax / 21.15) ** 2) * (v.z > 0.3 && v.y < LIP_END + 0.01 ? 1 : 0);
        const e = ss(ax, 21.2, 21.7);
        if (e === 0) {
          v.y = centre;
          return;
        }
        // Ears: outside |x| 21.7 the chin fills the flip's rounded corner up to 0.4 mm under it, with a step at the strip end.
        const top = flipCornerY(ax, flipCornerK(v.z - GAP)) - 0.4;
        const ear = Math.max(v.y, Math.min(v.y + top - CHIN_TOP, top));
        v.y = centre + (ear - centre) * e;
      }
    });
    baseBody = mesh(g, alu, base);
  }
  // Hinge: base owns the two short outer knuckles (chrome end caps), the flip owns the long middle one.
  for (const s of [-1, 1]) {
    const k = mesh(new THREE.CylinderGeometry(BR, BR, 6, 48), alu, base, s * 23.2, HINGE_Y, HZ);
    k.rotation.z = Math.PI / 2;
    // end cap: polished ring, dark recess, two chrome bars running along the phone
    const cap = new THREE.Group();
    cap.position.set(s * 26.2, HINGE_Y, HZ);
    cap.rotation.y = (s * Math.PI) / 2;
    base.add(cap);
    mesh(disc(3.5, 2.5, 0.7), chrome, cap, 0, 0, 0.2);
    mesh(disc(2.5, 0, 0.3), darkMetal, cap, 0, 0, 0.1);
    for (const z of [-0.8, 0.8]) mesh(slab(1.0, 4.4, 0.6, 0.45, 0.2), chrome, cap, z, 0, 0.3);
  }
  mesh(slab(16, 1.7, 0.35, 0.8, 0.1), rubber, base, 0, 39.4, 0.1); // bumper pad under the barrel
  decal(new THREE.CircleGeometry(0.45, 20), black, base, 14.8, 39.0, 0.01); // mic hole
  decal(new THREE.CircleGeometry(0.3, 16), black, base, 21.9, PY0 - 0.6, 0.01);

  // grille on the chin ramp: 7 slots facing up and out
  // on the shallow lip just below the keypad, tilted to its slope. User photo: 7 straight dark-grey slots 0.8 x 3.9 mm,
  // 2.55 mm apart, 3.5..7.4 mm under the plate's bottom edge, ending just above the panel's bottom (photo 4.webp)
  const chinLift = (x: number) => 1.8 * Math.min(1, (x / 21.15) ** 2); // chin top and lip bottom follow the flip's curved edge
  const lipZ = (y: number, x = 0) => (y > KEY_FACE ? 0 : (0.5 * (KEY_FACE - y)) / (KEY_FACE - LIP_END - chinLift(x))); // lip surface
  const LIP_Y = PY0 - 5.45,
    LIP_Z = lipZ(LIP_Y) + 0.02;
  const micMat = new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.9 });
  for (let i = 0; i < 7; i++)
    decal(
      new THREE.ShapeGeometry(slotShape(0.8, 3.9)),
      micMat,
      base,
      (i - 3) * 2.55,
      LIP_Y,
      LIP_Z,
      -Math.atan2(0.5, KEY_FACE - LIP_END),
    );
  // back: battery-door seam, speaker slots, round plug, plain badge
  // Seams are thin dark tubes half sunk into the surface, so they read as grooves from any angle.
  const groove = (pts: number[][], r = 0.16) =>
    mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))), 96, r, 6),
      seam,
      base,
    );
  // battery door: its sides pinch in to the chin's side rails, its bottom edge bows down (-4.7 sides, -7.9 centre)
  // ends stop at x = 24.8, where the 1.6 mm rounded back edge starts, so they stay on the surface
  // lip panel outline (user crop 11): a fine groove up both sides, in line with the plate edges, and across the top just
  // under the plate, with rounded top corners. Its bottom is the crease where the chin ramp starts.
  {
    const hw = 21.5,
      r = 2.0,
      pts = [],
      yt = (x: number) => plateBottomY(x) - 0.55,
      ytc = yt(hw - r);
    for (let y = LIP_END + chinLift(hw) + 0.25; y < ytc - r; y += 0.5) pts.push([-hw, y]);
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI - (i * Math.PI) / 16;
      pts.push([-hw + r + r * Math.cos(a), ytc - r + r * Math.sin(a)]);
    }
    for (let x = -hw + r + 1; x < 0; x += 1) pts.push([x, yt(x)]);
    for (const [x, y] of [...pts].reverse()) pts.push([-x, y]);
    groove(
      pts.map(([x, y]) => [x, y, lipZ(y, x)]),
      0.09,
    );
  }
  // chin strip: a crisp line where the chamfer meets the chin face, and (closed only) the black gap under the flip edge
  // that the flip's shadow makes in the closed crop. The gap shade stands just behind the strip's top edge, so the flip
  // hides its top; it fades out as the phone opens, when the lit lip panel shows there instead (open crop).
  let gapShade: THREE.Mesh;
  {
    const xs = Array.from({ length: 29 }, (_, i) => -21.6 + (i * 43.2) / 28);
    const lift = chinLift;
    groove(
      xs.map((x) => [x, CHIN_TOP - STRIP + lift(x), GAP + TF - 0.05]),
      0.12,
    );
    const s = new THREE.Shape(xs.map((x) => new THREE.Vector2(x, CHIN_TOP + lift(x) - 0.02)));
    for (const x of [...xs].reverse()) s.lineTo(x, CHIN_TOP + 1.6 + lift(x));
    gapShade = decal(
      new THREE.ShapeGeometry(s),
      new THREE.MeshBasicMaterial({ color: 0x050506, transparent: true }),
      base,
      0,
      0,
      5.55,
    );
  }
  // battery door edge (photo 4902): runs out to the side edges at y -4.7 and sags to -8.3 in the middle
  groove(
    [24.9, 24, 20, 14.3, 8, 0, -8, -14.3, -20, -24, -24.9].map((x, i) => [
      x,
      [-4.7, -5.2, -6.4, -7.5, -8.0, -8.3][Math.min(i, 10 - i)],
      -T,
    ]),
  );
  const SIDE_SEAM_Z = -3.2;
  const probe = new THREE.Mesh(baseBody.geometry); // unparented copy, so rays work in base coordinates
  for (const sx of [-1, 1]) {
    // Side seams (photo 92003): one straight line from the chin end to the hinge just under the side keys, and a
    // diagonal leaving it at the USB port's hinge-side edge, sweeping up to the chin top. Points are (y, z) and get
    // projected onto the real side surface, so they follow the bevels instead of floating.
    const onSide = (yz: [number, number][]) =>
      yz
        .map(([y, z]) => {
          const hit = new THREE.Raycaster(
            new THREE.Vector3(sx * 40, y, z),
            new THREE.Vector3(-sx, 0, 0),
          ).intersectObject(probe)[0];
          return hit ? [hit.point.x, y, z] : null;
        })
        .filter((p) => p !== null);
    groove(
      onSide([
        [-43.2, SIDE_SEAM_Z],
        [-30, SIDE_SEAM_Z],
        [-10, SIDE_SEAM_Z],
        [15, SIDE_SEAM_Z],
        [40.5, SIDE_SEAM_Z],
      ]),
    );
    groove(
      onSide([
        [-18.5, SIDE_SEAM_Z],
        [-20.5, -2.9],
        [-22.2, -2.0],
        [-23.4, -0.7],
        [-23.8, -0.25],
      ]),
    ); // ends at the flip's slanted end
    // battery door meets the chin piece: short drop from the side seam to the back seam's end (photos 92003/92004)
    groove(
      onSide([
        [-4.4, SIDE_SEAM_Z],
        [-4.5, -5.2],
        [-4.6, -6.5],
        [-4.7, -6.9],
      ]),
    );
  }
  for (let i = 0; i < 7; i++)
    decal(new THREE.ShapeGeometry(slotShape(1.1, 6.0)), black, base, (i - 3) * 2.55, -39.7, -T - 0.01, 0, Math.PI);
  mesh(disc(2.8, 0, 0.5), rubber, base, 19.1, -32.8, -T);
  mesh(disc(5, 0, 0.3), brushed, base, 0, 22.1, -T - 0.05);
  // left side: mini-USB on the chin
  {
    const port = new THREE.Group();
    port.position.set(-W / 2, -24, SIDE_SEAM_Z - 1.4); // hangs just under the side seam (photo 92003)
    port.rotation.y = -Math.PI / 2; // part's own +z faces out of the left side; its x runs along the phone's -y... see below
    port.rotation.z = Math.PI / 2; // ...so turn it to lie lengthwise along the side
    base.add(port);
    const rim = roundedRect(8.2, 3.0, 0.7);
    rim.holes.push(roundedRect(7.2, 2.0, 0.4, new THREE.Path()));
    mesh(extrude(rim, 0.3, 0.08), chrome, port, 0, 0, 0.05); // polished rim
    decal(new THREE.ShapeGeometry(roundedRect(7.2, 2.0, 0.4)), black, port, 0, 0, 0.02); // dark opening
    mesh(new THREE.BoxGeometry(5.2, 0.5, 0.1), darkMetal, port, 0, 0.3, 0.04); // contact tongue
  }

  // side keys: long chrome lozenges near the top of the base
  function sideKey(name: string, len: number, y: number, side: number, dimple = false) {
    const k = mesh(slab(2.0, len, 1.3, 1, 0.4), chrome, base, side * (W / 2 + 0.2), y, -1.7);
    k.rotation.y = Math.PI / 2;
    // small dark centre dimple (photos 92003/92004) on the key's outward face
    if (dimple) decal(new THREE.PlaneGeometry(0.7, 1.4), darkMetal, k, 0, 0, side * 0.66, 0, side < 0 ? Math.PI : 0);
    pressable(k, { axis: new THREE.Vector3(-side, 0, 0), depth: 0.5, key: name });
  }
  sideKey("volume", 17.6, 25, -1, true); // volume: up or down by where it is pressed
  sideKey("ok", 10, 3.2, -1); // smart key
  sideKey("voice", 19, 25, 1, true); // voice / camera (photo 92004: y 15.5..34.5)

  // ---------- keypad ----------
  {
    // rounded plate; ShapeGeometry UVs are in mm, so map them to 0..1 across the plate
    const g = new THREE.ShapeGeometry(platePath(new THREE.Shape(), true), 12),
      uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / PW + 0.5, uv.getY(i) / PH + 0.5);
    decal(g, plateMat, base, PX0 + PW / 2, PY0 + PH / 2, 0.02).receiveShadow = true;
  }

  // Each key is a patch of the plate texture floating 0.15 mm above it; pressing pushes it straight in a little.
  function key(name: string, x: number, y: number, w: number, h: number) {
    y = KY(y);
    h *= KS;
    const g = new THREE.PlaneGeometry(w, h),
      uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (x - w / 2 + uv.getX(i) * w - PX0) / PW, (y - h / 2 + uv.getY(i) * h - PY0) / PH);
    const m = plateMat.clone();
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -4;
    m.userData = { glow: plateMat.userData.glow };
    glowMats.push(m);
    const k = mesh(g, m, base, x, y, 0.15);
    k.userData.decal = true;
    pressable(k, { axis: new THREE.Vector3(0, 0, -1), depth: 0.3, sink: true, key: name });
  }
  for (let i = 0; i < 12; i++) {
    const col = i % 3,
      r = Math.floor(i / 3);
    const top = ROW_B[r],
      bot = ROW_B[r + 1];
    key("123456789*0#"[i], [-14.05, -0.15, 13.9][col], (top + bot) / 2, col === 1 ? 9 : 10, top - bot - 0.4);
  }
  key("soft-l", -13.6, 32.3, 9.5, 4.6);
  key("soft-r", 13.6, 32.3, 9.5, 4.6);
  key("menu", -0.3, 32.3, 8.8, 4.6); // soft keys, menu
  key("browser", -14.6, 23.2, 7.8, 7.8);
  key("msg", 14.6, 23.2, 7.8, 7.8); // browser, messages
  key("send", -14.6, 15.0, 7.8, 7.6);
  key("end", 14.6, 15.0, 7.8, 7.6); // send, end

  // 5-way nav: matte grey ring and brushed centre button with a lit outline; both push straight in
  const navGlow = new THREE.MeshStandardMaterial({ color: 0xe6e8ea, emissive: 0x3d9bff, emissiveIntensity: 0 });
  navGlow.userData = { glow: 1.3 };
  glowMats.push(navGlow);
  const navRing = new THREE.Group();
  navRing.position.set(NAV.x, KY(NAV.y), NAV.z);
  base.add(navRing);
  // same mid-grey mirror tone as the plate (photo 4900), with light raised edges that glow with the backlight
  mesh(
    disc(9.4, 4.4, 0.35),
    new THREE.MeshPhysicalMaterial({ color: 0xc0c3c7, metalness: 0.82, roughness: 0.25 }),
    navRing,
    0,
    0,
    0.175,
  );
  for (const [a, b] of [
    [9.05, 9.4],
    [4.4, 4.7],
  ])
    decal(new THREE.RingGeometry(a, b, 64), navGlow, navRing, 0, 0, 0.36);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2,
      tri = new THREE.Shape().moveTo(0, 0.6).lineTo(0.55, -0.35).lineTo(-0.55, -0.35);
    decal(new THREE.ShapeGeometry(tri), navGlow, navRing, Math.sin(a) * 6.5, Math.cos(a) * 6.5, 0.36).rotation.z = -a;
  }
  pressable(navRing, { axis: new THREE.Vector3(0, 0, -1), depth: 0.2, key: "nav" }); // direction from where it is pressed
  const navCenter = new THREE.Group();
  navCenter.position.set(NAV.x, KY(NAV.y), NAV.z);
  base.add(navCenter);
  mesh(
    disc(4.2, 0, 0.45),
    new THREE.MeshPhysicalMaterial({
      color: 0xd5d8da,
      metalness: 0.45,
      roughness: 0.4,
      bumpMap: grain,
      bumpScale: 0.1,
    }),
    navCenter,
    0,
    0,
    0.225,
  ); // light satin disc (photo)
  decal(new THREE.RingGeometry(3.5, 3.85, 48), navGlow, navCenter, 0, 0, 0.46);
  decal(new THREE.CircleGeometry(0.45, 20), navGlow, navCenter, 0, 0, 0.46);
  pressable(navCenter, { axis: new THREE.Vector3(0, 0, -1), depth: 0.2, key: "ok" });

  // ---------- flip ----------
  const FZ = -HZ,
    OZ = FZ - TF; // inner and outer face, flip coordinates
  // Flip top edge at |x| (photo 4899): a low camera tab (flat to 6.6, 1.1 mm shoulders ending at ~9) on an edge that
  // slopes 1.2 mm down to the big top corners. Shared by the outline and the rounded hinge end, so the two always agree.
  const TOP_C = 19.15; // where the top corner curve starts
  function flipTopY(ax: number) {
    const ss = THREE.MathUtils.smoothstep;
    return -4 + 1.1 * ss(ax, 6.6, 9.2) + 1.2 * THREE.MathUtils.clamp((ax - 8) / (TOP_C - 8), 0, 1);
  }
  // Outer face z at (x, y) (side photo 92003): the flip stays full thickness and its hinge end rolls over in one even
  // 1.6 mm round that follows the top edge, camera tab included, so the tab is part of the body, not an island. Parabolic,
  // so there is no vertical tangent at the edge; fades out round the top corners.
  function flipRollZ(x: number, y: number) {
    const ax = Math.abs(x),
      R = 1.6 * (1 - THREE.MathUtils.smoothstep(ax, 18.5, 22));
    const d = Math.max(0, y - flipTopY(Math.min(ax, TOP_C)));
    return R < 0.05 || d >= R ? OZ : OZ + R * (1 - d / R) ** 2;
  }
  function flipOutline() {
    const s = new THREE.Shape(),
      hw = 26.15; // base shows a ~0.35 mm rail each side (photo 4899)
    s.moveTo(-TOP_C, flipTopY(TOP_C));
    for (let i = 1; i <= 154; i++) {
      const x = -TOP_C + (i * 2 * TOP_C) / 154;
      s.lineTo(x, flipTopY(Math.abs(x)));
    }
    const yc = flipTopY(TOP_C);
    s.quadraticCurveTo(hw, yc, hw, 4.9); // big top corners expose the base knuckles
    // bottom corners as on the inner face (bigger); the warp below shrinks them to the front-photo size on the outer face
    s.lineTo(hw, 75.6 - 6.9);
    s.quadraticCurveTo(hw, 75.6, hw - 6.9, 76.0);
    s.quadraticCurveTo(0, 79.5, -hw + 6.9, 76.0); // curved bottom edge, 77.7 mm at the centre
    s.quadraticCurveTo(-hw, 75.6, -hw, 75.6 - 6.9);
    s.lineTo(-hw, 4.9);
    s.quadraticCurveTo(-hw, yc, -TOP_C, yc);
    return s;
  }
  {
    let g: THREE.BufferGeometry = extrude(flipOutline(), TF, 0.6).translate(0, 0, FZ - TF / 2); // crisp edge like the photo
    // The flat faces have no inner vertices, so bending them tilts huge triangles; subdivide first so the bends are smooth.
    g = new TessellateModifier(0.7, 18).modify(g);
    // Round the outer hinge end so it rolls round the barrel; the camera tab in the middle stays full thickness.
    g = warp(g, (v: THREE.Vector3) => {
      // Slanted bottom corners (side photo 92003): seen from the side the flip's end runs on a diagonal, the outer
      // face reaching ~1.9 mm further toward the chin than the inner face. Scale the corner about its control point.
      // Blended in over a few mm so the face's inner vertices move continuously.
      const w = THREE.MathUtils.smoothstep(Math.abs(v.x), 17.5, 19.25) * THREE.MathUtils.smoothstep(v.y, 66.5, 68.7);
      if (w > 0) {
        const k = 1 - w * (1 - flipCornerK(FZ - v.z)),
          cx = Math.sign(v.x) * 26.15;
        v.x = cx + k * (v.x - cx);
        v.y = 75.6 + k * (v.y - 75.6);
      }
      // Thickness is squeezed proportionally to the rolled outer face, so the edge walls stay smooth.
      const outer = flipRollZ(v.x, v.y);
      if (outer !== OZ) v.z = FZ + ((v.z - FZ) * (FZ - outer)) / (FZ - OZ);
    });
    // Face normals come from the surface formula, not the triangles: welding gave edge vertices averaged (one even
    // inverted) normals (a dark spike), and the uneven tessellation made the rolled edge look blotchy.
    const p = g.attributes.position,
      n = g.attributes.normal,
      e = 0.01;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      if (Math.abs(z - FZ) < 1e-3) {
        n.setXYZ(i, 0, 0, 1);
        continue;
      }
      if (Math.abs(z - flipRollZ(x, y)) > 1e-4) continue; // not on the outer face
      const fx = (flipRollZ(x + e, y) - flipRollZ(x - e, y)) / (2 * e),
        fy = (flipRollZ(x, y + e) - flipRollZ(x, y - e)) / (2 * e);
      const l = Math.hypot(fx, fy, 1);
      n.setXYZ(i, fx / l, fy / l, -1 / l);
    }
    mesh(g, alu, flip);
  }
  mesh(new THREE.CylinderGeometry(BR, BR, 39.3, 48), alu, flip).rotation.z = Math.PI / 2; // middle knuckle

  // inner face
  {
    // grey glass window, y 8.6..71.1: its top edge follows the flip's curved top and dips round the badge (photo 4900)
    const s = new THREE.Shape(),
      hw = 21.85,
      b = 8.6,
      r = 2,
      tc = 69.6;
    s.moveTo(-hw + r, b);
    s.lineTo(hw - r, b);
    s.quadraticCurveTo(hw, b, hw, b + r);
    s.lineTo(hw, 63.5);
    s.quadraticCurveTo(hw, tc, hw - 7, 70.4); // big rounded top corners, ~65.6 high under the screws
    s.quadraticCurveTo(8, 71.2, 2.95, 71.1);
    s.absarc(0, 73.0, 3.5, -0.574, -Math.PI + 0.574, true); // notch under the badge
    s.quadraticCurveTo(-8, 71.2, -hw + 7, 70.4);
    s.quadraticCurveTo(-hw, tc, -hw, 63.5);
    s.lineTo(-hw, b + r);
    s.quadraticCurveTo(-hw, b, -hw + r, b);
    mesh(extrude(s, 0.3, 0.08), greyGlass, flip, 0, 0, FZ + 0.05);
  }
  mesh(slab(40.7, 55.2, 0.3, 1, 0.08), glass, flip, 0, 36.6, FZ + 0.06); // display glass
  // earpiece (user photo, 5.7 px/mm): four thin mesh-filled slots in narrow bright rims, following the arched top edge
  const earMesh = canvasTex(32, 32, (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = "#2b2d31";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#050506";
    for (let y = 4; y < h; y += 8)
      for (let x = 4; x < w; x += 8) {
        ctx.beginPath();
        ctx.arc(x, y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
  });
  earMesh.wrapS = earMesh.wrapT = THREE.RepeatWrapping;
  earMesh.repeat.set(0.6, 0.6); // ShapeGeometry UVs are in mm: one 4-hole tile per 1.7 mm
  const earMat = new THREE.MeshStandardMaterial({ map: earMesh, roughness: 0.9 });
  // Each slot is a band along one shallow arc that follows the top edge (centre (0, EAR_C), radius EAR_R, fitted to the
  // photo): square-cut at the end facing the badge, rounded at the outer end. xi/xo = inner/outer end x, t = half height.
  const EAR_C = -27.8,
    EAR_R = 100;
  function earSlot<S extends THREE.Path = THREE.Shape>(
    xi: number,
    xo: number,
    t: number,
    s: S = new THREE.Shape() as unknown as S,
  ) {
    const right = xo > xi,
      ai = Math.PI / 2 - Math.asin(xi / EAR_R),
      ao = Math.PI / 2 - Math.asin(xo / EAR_R);
    s.moveTo(Math.cos(ai) * (EAR_R + t), EAR_C + Math.sin(ai) * (EAR_R + t));
    s.absarc(0, EAR_C, EAR_R + t, ai, ao, right); // top edge
    s.absarc(Math.cos(ao) * EAR_R, EAR_C + Math.sin(ao) * EAR_R, t, ao, ao + (right ? -Math.PI : Math.PI), right); // round end
    s.absarc(0, EAR_C, EAR_R - t, ao, ai, !right); // bottom edge
    s.closePath(); // square inner end
    return s;
  }
  for (const [xi, xo, t] of [
    [5.0, 11.5, 0.6],
    [13.8, 18.1, 0.58],
  ])
    for (const sx of [-1, 1]) {
      const rim = earSlot(sx * (xi - 0.25), sx * (xo + 0.25), t + 0.25);
      rim.holes.push(earSlot(sx * xi, sx * xo, t, new THREE.Path()));
      mesh(extrude(rim, 0.15, 0.05), satin, flip, 0, 0, FZ + 0.08);
      decal(new THREE.ShapeGeometry(earSlot(sx * xi, sx * xo, t), 24), earMat, flip, 0, 0, FZ + 0.01);
    }
  // Round badge (user's own mark): satin disc with fine engraved lines, carrying a raised chrome K.
  const badgeTex = (bg: string) =>
    canvasTex(256, 256, (ctx: CanvasRenderingContext2D, w: number, h: number) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#b7babf";
      for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2); // fine engraved lines
    });
  // Stylised K, h mm tall: slim stem with slanted ends and two swept, tapering arms ending in sharp points.
  // Raised d mm with a rounded bevel so it catches the light like a pressed metal emblem.
  function kMark(h: number, d: number) {
    const P = (x: number, y: number): [number, number] => [x * h, y * h];
    const stem = new THREE.Shape();
    stem.moveTo(...P(-0.4, -0.5));
    stem.lineTo(...P(-0.22, -0.42));
    stem.lineTo(...P(-0.22, 0.42));
    stem.lineTo(...P(-0.4, 0.5));
    const up = new THREE.Shape();
    up.moveTo(...P(-0.22, 0.06));
    up.quadraticCurveTo(...P(0.05, 0.12), ...P(0.44, 0.52));
    up.quadraticCurveTo(...P(0.26, -0.02), ...P(-0.22, -0.08));
    const low = new THREE.Shape();
    low.moveTo(...P(-0.12, 0.0));
    low.quadraticCurveTo(...P(0.2, -0.04), ...P(0.44, -0.52));
    low.quadraticCurveTo(...P(-0.02, -0.2), ...P(-0.22, -0.06));
    return extrude([stem, up, low], d, Math.min(d * 0.4, h * 0.03));
  }
  mesh(disc(3.05, 0, 0.35), satin, flip, 0, 73.0, FZ + 0.175);
  decal(
    new THREE.CircleGeometry(3.0, 48),
    new THREE.MeshPhysicalMaterial({ map: badgeTex("#d4d7db"), metalness: 0.35, roughness: 0.45 }),
    flip,
    0,
    73.0,
    FZ + 0.36,
  );
  mesh(kMark(3.8, 0.4), chrome, flip, 0.1, 73.0, FZ + 0.55);
  decal(new THREE.RingGeometry(3.05, 3.3, 48), black, flip, 0, 73.0, FZ + 0.01);
  // header print on the grey glass
  const kotorola = canvasTex(1024, 112, (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.fillStyle = "#ffffff";
    ctx.font = `bold ${h * 0.72}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    ctx.letterSpacing = "3px";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // bold caps over ~70 % of the header width, slanted ~11 degrees
    ctx.translate(w / 2, h * 0.54);
    ctx.transform(1, 0, -0.2, 1, 0, 0);
    ctx.scale((w * 0.7) / ctx.measureText("KOTOROLA").width, 1);
    ctx.fillText("KOTOROLA", 0, 0);
  });
  decal(
    new THREE.PlaneGeometry(21.6, 2.36),
    new THREE.MeshStandardMaterial({ map: kotorola, transparent: true, roughness: 0.6 }),
    flip,
    0,
    65.7,
    FZ + 0.21,
  );
  for (const [x, y, r] of [
    [-21.6, 70.2, 1.05],
    [21.6, 70.2, 1.05],
    [-21.3, 7.4, 0.75],
    [21.3, 7.4, 0.75],
  ]) {
    // cross-head screws
    mesh(disc(r, 0, 0.2), satin, flip, x, y, FZ);
    for (const a of [0, Math.PI / 2])
      decal(new THREE.PlaneGeometry(r * 1.1, 0.14), seam, flip, x, y, FZ + 0.11).rotation.z = a + 0.4;
  }
  mesh(slab(16.8, 2, 0.4, 0.9, 0.1), rubber, flip, 0, 5.6, FZ + 0.1); // bumper pad

  // Main screen 2.2" 176x220: the phone OS (razr-draw.ts) draws into screenCanvas.
  const screenCanvas = Object.assign(document.createElement("canvas"), { width: 352, height: 440 });
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
  const screen = decal(new THREE.PlaneGeometry(34.9, 43.6), screenMat, flip, 0, 37.2, FZ + 0.215);
  screen.raycast = THREE.Mesh.prototype.raycast; // clickable: a click wakes the backlight

  // outer face: rotation.x = PI so +y in the part's own coordinates is "up" when the phone is closed
  const outer = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number, lift: number, x = 0) => {
    const m = mesh(geo, mat, flip, x, y, OZ - lift);
    m.rotation.x = Math.PI;
    return m;
  };
  {
    // camera window (photo 4899): trapezoid 12.4 wide at the top, 14.6 at the bottom, 8.7 tall, 1.6 under the tab top
    const cam = new THREE.Shape(),
      r = 0.8,
      ht = 4.35,
      wt = 6.2,
      wb = 7.3;
    cam.moveTo(-wt + r, ht);
    cam.lineTo(wt - r, ht);
    cam.quadraticCurveTo(wt, ht, wt + 0.1, ht - r);
    cam.lineTo(wb - 0.1, -ht + r);
    cam.quadraticCurveTo(wb, -ht, wb - r, -ht);
    cam.lineTo(-wb + r, -ht);
    cam.quadraticCurveTo(-wb, -ht, -wb + 0.1, -ht + r);
    cam.lineTo(-wt - 0.1, ht - r);
    cam.quadraticCurveTo(-wt, ht, -wt + r, ht);
    outer(extrude(cam, 0.3, 0.08), glass, 1.95, 0.0);
  }
  {
    // lens 3.8 under the window top: dark glass with two thin grey rings and a small bright centre
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x70747a, metalness: 0.6, roughness: 0.3 });
    outer(disc(2.2, 0, 0.3), glass, 1.4, 0.05);
    for (const [a, b] of [
      [1.5, 1.65],
      [0.9, 1.0],
    ])
      outer(new THREE.RingGeometry(a, b, 48), ringMat, 1.4, 0.21).userData.decal = true;
    outer(
      new THREE.CircleGeometry(0.35, 24),
      new THREE.MeshStandardMaterial({ color: 0xa8acb2, roughness: 0.2 }),
      1.4,
      0.21,
    ).userData.decal = true;
    // white print under the lens (photo 4899): 8.6 mm wide, ~1 mm caps
    const camText = canvasTex(512, 64, (ctx: CanvasRenderingContext2D, w: number, h: number) => {
      ctx.fillStyle = "#f2f2f2";
      ctx.font = `bold ${h * 0.9}px Arial, Helvetica, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("VGA ZOOM 4X", w / 2, h * 0.54, w * 0.98);
    });
    outer(
      new THREE.PlaneGeometry(8.6, 1.08),
      new THREE.MeshStandardMaterial({ map: camText, transparent: true, roughness: 0.6 }),
      5.0,
      0.16,
    ).userData.decal = true;
  }
  {
    const s = new THREE.Shape(),
      hw = 19.3,
      top = 15,
      bot = -15,
      r = 1.6; // external display window, bottom edge bows down
    s.moveTo(-hw + r, top);
    s.lineTo(hw - r, top);
    s.quadraticCurveTo(hw, top, hw, top - r);
    s.lineTo(hw, bot + 2.6);
    s.quadraticCurveTo(hw, bot + 1.4, hw - r, bot + 1.3);
    s.quadraticCurveTo(0, bot - 1.3, -hw + r, bot + 1.3);
    s.quadraticCurveTo(-hw, bot + 1.4, -hw, bot + 2.6);
    s.lineTo(-hw, top - r);
    s.quadraticCurveTo(-hw, top, -hw + r, top);
    outer(extrude(s, 0.3, 0.08), glass, 29.95, 0.0);
  }
  outer(disc(5.2, 0, 0.2), satin, 58.4, 0.02); // outer badge: fine engraved lines with the K
  outer(
    new THREE.CircleGeometry(5.1, 64),
    new THREE.MeshPhysicalMaterial({ map: badgeTex("#dcdcd7"), metalness: 0.3, roughness: 0.45 }),
    58.4,
    0.13,
  ).userData.decal = true;
  outer(kMark(6.4, 0.5), chrome, 58.4, 0.38, 0.15);
  outer(new THREE.ShapeGeometry(arcBand(7.3, 0.5, 1.2), 24), black, 72, 0.01).userData.decal = true; // speaker "smile"
  const cliCanvas = Object.assign(document.createElement("canvas"), { width: 192, height: 160 }); // 96x80 at 2x
  const cliTex = new THREE.CanvasTexture(cliCanvas);
  cliTex.colorSpace = THREE.SRGBColorSpace;
  const cli = outer(
    new THREE.PlaneGeometry(20.6, 17.4),
    new THREE.MeshBasicMaterial({ map: cliTex, toneMapped: false }),
    30.55,
    0.16,
  );
  cli.userData.decal = true;
  pressable(screen, { screen: true });
  pressable(cli, { screen: true });
  // A double press on the keypad never toggles: the plate itself isn't raycast, so a hit between keys lands on the base body.
  function onKeypad(hit: THREE.Intersection) {
    let o: THREE.Object3D | null = hit.object;
    while (o && o !== base && o !== flip) o = o.parent;
    const p = base.worldToLocal(hit.point.clone());
    return o === base && p.x > PX0 && p.x < PX0 + PW && p.y > PY0 && p.y < PY0 + PH && p.z > -0.5;
  }
  return {
    phone,
    base,
    flip,
    hinge,
    screen,
    screenMat,
    screenCanvas,
    screenTex,
    cli,
    cliCanvas,
    cliTex,
    glowMats,
    gapShade,
    onKeypad,
  };
}
