// PDF viewer for datasheets and schematics, on Mozilla's pdf.js (vendored, Apache-2.0).
// Pages render lazily as they scroll into view and re-render sharply at every zoom (KiCad
// schematics are vector), with a text layer for selecting and searching, thumbnails, and a
// "night" mode that inverts white schematics. Opens repository PDFs, local files and URLs.
import { h, icon } from "../util.js";
import { rawUrl, blobUrl } from "../vfs.js";

const V = new URL("../../vendor/pdfjs/", import.meta.url).href;
let lib = null;
async function pdfjs() {
  if (!lib) {
    lib = await import(V + "pdf.min.mjs");
    lib.GlobalWorkerOptions.workerSrc = V + "pdf.worker.min.mjs";
  }
  return lib;
}

/** All PDFs in the projects' repositories (for the start page). */
function repoPdfs(os) {
  const out = [];
  for (const p of os.data.projects) for (const f of p.tree || []) {
    if (f.t === "f" && /\.pdf$/i.test(f.p)) out.push({ name: f.p.split("/").pop(), project: p.name, size: f.s, meta: { repo: p.repo, branch: p.branch, path: f.p, size: f.s } });
  }
  return out;
}

async function fetchPdf(meta) {
  let r = await fetch(rawUrl(meta));
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  let buf = await r.arrayBuffer();
  // Git LFS pointer: the real file is on media.githubusercontent.com
  const head = new TextDecoder().decode(buf.slice(0, 40));
  if (head.startsWith("version https://git-lfs")) {
    r = await fetch(`https://media.githubusercontent.com/media/${meta.repo}/${encodeURIComponent(meta.branch)}/${meta.path.split("/").map(encodeURIComponent).join("/")}`);
    if (!r.ok) throw new Error("This file is stored with Git LFS and couldn't be fetched.");
    buf = await r.arrayBuffer();
  }
  return buf;
}

/** Open a file node from the virtual file system. */
export function openPdf(os, node) {
  const m = node.meta;
  return launchPdf(os, { name: node.name, load: () => fetchPdf(m), github: m.repo ? blobUrl(m) : null, download: m.repo ? rawUrl(m) : null });
}

/**
 * The viewer window. With no source it shows a start page (repository PDFs, open a file).
 * src: { name, load: () => Promise<ArrayBuffer>, github?, download? }
 */
export function launchPdf(os, src = null) {
  const pagesEl = h("div", { class: "pdf-pages", tabindex: "0" });
  const thumbs = h("div", { class: "pdf-thumbs", hidden: true });
  const pageIn = h("input", { class: "pdf-page", value: "1", "aria-label": "Page", inputmode: "numeric" });
  const pageCount = h("span", { class: "pdf-count" }, "/ –");
  const zoomSel = h("select", { class: "pdf-zoom", "aria-label": "Zoom" },
    ...[["width", "Fit width"], ["page", "Fit page"], ["0.5", "50%"], ["0.75", "75%"], ["1", "100%"], ["1.5", "150%"], ["2", "200%"], ["3", "300%"], ["4", "400%"]]
      .map(([v, t]) => h("option", { value: v }, t)), h("option", { value: "custom", hidden: true }, ""));
  const find = h("input", { class: "pdf-find", placeholder: "Find in document", "aria-label": "Find in document", type: "search" });
  const findInfo = h("span", { class: "pdf-findinfo" });
  const fileIn = h("input", { type: "file", accept: "application/pdf,.pdf", hidden: true });
  const btn = (ic, title, fn, cls = "") => h("button", { class: "pdf-btn " + cls, title, "aria-label": title, html: icon(ic, 15), onclick: fn });
  const ghLink = h("a", { class: "pdf-btn", title: "Open on GitHub", "aria-label": "Open on GitHub", target: "_blank", rel: "noopener", html: icon("github", 15), hidden: true });
  const dlLink = h("a", { class: "pdf-btn", title: "Download", "aria-label": "Download", target: "_blank", rel: "noopener", html: icon("up", 15), style: "transform: rotate(180deg)", hidden: true });
  const night = btn("settings", "Night mode (invert pages)", () => { body.classList.toggle("pdf-night"); night.classList.toggle("on"); });
  night.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

  const bar = h("div", { class: "pdf-bar" },
    btn("grid", "Thumbnails", () => { thumbs.hidden = !thumbs.hidden; if (!thumbs.hidden) drawThumbs(); }),
    btn("files", "Open a PDF from this computer", () => fileIn.click()),
    h("span", { class: "pdf-sep" }),
    btn("back", "Previous page", () => go(cur - 1)), pageIn, pageCount, btn("fwd", "Next page", () => go(cur + 1)),
    h("span", { class: "pdf-sep" }),
    btn("min", "Zoom out", () => zoomBy(1 / 1.25)), zoomSel, btn("max", "Zoom in", () => zoomBy(1.25)),
    h("span", { class: "pdf-sep" }),
    find, findInfo, night, h("span", { class: "pdf-grow" }), dlLink, ghLink);
  const main = h("div", { class: "pdf-main" }, thumbs, pagesEl);
  const body = h("div", { class: "pdf" }, bar, main, fileIn);
  const win = os.wm.open({ title: src ? src.name : "PDF Viewer", icon: "pdf", app: "pdf", body, size: { w: 1000, h: 740 },
    onClose: () => { closed = true; doc?.destroy(); }, onResize: () => { if (fitMode()) relayout(); } });

  let doc = null, pages = [], cur = 1, scale = 1, closed = false, obs = null, texts = null, hits = [], hit = -1;
  const dpr = () => Math.min(devicePixelRatio || 1, 2);
  const fitMode = () => zoomSel.value === "width" || zoomSel.value === "page";

  function start() {
    pagesEl.replaceChildren(h("div", { class: "pdf-start" },
      h("h2", {}, "PDF Viewer"),
      h("p", {}, "Datasheets and schematics: open a PDF from this computer (or drop it here), or one from the projects."),
      h("div", { class: "pdf-startbtns" },
        h("button", { class: "btn primary", onclick: () => fileIn.click() }, "Open a file…"),
        h("button", { class: "btn", onclick: () => {
          const u = prompt("PDF URL (the server must allow cross-origin requests):");
          if (u) load({ name: u.split("/").pop() || "document.pdf", load: async () => { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ""); return r.arrayBuffer(); }, download: u });
        } }, "Open a URL…")),
      h("h3", {}, "In the projects"),
      h("ul", { class: "pdf-list" }, ...repoPdfs(os).map((f) => h("li", {},
        h("button", { class: "pdf-item", onclick: () => load({ name: f.name, load: () => fetchPdf(f.meta), github: blobUrl(f.meta), download: rawUrl(f.meta) }) },
          h("span", { html: icon("pdf", 16) }), h("span", {}, h("b", {}, f.name), h("small", {}, `${f.project} · ${(f.size / 1024 / 1024).toFixed(1)} MB`))))))));
  }

  async function load(s) {
    src = s;
    os.wm.setTitle(win, s.name);
    ghLink.hidden = !s.github; if (s.github) ghLink.href = s.github;
    dlLink.hidden = !s.download; if (s.download) dlLink.href = s.download;
    pagesEl.replaceChildren(h("div", { class: "pdf-msg" }, "Loading…"));
    thumbs.replaceChildren();
    texts = null; hits = []; hit = -1; findInfo.textContent = "";
    try {
      const [P, data] = await Promise.all([pdfjs(), s.load()]);
      if (closed) return;
      doc?.destroy();
      doc = await P.getDocument({ data, standardFontDataUrl: V + "standard_fonts/", wasmUrl: V + "wasm/", isEvalSupported: false }).promise;
      if (closed) return;
      pageCount.textContent = "/ " + doc.numPages;
      const first = await doc.getPage(1);
      const base = first.getViewport({ scale: 1 });
      pages = [];
      pagesEl.replaceChildren();
      obs?.disconnect();
      obs = new IntersectionObserver((es) => {
        for (const e of es) if (e.isIntersecting) render(pages[+e.target.dataset.i]);
        // the page nearest the top of the view is the current one
        const top = pagesEl.getBoundingClientRect().top;
        let best = 1, bd = Infinity;
        for (const p of pages) { const d = Math.abs(p.el.getBoundingClientRect().top - top); if (d < bd) { bd = d; best = p.n; } }
        cur = best; pageIn.value = cur;
      }, { root: pagesEl, rootMargin: "600px 0px" });
      for (let n = 1; n <= doc.numPages; n++) {
        const el = h("div", { class: "pdf-pg", "data-i": n - 1 });
        const p = { n, el, w: base.width, h: base.height, drawn: 0, task: null };
        pages.push(p);
        pagesEl.append(el);
        obs.observe(el);
      }
      if (fitMode() || zoomSel.value === "custom") zoomSel.value = "width";
      relayout();
      pagesEl.focus({ preventScroll: true });
    } catch (e) {
      console.warn(e);
      pagesEl.replaceChildren(h("div", { class: "pdf-msg" }, "Couldn't open this PDF: " + e.message));
    }
  }

  function relayout() {
    if (!pages.length) return;
    const avail = pagesEl.clientWidth - 40, availH = pagesEl.clientHeight - 30;
    const z = zoomSel.value;
    scale = z === "width" ? avail / pages[0].w : z === "page" ? Math.min(avail / pages[0].w, availH / pages[0].h) : z === "custom" ? scale : +z;
    scale = Math.max(0.2, Math.min(6, scale));
    const keep = cur;
    for (const p of pages) {
      p.el.style.width = Math.floor(p.w * scale) + "px";
      p.el.style.height = Math.floor(p.h * scale) + "px";
      p.el.style.setProperty("--total-scale-factor", scale);
      p.drawn = 0;
    }
    go(keep, false);
    // redraw what's visible now
    const r = pagesEl.getBoundingClientRect();
    for (const p of pages) { const b = p.el.getBoundingClientRect(); if (b.bottom > r.top - 600 && b.top < r.bottom + 600) render(p); }
  }

  async function render(p) {
    if (!p || p.drawn === scale || closed) return;
    const want = scale;
    p.drawn = want;
    p.task?.cancel();
    const page = await doc.getPage(p.n);
    const vp = page.getViewport({ scale: want });
    // keep huge zooms within a sane canvas size
    const k = Math.min(dpr(), Math.sqrt(16e6 / (vp.width * vp.height)));
    const canvas = h("canvas", { width: Math.floor(vp.width * k), height: Math.floor(vp.height * k) });
    canvas.style.width = Math.floor(vp.width) + "px"; canvas.style.height = Math.floor(vp.height) + "px";
    const task = page.render({ canvasContext: canvas.getContext("2d"), canvas, viewport: vp, transform: k !== 1 ? [k, 0, 0, k, 0, 0] : null });
    p.task = task;
    try { await task.promise; } catch { return; }
    if (p.drawn !== want || closed) return;
    const tl = h("div", { class: "textLayer" });
    p.el.replaceChildren(canvas, tl);
    try {
      const P = await pdfjs();
      await new P.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: vp }).render();
      markHits(p);
    } catch {}
  }

  function go(n, smooth = true) {
    if (!pages.length) return;
    n = Math.max(1, Math.min(pages.length, n | 0));
    cur = n; pageIn.value = n;
    pagesEl.scrollTo({ top: pages[n - 1].el.offsetTop - 12, behavior: smooth ? "smooth" : "auto" });
  }
  function zoomBy(f) {
    if (!pages.length) return;
    scale = Math.max(0.2, Math.min(6, scale * f));
    const opt = zoomSel.querySelector('option[value="custom"]');
    opt.textContent = Math.round(scale * 100) + "%"; zoomSel.value = "custom";
    relayout();
  }

  // ── find ──
  async function search(q, dir = 1) {
    q = q.trim().toLowerCase();
    if (!q || !doc) { hits = []; hit = -1; findInfo.textContent = ""; pages.forEach(markHits); return; }
    if (!texts) {
      findInfo.textContent = "searching…";
      texts = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const tc = await (await doc.getPage(n)).getTextContent();
        texts.push(tc.items.map((i) => i.str || "").join(" ").toLowerCase());
      }
    }
    if (hits.q !== q) {
      hits = []; hits.q = q;
      texts.forEach((t, i) => { let at = t.indexOf(q); while (at >= 0) { hits.push(i + 1); at = t.indexOf(q, at + q.length); } });
      hit = -1;
    }
    if (!hits.length) { findInfo.textContent = texts.every((t) => !t.trim()) ? "no text in this PDF (drawn as lines)" : "no matches"; pages.forEach(markHits); return; }
    hit = (hit + dir + hits.length) % hits.length;
    findInfo.textContent = `${hit + 1} of ${hits.length}`;
    go(hits[hit]);
    pages.forEach(markHits);
  }
  function markHits(p) {
    const q = hits.q;
    for (const s of p.el.querySelectorAll(".textLayer span")) {
      const on = !!q && s.textContent.toLowerCase().includes(q);
      s.classList.toggle("pdf-hit", on);
    }
  }
  find.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); search(find.value, e.shiftKey ? -1 : 1); } if (e.key === "Escape") { find.value = ""; search(""); } });
  find.addEventListener("search", () => { if (!find.value) search(""); });

  // ── thumbnails ──
  async function drawThumbs() {
    if (!doc || thumbs.childElementCount) return;
    for (const p of pages) {
      const c = h("canvas", { class: "pdf-th" });
      const item = h("button", { class: "pdf-thb", title: "Page " + p.n, onclick: () => go(p.n) }, c, h("span", {}, p.n));
      thumbs.append(item);
    }
    for (const p of pages) {
      if (closed || thumbs.hidden) return;
      const page = await doc.getPage(p.n);
      const vp = page.getViewport({ scale: 140 / p.w });
      const c = thumbs.children[p.n - 1].querySelector("canvas");
      c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext("2d"), canvas: c, viewport: vp }).promise.catch(() => {});
    }
  }

  pageIn.addEventListener("change", () => go(+pageIn.value));
  zoomSel.addEventListener("change", relayout);
  fileIn.addEventListener("change", () => { const f = fileIn.files[0]; if (f) load({ name: f.name, load: () => f.arrayBuffer() }); fileIn.value = ""; });
  body.addEventListener("dragover", (e) => { e.preventDefault(); body.classList.add("drop"); });
  body.addEventListener("dragleave", () => body.classList.remove("drop"));
  body.addEventListener("drop", (e) => {
    e.preventDefault(); body.classList.remove("drop");
    const f = [...e.dataTransfer.files].find((x) => /pdf$/i.test(x.type) || /\.pdf$/i.test(x.name));
    if (f) load({ name: f.name, load: () => f.arrayBuffer() });
  });
  body.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); find.focus(); find.select(); }
    else if (e.target === find || e.target === pageIn) return;
    else if (e.key === "PageDown" || (e.key === "ArrowRight" && !e.altKey)) { e.preventDefault(); go(cur + 1); }
    else if (e.key === "PageUp" || (e.key === "ArrowLeft" && !e.altKey)) { e.preventDefault(); go(cur - 1); }
    else if ((e.ctrlKey || e.metaKey) && (e.key === "=" || e.key === "+")) { e.preventDefault(); zoomBy(1.25); }
    else if ((e.ctrlKey || e.metaKey) && e.key === "-") { e.preventDefault(); zoomBy(1 / 1.25); }
  });
  pagesEl.addEventListener("wheel", (e) => { if (e.ctrlKey) { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1); } }, { passive: false });

  if (src) load(src); else start();
  return win;
}
