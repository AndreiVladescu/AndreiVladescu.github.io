// 3D model viewer: STL (three.js STLLoader) and STEP (OpenCascade via occt-import-js,
// run in a worker so big assemblies don't freeze the desktop).
import { h, icon, esc, fmtSize } from "../util.js";
import { rawUrl, blobUrl } from "../vfs.js";
import { fetchBytes } from "./viewers.js";

const OCCT = "https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/";
const BIG = 25 * 1024 * 1024;

export function openModel(os, node) {
  const m = node.meta;
  const isStep = /\.(step|stp)$/i.test(node.name);
  const status = h("div", { class: "md3-status" });
  const canvasBox = h("div", { class: "md3-canvas" });
  const tools = h("div", { class: "md3-tools" });
  const body = h("div", { class: "model3d" }, canvasBox, tools, status,
    h("div", { class: "md3-name" }, `${node.name} · ${fmtSize(m.size)}`));
  let cleanup = () => {};
  const win = os.wm.open({ title: node.name, icon: "cube", app: "model", body, onClose: () => cleanup(), onResize: () => resize?.() });
  let resize = null;

  const say = (html) => { status.innerHTML = html; status.hidden = !html; };

  const start = () => load().catch((e) => {
    console.error(e);
    say(`<div class="vw-error">${esc(e.message)}</div><a class="btn" target="_blank" rel="noopener" href="${esc(blobUrl(m))}">Open on GitHub</a>`);
  });

  if ((m.size || 0) > BIG) {
    say("");
    status.hidden = false;
    status.replaceChildren(
      h("div", { html: icon("cube", 40) }),
      h("p", {}, `This model is ${fmtSize(m.size)}. ${isStep ? "STEP files are converted in your browser, which takes a while for big assemblies." : ""}`),
      h("div", { class: "vw-info-btns" },
        h("button", { class: "btn primary", onclick: start }, `Load anyway (${fmtSize(m.size)})`),
        h("a", { class: "btn", href: blobUrl(m), target: "_blank", rel: "noopener" }, "Open on GitHub")));
  } else start();

  async function load() {
    say(`<div class="spin"></div><p>Downloading ${fmtSize(m.size)}…</p>`);
    const bytes = await fetchBytes(rawUrl(m), (got, total) =>
      say(`<div class="spin"></div><p>Downloading ${fmtSize(got)}${total ? " / " + fmtSize(total) : ""}…</p>`), m.size);
    if (bytes.length < 300 && new TextDecoder().decode(bytes).startsWith("version https://git-lfs")) {
      throw new Error("This model is stored with Git LFS, so it can't be fetched from here.");
    }
    const THREE = await import("three");
    const { OrbitControls } = await import("three/addons/OrbitControls.js");

    let object;
    if (isStep) {
      say('<div class="spin"></div><p>Converting STEP to triangles (OpenCascade, in a worker)…</p>');
      const result = await stepToMeshes(bytes);
      object = new THREE.Group();
      for (const mesh of result.meshes) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(mesh.attributes.position.array, 3));
        if (mesh.attributes.normal) g.setAttribute("normal", new THREE.Float32BufferAttribute(mesh.attributes.normal.array, 3));
        if (mesh.index) g.setIndex(new THREE.Uint32BufferAttribute(mesh.index.array, 1));
        if (!mesh.attributes.normal) g.computeVertexNormals();
        const c = mesh.color ? new THREE.Color(mesh.color[0], mesh.color[1], mesh.color[2]) : new THREE.Color(0xb4befe);
        object.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, metalness: 0.15, roughness: 0.55, side: THREE.DoubleSide })));
      }
      if (!object.children.length) throw new Error("No geometry found in this STEP file.");
    } else {
      const { STLLoader } = await import("three/addons/STLLoader.js");
      const g = new STLLoader().parse(bytes.buffer);
      g.computeVertexNormals();
      object = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xcba6f7, metalness: 0.1, roughness: 0.5 }));
    }
    say("");

    // Scene
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    canvasBox.append(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 1e7);
    scene.add(new THREE.HemisphereLight(0xcdd6f4, 0x1e1e2e, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    scene.add(sun);
    const rim = new THREE.DirectionalLight(0x89b4fa, 1.1);
    scene.add(rim);

    // Most CAD is Z-up; rotate to three.js Y-up and sit it on the grid.
    object.rotation.x = -Math.PI / 2;
    scene.add(object);
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    object.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
    const radius = size.length() / 2 || 1;
    const grid = new THREE.GridHelper(radius * 4, 24, 0x585b70, 0x313244);
    scene.add(grid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.2;
    const home = () => {
      camera.position.set(radius * 1.9, radius * 1.3, radius * 2.1);
      controls.target.set(0, size.y / 2, 0);
      camera.near = radius / 100; camera.far = radius * 100; camera.updateProjectionMatrix();
      controls.update();
    };
    home();
    sun.position.set(radius * 2, radius * 4, radius * 3);
    rim.position.set(-radius * 3, radius, -radius * 2);
    renderer.domElement.addEventListener("pointerdown", () => { controls.autoRotate = false; spinBtn.classList.remove("on"); });

    let wire = false;
    const meshes = [];
    object.traverse((o) => o.isMesh && meshes.push(o));
    const spinBtn = h("button", { class: "vw-btn on", onclick: () => { controls.autoRotate = !controls.autoRotate; spinBtn.classList.toggle("on", controls.autoRotate); } }, "Spin");
    tools.replaceChildren(
      h("button", { class: "vw-btn", onclick: home }, "Reset view"),
      h("button", { class: "vw-btn", onclick: (e) => { wire = !wire; meshes.forEach((x) => (x.material.wireframe = wire)); e.target.classList.toggle("on", wire); } }, "Wireframe"),
      spinBtn,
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
      object.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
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
    onmessage = async (e) => {
      try {
        const occt = await ready;
        const r = occt.ReadStepFile(new Uint8Array(e.data), { linearUnit: "millimeter",
          linearDeflectionType: "bounding_box_ratio", linearDeflection: 0.002, angularDeflection: 0.5 });
        postMessage(r.success ? { ok: true, meshes: r.meshes } : { ok: false, error: "OpenCascade could not read this file." });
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
