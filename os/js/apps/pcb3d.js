// 3D view of a KiCad board built straight from the .kicad_pcb file (like KiCad's
// Alt+3). Board outline and holes, solder mask in the board's own colour, copper
// tracks/zones/vias, pads, silkscreen lines and component bodies whose size comes
// from each footprint's courtyard. The real component 3D models live in KiCad's
// libraries, not in the repos, so bodies are simple shapes chosen by footprint name.
import { h, icon, fmtSize } from "../util.js";
import { rawUrl } from "../vfs.js";
import { fetchBytes } from "./viewers.js";
import { view3d } from "./model.js";

export function openPcb3d(os, node, { step } = {}) {
  return view3d(os, {
    title: `${node.name} — 3D view`, footer: `${node.name} · generated from the KiCad file`, icon: "chip",
    async load(THREE, say) {
      say(`<div class="spin"></div><p>Downloading ${fmtSize(node.meta.size)}…</p>`);
      const bytes = await fetchBytes(rawUrl(node.meta), (got) => say(`<div class="spin"></div><p>Downloading ${fmtSize(got)}…</p>`), node.meta.size);
      say('<div class="spin"></div><p>Building the board…</p>');
      await new Promise((r) => setTimeout(r, 30));
      return buildBoard(THREE, parse(new TextDecoder().decode(bytes)));
    },
    tools: () => step ? [h("button", { class: "vw-btn", title: "The exported STEP model from the repository", onclick: () => os.openPath(step.parts),
      html: icon("cube", 14) + `<span>Exported STEP (${fmtSize(step.node.meta.size)})</span>` })] : [],
  });
}

// ── S-expressions ────────────────────────────────────────────────────────────
export function parse(src) {
  const stack = [[]];
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src.charCodeAt(i);
    if (c === 40) { const l = []; stack[stack.length - 1].push(l); stack.push(l); i++; }
    else if (c === 41) { stack.pop(); i++; }
    else if (c <= 32) i++;
    else if (c === 34) {
      let j = i + 1, start = j, s = "";
      while (j < n && src.charCodeAt(j) !== 34) {
        if (src.charCodeAt(j) === 92) { s += src.slice(start, j) + src[j + 1]; j += 2; start = j; } else j++;
      }
      stack[stack.length - 1].push(s + src.slice(start, j));
      i = j + 1;
    } else {
      let j = i;
      while (j < n) { const d = src.charCodeAt(j); if (d <= 32 || d === 40 || d === 41) break; j++; }
      const t = src.slice(i, j);
      const num = +t;
      stack[stack.length - 1].push(t !== "" && !Number.isNaN(num) ? num : t);
      i = j;
    }
  }
  const root = stack[0][0];
  if (!Array.isArray(root) || !/^(kicad_pcb)$/.test(root[0])) throw new Error("This doesn't look like a KiCad board file.");
  return root;
}
const isL = (x, name) => Array.isArray(x) && x[0] === name;
const kid = (l, name) => l.find((x) => isL(x, name));
const kids = (l, name) => l.filter((x) => isL(x, name));
const xy = (l, name) => { const k = kid(l, name); return k ? [k[1], k[2]] : null; };
const layerOf = (l) => kid(l, "layer")?.[1] ?? null;
const strokeW = (l) => { const s = kid(l, "stroke"); return (s ? kid(s, "width") : kid(l, "width"))?.[1] || 0.12; };

// ── geometry helpers ─────────────────────────────────────────────────────────
function circle3(a, b, c) {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-9) return null;
  const A = a[0] ** 2 + a[1] ** 2, B = b[0] ** 2 + b[1] ** 2, C = c[0] ** 2 + c[1] ** 2;
  return [(A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d, (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d];
}
const TAU = Math.PI * 2;
const norm = (a) => ((a % TAU) + TAU) % TAU;
function arcPts(s, m, e) {
  const c = circle3(s, m, e);
  if (!c) return [s, e];
  const r = Math.hypot(s[0] - c[0], s[1] - c[1]);
  const a0 = Math.atan2(s[1] - c[1], s[0] - c[0]), am = Math.atan2(m[1] - c[1], m[0] - c[0]), a1 = Math.atan2(e[1] - c[1], e[0] - c[0]);
  let sw = norm(a1 - a0);
  if (norm(am - a0) > sw) sw -= TAU;
  const n = Math.max(6, Math.ceil(Math.abs(sw) / (Math.PI / 24)));
  const out = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (sw * i) / n; out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
  return out;
}
function circlePts(c, r, n = 40) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = (TAU * i) / n; out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); }
  return out;
}
/** A graphic item → { pts, closed } in its own coordinates. */
function shapeOf(item) {
  const t = String(item[0]).replace(/^(gr_|fp_)/, "");
  if (t === "line") { const s = xy(item, "start"), e = xy(item, "end"); return s && e ? { pts: [s, e], closed: false } : null; }
  if (t === "rect") {
    const a = xy(item, "start"), b = xy(item, "end");
    return a && b ? { pts: [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]], closed: true } : null;
  }
  if (t === "circle") {
    const c = xy(item, "center"), e = xy(item, "end");
    return c && e ? { pts: circlePts(c, Math.hypot(e[0] - c[0], e[1] - c[1])), closed: true } : null;
  }
  if (t === "arc") {
    const s = xy(item, "start"), m = xy(item, "mid"), e = xy(item, "end");
    if (s && m && e) return { pts: arcPts(s, m, e), closed: false };
    const ang = kid(item, "angle")?.[1]; // KiCad 5: start = centre, end = arc start
    if (s && e && ang != null) {
      const r = Math.hypot(e[0] - s[0], e[1] - s[1]), a0 = Math.atan2(e[1] - s[1], e[0] - s[0]), sw = (ang * Math.PI) / 180;
      const n = Math.max(6, Math.ceil(Math.abs(sw) / (Math.PI / 24)));
      return { pts: Array.from({ length: n + 1 }, (_, i) => [s[0] + r * Math.cos(a0 + (sw * i) / n), s[1] + r * Math.sin(a0 + (sw * i) / n)]), closed: false };
    }
    return null;
  }
  if (t === "poly") { const p = kid(item, "pts"); return p ? { pts: kids(p, "xy").map((q) => [q[1], q[2]]), closed: true } : null; }
  return null;
}
const area = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] - p[i][0]) * (p[j][1] + p[i][1]); return a / 2; };
const near = (a, b) => Math.abs(a[0] - b[0]) < 0.02 && Math.abs(a[1] - b[1]) < 0.02;
function chain(shapes) {
  const loops = shapes.filter((s) => s.closed).map((s) => s.pts);
  const open = shapes.filter((s) => !s.closed).map((s) => s.pts.slice());
  while (open.length) {
    let cur = open.pop(), grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const s = open[i], end = cur[cur.length - 1], beg = cur[0];
        if (near(end, s[0])) cur = cur.concat(s.slice(1));
        else if (near(end, s[s.length - 1])) cur = cur.concat(s.slice(0, -1).reverse());
        else if (near(beg, s[s.length - 1])) cur = s.slice(0, -1).concat(cur);
        else if (near(beg, s[0])) cur = s.slice(1).reverse().concat(cur);
        else continue;
        open.splice(i, 1); grew = true; break;
      }
    }
    if (cur.length > 3 && near(cur[0], cur[cur.length - 1])) loops.push(cur.slice(0, -1));
  }
  return loops;
}

// ── colours and component bodies ─────────────────────────────────────────────
const MASK = { green: 0x1d5c34, red: 0x8c1d1d, blue: 0x1c3d85, black: 0x141414, white: 0xe6e6e6, yellow: 0xb59b18, purple: 0x4a2a78, "matte black": 0x141414 };
function colorFrom(name, fallback) {
  if (!name) return fallback;
  const hex = /^#([0-9a-f]{6})/i.exec(name);
  if (hex) return parseInt(hex[1], 16);
  return MASK[String(name).toLowerCase()] ?? fallback;
}
const BODY = [
  [/MountingHole|TestPoint|Fiducial|Logo|Symbol|NetTie|SolderJumper|kibuzzard|Graphic|Jumper_.*Pad|^Pad_|Hole/i, null],
  [/PinHeader/i, { kind: "header", h: 2.5, c: 0x1c1c1c }],
  [/PinSocket/i, { h: 8.5, c: 0x1c1c1c }],
  [/TerminalBlock|Phoenix|Screw|DIBO|DB2ERC|DB128|KF301|KF128/i, { h: 10, c: 0x2f8a46 }],
  [/RJ45|RJ11|Ethernet|MagJack/i, { h: 13, c: 0xc4c4c4 }],
  [/USB/i, { h: 3.2, c: 0xc4c4c4 }],
  [/Relay/i, { h: 15, c: 0x1e3f8a }],
  [/ESP32|WROOM|WROVER|RF_Module|Raspberry|RPi|Pico|Arduino|XIAO|M5Stack|Stamp|AtomS3|_Module/i, { h: 3, c: 0xbfc1c4 }],
  [/Display|OLED|LCD|TFT/i, { h: 3.5, c: 0x101010 }],
  [/Battery|CR20|18650/i, { h: 5, c: 0x2a2a2a }],
  [/Buzzer|Speaker/i, { h: 9, c: 0x161616, kind: "cyl" }],
  [/Crystal|Oscillator|HC49|XTAL/i, { h: 1.2, c: 0xbdbdbd }],
  [/Potentiometer|Trimmer/i, { h: 5, c: 0x2a52a8 }],
  [/TO-220/i, { h: 9, c: 0x202020 }],
  [/TO-92/i, { h: 4.5, c: 0x202020 }],
  [/SW_|SW-|Button|Switch|Tactile|Push|MSK12/i, { h: 3.5, c: 0x2b2b2b }],
  [/JST|Molex|Conn|Connector|Header|IDC/i, { h: 6, c: 0xeeeeea }],
  [/^(LED|D_LED)|LED_/i, { h: 0.7, c: 0xf0f0e8 }],
  [/^(R|RN|RS)_|Resistor/i, { h: 0.45, c: 0x1b1b1b }],
  [/^C_|Capacitor/i, { h: 0.7, c: 0xb48f5c }],
  [/^L_|Inductor|Choke|Ferrite/i, { h: 2, c: 0x3a3a3a }],
  [/^D_|Diode|SOD|SMA|SMB|SMC/i, { h: 1, c: 0x1e1e1e }],
  [/Fuse/i, { h: 0.9, c: 0x6a6a6a }],
  [/QFN|DFN|SON|LGA|BGA/i, { h: 0.9, c: 0x222222 }],
  [/SOT|SOIC|SOP|SSOP|TSSOP|MSOP|QFP|TO-2|DPAK|PowerPAK/i, { h: 1.3, c: 0x222222 }],
];
function bodyStyle(name) {
  const elec = /CP?_Elec_([\d.]+)x([\d.]+)/i.exec(name);
  if (elec) return { kind: "cyl", d: +elec[1], h: +elec[2], c: 0xc0c3c7 };
  const rad = /CP_Radial_D([\d.]+)mm/i.exec(name);
  if (rad) return { kind: "cyl", d: +rad[1], h: +rad[1] * 1.5, c: 0x1f2340 };
  for (const [re, st] of BODY) if (re.test(name)) return st;
  return { h: 1.5, c: 0x2a2a2a };
}

// ── board builder ────────────────────────────────────────────────────────────
function buildBoard(THREE, root) {
  const t = kid(kid(root, "general") || [], "thickness")?.[1] || 1.6;
  const stack = kid(kid(root, "setup") || [], "stackup");
  const stackColor = (ln) => stack && kid(kids(stack, "layer").find((l) => l[1] === ln) || [], "color")?.[1];
  const maskC = colorFrom(stackColor("F.Mask"), MASK.green);
  const silkC = colorFrom(stackColor("F.SilkS") || stackColor("F.Silkscreen"), 0xf2f2f2);
  const top = t / 2;

  const edge = [], silk = [], pads = [], holes = [], bodies = [], pins = [];
  const isEdge = (l) => l === "Edge.Cuts";
  const isSilk = (l) => /^[FB]\.(SilkS|Silkscreen)$/.test(l || "");
  const isCrt = (l) => /^[FB]\.(CrtYd|Courtyard)$/.test(l || "");
  const isFab = (l) => /^[FB]\.(Fab)$/.test(l || "");

  // board-level graphics
  for (const it of root) {
    if (!Array.isArray(it) || !/^gr_/.test(it[0])) continue;
    const ln = layerOf(it), s = shapeOf(it);
    if (!s) continue;
    if (isEdge(ln)) edge.push(s);
    else if (isSilk(ln)) silk.push({ ...s, w: strokeW(it), bottom: ln[0] === "B" });
  }

  // footprints
  for (const fp of [...kids(root, "footprint"), ...kids(root, "module")]) {
    const at = kid(fp, "at") || ["at", 0, 0, 0];
    const fx = at[1], fy = at[2], fa = ((at[3] || 0) * Math.PI) / 180;
    const cos = Math.cos(fa), sin = Math.sin(fa);
    const T = (p) => [fx + p[0] * cos + p[1] * sin, fy - p[0] * sin + p[1] * cos];
    const bottom = layerOf(fp) === "B.Cu";
    const name = String(fp[1] || "").split(":").pop();
    const crt = [], fab = [], padLocal = [];
    for (const it of fp) {
      if (!Array.isArray(it)) continue;
      if (/^fp_/.test(it[0])) {
        const ln = layerOf(it), s = shapeOf(it);
        if (!s) continue;
        if (isEdge(ln)) edge.push({ ...s, pts: s.pts.map(T) });
        else if (isSilk(ln)) silk.push({ ...s, pts: s.pts.map(T), w: strokeW(it), bottom: ln[0] === "B" });
        else if (isCrt(ln)) crt.push(...s.pts);
        else if (isFab(ln)) fab.push(...s.pts);
      } else if (it[0] === "pad") {
        const pat = kid(it, "at"); if (!pat) continue;
        const size = kid(it, "size") || ["size", 0, 0];
        const layers = (kid(it, "layers") || []).slice(1).map(String);
        const type = String(it[2]), shape = String(it[3]);
        const [x, y] = T([pat[1], pat[2]]);
        const rot = ((pat[3] || 0) * Math.PI) / 180;
        padLocal.push([pat[1] - size[1] / 2, pat[2] - size[2] / 2], [pat[1] + size[1] / 2, pat[2] + size[2] / 2]);
        const onF = layers.some((l) => /^(F|\*|F&B)\.Cu$/.test(l)), onB = layers.some((l) => /^(B|\*|F&B)\.Cu$/.test(l));
        const masked = layers.some((l) => /\.Mask$/.test(l));
        if (type !== "np_thru_hole" && masked && size[1] > 0) pads.push({ x, z: y, rot, w: size[1], h: size[2], shape, onF, onB });
        const dr = kid(it, "drill");
        if (dr) {
          const d = typeof dr[1] === "number" ? dr[1] : Math.min(dr[2] || 0, dr[3] || dr[2] || 0);
          if (d > 0) holes.push({ x, y, r: d / 2, plated: type === "thru_hole" });
        }
        if (/PinHeader/i.test(name) && type === "thru_hole") pins.push({ x, y, bottom });
      }
    }
    const attr = kid(fp, "attr");
    if (attr && attr.includes("board_only")) continue;
    const st = bodyStyle(name);
    if (!st || !padLocal.length) continue;
    const pts = crt.length ? crt : fab.length ? fab : padLocal;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const shrink = crt.length ? 0.25 : 0;
    const bw = Math.max(0.3, x1 - x0 - 2 * shrink), bh = Math.max(0.3, y1 - y0 - 2 * shrink);
    bodies.push({ ...st, at: T([(x0 + x1) / 2, (y0 + y1) / 2]), w: bw, d: bh, dia: st.d || Math.min(bw, bh), rot: fa, bottom });
  }

  // board outline
  let loops = chain(edge).filter((l) => l.length >= 3);
  if (!loops.length) {
    const all = [...pads.map((p) => [p.x, p.z]), ...bodies.map((b) => b.at)];
    if (!all.length) throw new Error("No board outline (Edge.Cuts) found.");
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const [a, b, c, d] = [Math.min(...xs) - 3, Math.min(...ys) - 3, Math.max(...xs) + 3, Math.max(...ys) + 3];
    loops = [[[a, b], [c, b], [c, d], [a, d]]];
  }
  loops.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  const toV = (p) => new THREE.Vector2(p[0], p[1]);
  const shape = new THREE.Shape(loops[0].map(toV));
  for (const l of loops.slice(1)) shape.holes.push(new THREE.Path(l.map(toV)));
  const bigHoles = holes.filter((hl) => hl.r >= 0.6).sort((a, b) => b.r - a.r).slice(0, 600);
  for (const hl of bigHoles) { const p = new THREE.Path(); p.absarc(hl.x, hl.y, hl.r, 0, TAU, true); shape.holes.push(p); }
  const boardGeo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 10 });
  boardGeo.rotateX(Math.PI / 2); // shape (x, y) → three (x, z); extrusion goes down
  boardGeo.translate(0, top, 0);

  const group = new THREE.Group();
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0, ...o });
  const maskMat = M(maskC, { roughness: 0.45 });
  group.add(new THREE.Mesh(boardGeo, [maskMat, M(0xcdbb84, { roughness: 0.8 })]));

  const copperUnder = new THREE.Color(maskC).offsetHSL(0, 0.02, 0.07);
  const gold = M(0xd6b25a, { metalness: 0.55, roughness: 0.35 });
  const dummy = new THREE.Object3D();
  const box = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
  const instanced = (geo, mat, items, set) => {
    if (!items.length) return;
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => { set(it); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
    group.add(im);
  };
  const reset = () => { dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); };

  // tracks (copper under the mask)
  const segs = [];
  for (const s of kids(root, "segment")) {
    const a = xy(s, "start"), b = xy(s, "end"), ln = layerOf(s);
    if (a && b && (ln === "F.Cu" || ln === "B.Cu")) segs.push({ a, b, w: kid(s, "width")?.[1] || 0.25, y: ln === "F.Cu" ? top + 0.018 : -top - 0.018 });
  }
  for (const s of kids(root, "arc")) {
    const a = xy(s, "start"), m = xy(s, "mid"), b = xy(s, "end"), ln = layerOf(s);
    if (!(a && m && b && (ln === "F.Cu" || ln === "B.Cu"))) continue;
    const p = arcPts(a, m, b), w = kid(s, "width")?.[1] || 0.25;
    for (let i = 1; i < p.length; i++) segs.push({ a: p[i - 1], b: p[i], w, y: ln === "F.Cu" ? top + 0.018 : -top - 0.018 });
  }
  const traceMat = M(copperUnder, { roughness: 0.4 });
  instanced(box, traceMat, segs, (s) => {
    reset();
    const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1];
    dummy.position.set((s.a[0] + s.b[0]) / 2, s.y, (s.a[1] + s.b[1]) / 2);
    dummy.rotation.y = Math.atan2(-dz, dx);
    dummy.scale.set(Math.hypot(dx, dz) || 0.001, 0.03, s.w);
  });
  instanced(cyl, traceMat, segs.flatMap((s) => [{ p: s.a, w: s.w, y: s.y }, { p: s.b, w: s.w, y: s.y }]), (c) => {
    reset(); dummy.position.set(c.p[0], c.y, c.p[1]); dummy.scale.set(c.w, 0.03, c.w);
  });

  // zones (filled copper pours), merged into one mesh per side
  for (const side of ["F.Cu", "B.Cu"]) {
    const pos = [];
    const y = side === "F.Cu" ? top + 0.012 : -top - 0.012;
    let budget = 400000;
    for (const z of kids(root, "zone")) for (const fpoly of kids(z, "filled_polygon")) {
      if (layerOf(fpoly) !== side) continue;
      const pts = kids(kid(fpoly, "pts") || [], "xy").map((q) => new THREE.Vector2(q[1], q[2]));
      if (pts.length < 3 || (budget -= pts.length) < 0) continue;
      for (const tri of THREE.ShapeUtils.triangulateShape(pts, [])) for (const k of tri) pos.push(pts[k].x, y, pts[k].y);
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      group.add(new THREE.Mesh(g, M(copperUnder, { roughness: 0.42, side: THREE.DoubleSide })));
    }
  }

  // vias: tented rings plus a dark drill
  const vias = kids(root, "via").map((v) => ({ p: xy(v, "at"), s: kid(v, "size")?.[1] || 0.6, d: kid(v, "drill")?.[1] || 0.3 })).filter((v) => v.p);
  instanced(cyl, traceMat, vias.flatMap((v) => [{ ...v, y: top + 0.02 }, { ...v, y: -top - 0.02 }]), (v) => {
    reset(); dummy.position.set(v.p[0], v.y, v.p[1]); dummy.scale.set(v.s, 0.04, v.s);
  });
  const dark = M(0x0b0b0b);
  instanced(cyl, dark, vias, (v) => { reset(); dummy.position.set(v.p[0], 0, v.p[1]); dummy.scale.set(v.d, t + 0.1, v.d); });

  // pads (exposed copper)
  const padItems = pads.flatMap((p) => [p.onF ? { ...p, lvl: top + 0.03 } : null, p.onB ? { ...p, lvl: -top - 0.03 } : null]).filter(Boolean);
  const isRound = (p) => p.shape === "circle" || p.shape === "oval";
  instanced(box, gold, padItems.filter((p) => !isRound(p)), (p) => {
    reset(); dummy.position.set(p.x, p.lvl, p.z); dummy.rotation.y = p.rot; dummy.scale.set(p.w, 0.035, p.h);
  });
  instanced(cyl, gold, padItems.filter(isRound), (p) => {
    reset(); dummy.position.set(p.x, p.lvl, p.z); dummy.rotation.y = p.rot; dummy.scale.set(p.w, 0.035, p.shape === "circle" ? p.w : p.h);
  });
  // drills of plated holes too small to cut, and all NPTH smaller than the cut limit
  instanced(cyl, dark, holes.filter((hl) => hl.r < 0.6), (hl) => { reset(); dummy.position.set(hl.x, 0, hl.y); dummy.scale.set(hl.r * 2, t + 0.12, hl.r * 2); });
  // plated rings inside the big holes
  instanced(new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 1, true), M(0xd6b25a, { metalness: 0.55, roughness: 0.35, side: THREE.DoubleSide }),
    bigHoles.filter((hl) => hl.plated), (hl) => { reset(); dummy.position.set(hl.x, 0, hl.y); dummy.scale.set(hl.r * 2, t + 0.02, hl.r * 2); });

  // silkscreen lines
  const silkSegs = [];
  for (const s of silk) {
    const p = s.closed ? [...s.pts, s.pts[0]] : s.pts;
    for (let i = 1; i < p.length; i++) silkSegs.push({ a: p[i - 1], b: p[i], w: s.w, y: s.bottom ? -top - 0.045 : top + 0.045 });
  }
  instanced(box, M(silkC, { roughness: 0.7 }), silkSegs, (s) => {
    reset();
    const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1];
    dummy.position.set((s.a[0] + s.b[0]) / 2, s.y, (s.a[1] + s.b[1]) / 2);
    dummy.rotation.y = Math.atan2(-dz, dx);
    dummy.scale.set((Math.hypot(dx, dz) || 0.001) + s.w, 0.01, s.w);
  });

  // component bodies
  const mats = new Map();
  const matFor = (c) => (mats.has(c) || mats.set(c, M(c, c === 0xc4c4c4 || c === 0xbfc1c4 || c === 0xc0c3c7 || c === 0xbdbdbd ? { metalness: 0.5, roughness: 0.35 } : {})), mats.get(c));
  for (const b of bodies) {
    const geo = b.kind === "cyl" ? cyl : box;
    const m = new THREE.Mesh(geo, matFor(b.c));
    const hgt = b.h;
    m.position.set(b.at[0], b.bottom ? -top - 0.06 - hgt / 2 : top + 0.06 + hgt / 2, b.at[1]);
    m.rotation.y = b.rot;
    if (b.kind === "cyl") m.scale.set(b.dia, hgt, b.dia);
    else m.scale.set(b.w, hgt, b.d);
    group.add(m);
  }
  // header pins
  instanced(box, gold, pins, (p) => {
    reset();
    const len = 2.5 + 6 + t + 3;
    const mid = (2.5 + 6 + top) - len / 2;
    dummy.position.set(p.x, p.bottom ? -mid : mid, p.y);
    dummy.scale.set(0.64, len, 0.64);
  });
  return group;
}
