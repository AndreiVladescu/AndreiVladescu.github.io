// Stacking window manager in the style of Cinnamon/Muffin: floating windows,
// minimise to the panel, maximise, snap to the left/right half by dragging to
// a screen edge, resize from any edge or corner.
import { h, icon } from "./util.js";

const MOBILE = 760;
const MIN_W = 280, MIN_H = 170;
const SIZES = {
  browser: { w: 1180, h: 800 }, files: { w: 900, h: 560 }, terminal: { w: 760, h: 470 }, assistant: { w: 470, h: 650 },
  viewer: { w: 860, h: 640 }, kicad: { w: 1100, h: 720 }, model: { w: 940, h: 660 }, linux: { w: 840, h: 540 },
};
let nextId = 1;

export class WM {
  constructor(layer, { onChange = () => {}, leftReserve = () => 0 } = {}) {
    this.layer = layer;
    this.onChange = onChange;
    this.leftReserve = leftReserve; // keep new windows clear of the desktop icons
    this.windows = [];              // stacking order: last = top
    this.focused = null;
    this.z = 10;
    this.preview = h("div", { class: "snap-preview", hidden: true });
    layer.append(this.preview);
    new ResizeObserver(() => this.windows.forEach((w) => this.apply(w))).observe(layer);
  }

  get mobile() { return this.layer.clientWidth < MOBILE; }
  get W() { return this.layer.clientWidth; }
  get H() { return this.layer.clientHeight; }

  open({ title, icon: ic = "file", app = "", body, size, pos, maximized = false, onClose, onResize, dialog = false }) {
    const win = { id: nextId++, title, icon: ic, app, onClose, onResize, dialog, minimized: false,
      state: maximized ? "max" : "normal", rect: null };
    const btn = (name, label, fn) =>
      h("button", { class: `wb wb-${name}`, "aria-label": label, title: label, html: icon(name, 14),
        onclick: (e) => { e.stopPropagation(); fn(); } });
    win.titleEl = h("span", { class: "win-title" }, title);
    win.bar = h("header", { class: "win-bar" },
      h("span", { class: "win-ic", html: icon(ic, 15) }), win.titleEl,
      h("div", { class: "win-btns" },
        dialog ? null : btn("min", "Minimise", () => this.minimize(win)),
        dialog ? null : btn("max", "Maximise", () => this.toggleMax(win)),
        btn("close", "Close", () => this.close(win))));
    win.body = h("div", { class: "win-body" }, body);
    const handles = ["n", "s", "e", "w", "ne", "nw", "se", "sw"].map((d) => h("div", { class: `rz rz-${d}`, "data-dir": d }));
    win.el = h("section", { class: "win opening", role: "dialog", "aria-label": title, "data-app": app }, win.bar, win.body, ...handles);
    win.el.addEventListener("animationend", () => win.el.classList.remove("opening"), { once: true });
    win.el.addEventListener("pointerdown", () => this.focus(win), true);
    win.el.addEventListener("focusin", () => this.focus(win));
    win.bar.addEventListener("dblclick", (e) => { if (!e.target.closest("button") && !dialog) this.toggleMax(win); });
    win.bar.addEventListener("pointerdown", (e) => this.#drag(win, e));
    handles.forEach((hd) => hd.addEventListener("pointerdown", (e) => this.#resize(win, e, hd.dataset.dir)));

    win.rect = this.#place(size || SIZES[app] || { w: 720, h: 480 }, pos);
    this.layer.append(win.el);
    this.windows.push(win);
    this.apply(win);
    this.focus(win);
    return win;
  }

  setTitle(win, title) { win.title = title; win.titleEl.textContent = title; win.el.setAttribute("aria-label", title); this.onChange(); }

  focus(win) {
    if (!win || !this.windows.includes(win)) return;
    if (win.minimized) { win.minimized = false; this.apply(win); }
    if (this.focused !== win) {
      this.focused?.el.classList.remove("active");
      this.focused = win;
      win.el.classList.add("active");
    }
    win.el.style.zIndex = ++this.z;
    this.windows.splice(this.windows.indexOf(win), 1);
    this.windows.push(win);
    if (this.mobile) this.windows.forEach((w) => this.apply(w));
    this.onChange();
  }

  close(win) {
    if (!win || !this.windows.includes(win)) return; // closed already
    try { win.onClose?.(); } catch (e) { console.error(e); }
    this.windows.splice(this.windows.indexOf(win), 1);
    if (this._shown) this._shown = this._shown.filter((w) => w !== win);
    win.el.classList.add("closing");
    setTimeout(() => win.el.remove(), 130);
    if (this.focused === win) { this.focused = null; this.#focusTop(); }
    this.onChange();
  }

  minimize(win) {
    if (!win || !this.windows.includes(win)) return;
    win.minimized = true;
    this.apply(win);
    if (this.focused === win) { win.el.classList.remove("active"); this.focused = null; this.#focusTop(); }
    this.onChange();
  }

  /** Panel button: minimise the focused window, otherwise bring it up. */
  toggleFromPanel(win) {
    if (this.focused === win && !win.minimized) this.minimize(win);
    else this.focus(win);
  }

  toggleMax(win) { if (win) { win.state = win.state === "max" ? "normal" : "max"; this.apply(win); } }
  snap(win, side) { if (win) { win.state = win.state === side ? "normal" : side; this.apply(win); } }
  showDesktop() {
    const anyVisible = this.windows.some((w) => !w.minimized);
    if (anyVisible) { this._shown = this.windows.filter((w) => !w.minimized); this._shown.forEach((w) => this.minimize(w)); }
    else (this._shown || []).forEach((w) => this.focus(w));
  }

  #focusTop() {
    const top = [...this.windows].reverse().find((w) => !w.minimized);
    if (top) this.focus(top);
  }

  geometry(win) {
    const W = this.W, H = this.H;
    if (this.mobile || win.state === "max") return { x: 0, y: 0, w: W, h: H };
    if (win.state === "left") return { x: 0, y: 0, w: Math.round(W / 2), h: H };
    if (win.state === "right") return { x: Math.round(W / 2), y: 0, w: W - Math.round(W / 2), h: H };
    return this.#clamp(win.rect);
  }

  apply(win) {
    const g = this.geometry(win);
    const hidden = win.minimized || (this.mobile && this.focused !== win);
    win.el.classList.toggle("minimized", win.minimized);
    win.el.classList.toggle("hidden-m", !win.minimized && hidden);
    win.el.classList.toggle("tiled", this.mobile || win.state !== "normal");
    win.el.classList.toggle("maximized", this.mobile || win.state === "max");
    Object.assign(win.el.style, { left: g.x + "px", top: g.y + "px", width: g.w + "px", height: g.h + "px" });
    // tell the app only when its size really changed (on mobile every tap re-applies all windows)
    const size = g.w + "x" + g.h + (hidden ? "-hidden" : ""); // re-measure after being shown, too
    if (win._size === size) return;
    win._size = size;
    clearTimeout(win._rz);
    win._rz = setTimeout(() => win.onResize?.(), 200);
  }

  #place(size, pos) {
    const W = this.W, H = this.H, left = this.leftReserve();
    const w = Math.min(size.w, W - 20), hh = Math.min(size.h, H - 20);
    if (pos) return { x: pos.x, y: pos.y, w, h: hh };
    const n = this.windows.filter((x) => !x.minimized).length % 6;
    const x0 = Math.max(left + 16, (W - w) / 2 + (left ? left / 3 : 0));
    return { x: Math.min(x0 + n * 28, W - w - 8), y: Math.min(Math.max(16, (H - hh) / 3) + n * 28, H - hh - 8), w, h: hh };
  }

  #clamp(r) {
    const W = this.W, H = this.H;
    r.w = Math.max(MIN_W, Math.min(r.w, W)); r.h = Math.max(MIN_H, Math.min(r.h, H));
    r.x = Math.max(-r.w + 100, Math.min(r.x, W - 100)); r.y = Math.max(0, Math.min(r.y, H - 36));
    return r;
  }

  #drag(win, e) {
    if (e.button !== 0 || e.target.closest("button") || this.mobile) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY;
    const lr = this.layer.getBoundingClientRect();
    let started = false, snapTo = null, r0 = { ...win.rect };
    const move = (ev) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!started) {
        if (Math.hypot(dx, dy) < 4) return;
        started = true;
        document.body.classList.add("wm-dragging");
        win.el.classList.add("dragging");
        if (win.state !== "normal") {
          // un-maximise under the cursor, keeping the grab point proportional
          const g = this.geometry(win);
          const fx = (sx - lr.left - g.x) / g.w;
          win.state = "normal";
          r0 = { ...win.rect, x: sx - lr.left - fx * win.rect.w, y: 0 };
          win.rect = { ...r0 };
          this.apply(win);
        }
      }
      win.rect.x = r0.x + dx; win.rect.y = Math.max(0, r0.y + dy);
      Object.assign(win.el.style, { left: win.rect.x + "px", top: win.rect.y + "px" });
      const px = ev.clientX - lr.left, py = ev.clientY - lr.top;
      snapTo = py <= 2 ? "max" : px <= 2 ? "left" : px >= this.W - 3 ? "right" : null;
      this.#showPreview(snapTo);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.classList.remove("wm-dragging");
      win.el.classList.remove("dragging");
      this.#showPreview(null);
      if (snapTo) { win.rect = { ...r0 }; win.state = snapTo; }
      this.apply(win);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  #resize(win, e, dir) {
    if (e.button !== 0 || this.mobile || win.state !== "normal") return;
    e.preventDefault(); e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, r0 = { ...win.rect };
    document.body.classList.add("wm-dragging");
    win.el.classList.add("dragging");
    const move = (ev) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      const r = { ...r0 };
      if (dir.includes("e")) r.w = Math.max(MIN_W, r0.w + dx);
      if (dir.includes("s")) r.h = Math.max(MIN_H, r0.h + dy);
      if (dir.includes("w")) { r.w = Math.max(MIN_W, r0.w - dx); r.x = r0.x + r0.w - r.w; }
      if (dir.includes("n")) { r.h = Math.max(MIN_H, r0.h - dy); r.y = Math.max(0, r0.y + r0.h - r.h); }
      win.rect = r;
      Object.assign(win.el.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.classList.remove("wm-dragging");
      win.el.classList.remove("dragging");
      this.apply(win);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  #showPreview(where) {
    const p = this.preview;
    if (!where) { p.hidden = true; return; }
    const W = this.W, H = this.H;
    const g = where === "max" ? { x: 0, y: 0, w: W, h: H } : where === "left" ? { x: 0, y: 0, w: W / 2, h: H } : { x: W / 2, y: 0, w: W / 2, h: H };
    Object.assign(p.style, { left: g.x + 6 + "px", top: g.y + 6 + "px", width: g.w - 12 + "px", height: g.h - 12 + "px" });
    p.hidden = false;
  }
}
