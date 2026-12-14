// 3D viewers: STL (three.js STLLoader), STEP (OpenCascade via occt-import-js, in a
// worker so big assemblies don't freeze the desktop), and the KiCad board view
// from pcb3d.js. All share the scene set up in view3d().
import { h, icon, esc, fmtSize } from "../util.js";
import { rawUrl, blobUrl } from "../vfs.js";
import { fetchBytes } from "./viewers.js";

const OCCT = "https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/";
const BIG = 25 * 1024 * 1024;
const NEUTRAL = 0xb9bcc0; // parts without a colour in the file

export function openModel(os, node) {
  const m = node.meta;
  const isStep = /\.(step|stp)$/i.test(node.name);
  return view3d(os, {
    title: node.name, footer: `${node.name} · ${fmtSize(m.size)}`, zUp: true, github: blobUrl(m),
    confirm: (m.size || 0) > BIG
      ? `This model is ${fmtSize(m.size)}. ${isStep ? "STEP files are converted in your browser, which takes a while for big assemblies." : ""}` : null,
    confirmLabel: `Load anyway (${fmtSize(m.size)})`,
    async load(THREE, say) {
      say(`<div class="spin"></div><p>Downloading ${fmtSize(m.size)}…</p>`);
      const bytes = await fetchBytes(rawUrl(m), (got, total) =>
        say(`<div class="spin"></div><p>Downloading ${fmtSize(got)}${total ? " / " + fmtSize(total) : ""}…</p>`), m.size);
      if (bytes.length < 300 && new TextDecoder().decode(bytes).startsWith("version https://git-lfs")) {
        throw new Error("This model is stored with Git LFS, so it can't be fetched from here.");
      }
      if (!isStep) {
        const { STLLoader } = await import("three/addons/STLLoader.js");
        const g = new STLLoader().parse(bytes.buffer);
        g.computeVertexNormals();
        return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.05, roughness: 0.55 }));
      }
      say('<div class="spin"></div><p>Converting STEP to triangles (OpenCascade, in a worker)…</p>');
      const result = await stepToMeshes(bytes);
      return stepObject(THREE, result.meshes);
    },
  });
}

/** STEP meshes → three.js, keeping per-body and per-face colours from the file. */
function stepObject(THREE, meshes) {
  const group = new THREE.Group();
  const cache = new Map();
  const mat = (rgb) => {
    const key = rgb ? rgb.map((x) => x.toFixed(3)).join() : "none";
    if (!cache.has(key)) {
      const c = rgb ? new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace) : new THREE.Color(NEUTRAL);
      // shiny light-grey/yellow parts (pins, pads, shields) read better slightly metallic
      const hsl = c.getHSL({});
      const metal = hsl.s < 0.25 && hsl.l > 0.55;
      cache.set(key, new THREE.MeshStandardMaterial({ color: c, metalness: metal ? 0.45 : 0.05, roughness: metal ? 0.38 : 0.6, side: THREE.DoubleSide }));
    }
    return cache.get(key);
  };
  for (const mesh of meshes) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(mesh.attributes.position.array, 3));
    if (mesh.attributes.normal) g.setAttribute("normal", new THREE.Float32BufferAttribute(mesh.attributes.normal.array, 3));
    if (mesh.index) g.setIndex(new THREE.Uint32BufferAttribute(mesh.index.array, 1));
    if (!mesh.attributes.normal) g.computeVertexNormals();
    const faces = (mesh.brep_faces || []).filter((f) => f.color);
    if (faces.length) {
      const mats = [mat(mesh.color)];
      const idx = new Map();
      for (const f of mesh.brep_faces) {
        let i = 0;
        if (f.color) {
          const m = mat(f.color);
          if (!idx.has(m)) { idx.set(m, mats.length); mats.push(m); }
          i = idx.get(m);
        }
        g.addGroup(f.first * 3, (f.last - f.first + 1) * 3, i);
      }
      group.add(new THREE.Mesh(g, mats));
    } else group.add(new THREE.Mesh(g, mat(mesh.color)));
  }
  if (!group.children.length) throw new Error("No geometry found in this STEP file.");
  return group;
}

/**
 * Generic 3D window. `load(THREE, say)` returns an Object3D; `tools(THREE, object)`
 * may return extra toolbar elements.
 */
export function view3d(os, { title, footer, zUp = false, github, confirm, confirmLabel, load, tools: extraTools, icon: ic = "cube" }) {
  const status = h("div", { class: "md3-status" });
  const canvasBox = h("div", { class: "md3-canvas" });
  const tools = h("div", { class: "md3-tools" });
  const body = h("div", { class: "model3d" }, canvasBox, tools, status, h("div", { class: "md3-name" }, footer || title));
  let cleanup = () => {}, resize = null, closed = false;
  const win = os.wm.open({ title, icon: ic, app: "model", body, onClose: () => { closed = true; cleanup(); }, onResize: () => resize?.() });
  const say = (html) => { status.innerHTML = html; status.hidden = !html; };

  const start = () => run().catch((e) => {
    console.error(e);
    say(`<div class="vw-error">${esc(e.message)}</div>${github ? `<a class="btn" target="_blank" rel="noopener" href="${esc(github)}">Open on GitHub</a>` : ""}`);
  });
  if (confirm) {
    status.hidden = false;
    status.replaceChildren(h("div", { html: icon("cube", 40) }), h("p", {}, confirm),
      h("div", { class: "vw-info-btns" },
        h("button", { class: "btn primary", onclick: start }, confirmLabel || "Load"),
        github ? h("a", { class: "btn", href: github, target: "_blank", rel: "noopener" }, "Open on GitHub") : null));
  } else start();

  async function run() {
    const THREE = await import("three");
    const { OrbitControls } = await import("three/addons/OrbitControls.js");
    const object = await load(THREE, say);
    if (closed) { // the window went away while this was loading
      object.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => m.dispose()); });
      return;
    }
    say("");

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    canvasBox.append(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1e7);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a3a, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    const fill = new THREE.DirectionalLight(0xffffff, 0.7);
    scene.add(key, fill);

    if (zUp) object.rotation.x = -Math.PI / 2; // CAD is Z-up; three.js is Y-up
    scene.add(object);
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    object.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
    const radius = size.length() / 2 || 1;
    const grid = new THREE.GridHelper(radius * 4, 24, 0x5a5a5a, 0x3a3a3a);
    grid.position.y = -0.01;
    scene.add(grid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotateSpeed = 1.0;
    const home = () => {
      camera.position.set(radius * 1.2, radius * 1.5, radius * 1.9);
      controls.target.set(0, size.y / 3, 0);
      camera.near = radius / 200; camera.far = radius * 100; camera.updateProjectionMatrix();
      controls.update();
    };
    const top = () => {
      camera.position.set(0, radius * 2.6, 0.0001);
      controls.target.set(0, 0, 0); controls.update();
    };
    home();
    key.position.set(radius * 2, radius * 4, radius * 3);
    fill.position.set(-radius * 3, radius * 1.5, -radius * 2);
    renderer.domElement.addEventListener("pointerdown", () => { controls.autoRotate = false; spinBtn.classList.remove("on"); });

    const meshes = [];
    object.traverse((o) => o.isMesh && meshes.push(o));
    const mats = () => [...new Set(meshes.flatMap((x) => [].concat(x.material)))];
    let wire = false;
    const spinBtn = h("button", { class: "vw-btn", onclick: () => { controls.autoRotate = !controls.autoRotate; spinBtn.classList.toggle("on", controls.autoRotate); } }, "Spin");
    tools.replaceChildren(
      h("button", { class: "vw-btn", onclick: home }, "Reset view"),
      h("button", { class: "vw-btn", onclick: top }, "Top"),
      h("button", { class: "vw-btn", onclick: (e) => { wire = !wire; mats().forEach((m) => (m.wireframe = wire)); e.target.classList.toggle("on", wire); } }, "Wireframe"),
      spinBtn,
      ...(extraTools?.(THREE, object) || []),
      h("span", { class: "md3-dims" }, `${size.x.toFixed(1)} × ${size.z.toFixed(1)} × ${size.y.toFixed(1)} mm`));

    resize = () => {
      const w = canvasBox.clientWidth, hh = canvasBox.clientHeight;
      if (!w || !hh) return;
      renderer.setSize(w, hh, false);
      camera.aspect = w / hh; camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvasBox);
    resize();
    let raf = 0;
    const tick = () => { raf = requestAnimationFrame(tick); controls.update(); renderer.render(scene, camera); };
    tick();
    cleanup = () => {
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
      object.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => m.dispose()); });
      renderer.dispose();
    };
  }
  return win;
}

/** Convert STEP bytes in a throwaway worker. */
function stepToMeshes(bytes) {
  const src = `
    importScripts(${JSON.stringify(OCCT + "occt-import-js.js")});
    const ready = occtimportjs({ locateFile: (n) => ${JSON.stringify(OCCT)} + n });
    ${stepShellColors.toString()}
    ${applyStepColors.toString()}
    onmessage = async (e) => {
      try {
        const occt = await ready;
        const r = occt.ReadStepFile(new Uint8Array(e.data), { linearUnit: "millimeter",
          linearDeflectionType: "bounding_box_ratio", linearDeflection: 0.002, angularDeflection: 0.5 });
        if (!r.success) return postMessage({ ok: false, error: "OpenCascade could not read this file." });
        try { applyStepColors(r, stepShellColors(new TextDecoder("latin1").decode(new Uint8Array(e.data)))); } catch (err) { /* colours are a bonus */ }
        postMessage({ ok: true, meshes: r.meshes });
      } catch (err) { postMessage({ ok: false, error: String(err && err.message || err) }); }
    };`;
  const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
  const worker = new Worker(url);
  return new Promise((resolve, reject) => {
    worker.onmessage = (e) => {
      worker.terminate(); URL.revokeObjectURL(url);
      e.data.ok ? resolve(e.data) : reject(new Error(e.data.error));
    };
    worker.onerror = (e) => { worker.terminate(); URL.revokeObjectURL(url); reject(new Error(e.message || "STEP worker failed")); };
    worker.postMessage(bytes.buffer, [bytes.buffer]);
  });
}

// KiCad (and many CAD tools) put STEP colours on faces of each part, which
// occt-import-js does not pass on. Per-face colours from STEP text, grouped by product, in file order.
// Returns Map(productName -> [ [faceColor|null, ...] per shell ]).
function stepShellColors(text) {
  const ent = new Map();
  const re = /#(\d+)\s*=\s*([A-Z_0-9]*)\s*\(([\s\S]*?)\)\s*;\s*(?=#|ENDSEC)/g;
  let m;
  while ((m = re.exec(text))) ent.set(+m[1], [m[2], m[3]]);
  const refs = (s) => [...s.matchAll(/#(\d+)/g)].map((x) => +x[1]);
  const PRE = { red: [1, 0, 0], green: [0, 1, 0], blue: [0, 0, 1], yellow: [1, 1, 0], magenta: [1, 0, 1], cyan: [0, 1, 1], black: [0, 0, 0], white: [1, 1, 1] };
  const colorOf = (id, depth = 0) => {
    const e = ent.get(id); if (!e || depth > 8) return null;
    if (e[0] === "COLOUR_RGB") { const n = e[1].split(",").slice(1).map(Number); return n.length === 3 && n.every((x) => x >= 0) ? n : null; }
    if (e[0] === "DRAUGHTING_PRE_DEFINED_COLOUR") return PRE[/'(\w+)'/.exec(e[1])?.[1]] || null;
    for (const r of refs(e[1])) { const c = colorOf(r, depth + 1); if (c) return c; }
    return null;
  };
  const faceColor = new Map(), solidColor = new Map();
  const SOLID = new Set(["MANIFOLD_SOLID_BREP", "BREP_WITH_VOIDS", "SHELL_BASED_SURFACE_MODEL"]);
  const name = (id) => /'((?:[^']|'')*)'/.exec(ent.get(id)?.[1] || "")?.[1] ?? "";
  const repName = new Map();
  const productOf = (pds) => { // PRODUCT_DEFINITION_SHAPE -> PRODUCT name
    const pd = ent.get(pds); if (!pd) return null;
    const def = ent.get(refs(pd[1]).pop()); if (!def || def[0] !== "PRODUCT_DEFINITION") return null;
    const pdf = ent.get(refs(def[1])[0]); if (!pdf) return null;
    return name(refs(pdf[1])[0]);
  };
  const rels = [];
  for (const [id, [t, a]] of ent) {
    if (t === "STYLED_ITEM" || t === "OVER_RIDING_STYLED_ITEM") {
      const r = refs(a), styles = refs(/\(([^()]*)\)/.exec(a)?.[1] || "");
      const item = r[styles.length];
      const c = styles.map((x) => colorOf(x)).find(Boolean);
      if (!c) continue;
      const k = ent.get(item)?.[0];
      if (k === "ADVANCED_FACE" || k === "FACE_SURFACE") { if (t === "OVER_RIDING_STYLED_ITEM" || !faceColor.has(item)) faceColor.set(item, c); }
      else if (SOLID.has(k)) solidColor.set(item, c);
    } else if (t === "SHAPE_DEFINITION_REPRESENTATION") {
      const [pds, rep] = refs(a); const n = productOf(pds); if (n != null) repName.set(rep, n);
    } else if (t === "SHAPE_REPRESENTATION_RELATIONSHIP") {
      const r = refs(a); rels.push([r[r.length - 2], r[r.length - 1]]);
    }
  }
  for (let pass = 0; pass < 3; pass++) for (const [a, b] of rels) {
    if (repName.has(a) && !repName.has(b)) repName.set(b, repName.get(a));
    else if (repName.has(b) && !repName.has(a)) repName.set(a, repName.get(b));
  }
  const solidProduct = new Map();
  for (const [id, [t, a]] of ent) {
    if (!/REPRESENTATION$/.test(t) || !repName.has(id)) continue;
    for (const r of refs(a)) if (SOLID.has(ent.get(r)?.[0])) solidProduct.set(r, repName.get(id));
  }
  const byProduct = new Map();
  for (const [id, [t, a]] of ent) {
    if (!SOLID.has(t)) continue;
    const prod = solidProduct.get(id) ?? "";
    const sc = solidColor.get(id) || null;
    for (const sh of refs(a)) {
      const s = ent.get(sh);
      if (!s || (s[0] !== "CLOSED_SHELL" && s[0] !== "OPEN_SHELL")) continue;
      const faces = refs(s[1]).map((f) => faceColor.get(f) || sc);
      (byProduct.get(prod) || byProduct.set(prod, []).get(prod)).push(faces);
    }
  }
  return byProduct;
}

/** Give occt meshes colours: walk the occt tree, match shells of the same product by face count, in order. */
function applyStepColors(result, byProduct) {
  let hit = 0;
  const visit = (node, prod) => {
    const p = node.name ? node.name : prod;
    const pool = byProduct.get(p) || [];
    let k = 0;
    for (const mi of node.meshes || []) {
      const mesh = result.meshes[mi];
      const n = (mesh.brep_faces || []).length;
      let j = -1;
      for (let t = 0; t < pool.length; t++) { const c = (k + t) % pool.length; if (pool[c].length === n) { j = c; break; } }
      if (j < 0) continue;
      k = j + 1;
      const cols = pool[j];
      if (!cols.some(Boolean)) continue;
      mesh.brep_faces.forEach((f, i) => { if (cols[i] && !f.color) f.color = cols[i]; });
      hit++;
    }
    for (const c of node.children || []) visit(c, p);
  };
  visit(result.root, "");
  return hit;
}
