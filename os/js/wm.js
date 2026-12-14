// Hyprland-style window manager: dwindle tiling, floating, fullscreen, 5 workspaces.
import { h, icon } from "./util.js";

const GAP_OUT = 14;
const GAP_IN = 10;
const MOBILE = 760;
let nextId = 1;

export class WM {
  constructor(layer, { reserved = () => 0, onChange = () => {} } = {}) {
    this.layer = layer;
    this.reserved = reserved; // px kept free on the left for desktop icons
    this.onChange = onChange;
    this.ws = Array.from({ length: 5 }, () => ({ wins: [], ratio: 0.6 }));
    this.cur = 0;
    this.focused = null;
    this.z = 10;
    new ResizeObserver(() => this.layout()).observe(layer);
  }

  get mobile() { return this.layer.clientWidth < MOBILE; }
  get windows() { return this.ws.flatMap((w) => w.wins); }
  get current() { return this.ws[this.cur].wins; }

  /** Open a window. body: element; returns the window object. */
  open({ title, icon: ic = "file", app = "", body, floating = false, size, onClose, onResize, ws = this.cur }) {
    const win = {
      id: nextId++, title, app, floating, fullscreen: false, ws, onClose, onResize,
      rect: null, size: size || { w: 640, h: 440 },
    };
    const btn = (name, label, fn) =>
      h("button", { class: `wb wb-${name}`, "aria-label": label, title: label, html: icon(name, 13),
        onclick: (e) => { e.stopPropagation(); fn(); } });
    win.titleEl = h("span", { class: "win-title" }, title);
    win.bar = h("header", { class: "win-bar" },
      h("span", { class: "win-ic", html: icon(ic, 14) }), win.titleEl,
      h("div", { class: "win-btns" },
        btn("float", "Toggle floating (Mod+V)", () => this.toggleFloat(win)),
        btn("max", "Fullscreen (Mod+F)", () => this.toggleFullscreen(win)),
        btn("close", "Close (Mod+Q)", () => this.close(win))));
    win.body = h("div", { class: "win-body" }, body);
    win.el = h("section", { class: "win opening", role: "dialog", "aria-label": title, "data-app": app },
      win.bar, win.body, h("div", { class: "win-resize", "aria-hidden": "true" }));
    win.el.addEventListener("animationend", () => win.el.classList.remove("opening"), { once: true });
    win.el.addEventListener("pointerdown", () => this.focus(win), true);
    win.el.addEventListener("focusin", () => this.focus(win));
    this.#dragging(win);
    this.layer.append(win.el);
    this.ws[ws].wins.push(win);
    if (ws !== this.cur) this.switchTo(ws);
    this.focus(win);
    this.layout();
    return win;
  }

  setTitle(win, title) { win.title = title; win.titleEl.textContent = title; win.el.setAttribute("aria-label", title); this.onChange(); }

  focus(win) {
    if (!win || this.focused === win) return;
    this.focused?.el.classList.remove("active");
    this.focused = win;
    win.el.classList.add("active");
    win.el.style.zIndex = win.floating || win.fullscreen ? 1000 + ++this.z : ++this.z;
    if (this.mobile) this.layout();
    this.onChange();
  }

  close(win) {
    if (!win) return;
    try { win.onClose?.(); } catch (e) { console.error(e); }
    const list = this.ws[win.ws].wins;
    list.splice(list.indexOf(win), 1);
    win.el.classList.add("closing");
    setTimeout(() => win.el.remove(), 160);
    if (this.focused === win) {
      this.focused = null;
      const next = this.current[this.current.length - 1];
      if (next) this.focus(next);
    }
    this.layout();
    this.onChange();
  }

  toggleFloat(win) {
    if (!win) return;
    win.floating = !win.floating;
    win.fullscreen = false;
    if (win.floating && !win.rect) win.rect = this.#centered(win.size);
    win.el.style.zIndex = win.floating ? 1000 + ++this.z : ++this.z;
    this.layout();
  }

  toggleFullscreen(win) {
    if (!win) return;
    win.fullscreen = !win.fullscreen;
    win.el.style.zIndex = win.fullscreen ? 5000 : win.floating ? 1000 + ++this.z : ++this.z;
    this.layout();
  }

  switchTo(n) {
    if (n === this.cur || n < 0 || n >= this.ws.length) return;
    const dir = n > this.cur ? 1 : -1;
    this.layer.style.setProperty("--ws-dir", dir);
    this.cur = n;
    this.focused?.el.classList.remove("active");
    this.focused = null;
    const top = this.current[this.current.length - 1];
    if (top) this.focus(top);
    this.layout(true);
    this.onChange();
  }

  moveTo(win, n) {
    if (!win || n === win.ws) return;
    const from = this.ws[win.ws].wins;
    from.splice(from.indexOf(win), 1);
    win.ws = n;
    this.ws[n].wins.push(win);
    if (this.focused === win) this.focused = null;
    this.layout();
    this.onChange();
  }

  cycle(step) {
    const list = this.current;
    if (!list.length) return;
    const i = list.indexOf(this.focused);
    this.focus(list[(i + step + list.length) % list.length]);
  }

  // ── layout ──
  layout(animateWs = false) {
    const W = this.layer.clientWidth, H = this.layer.clientHeight;
    const mobile = this.mobile;
    const left = mobile ? 0 : this.reserved();
    for (const [i, ws] of this.ws.entries()) {
      const visible = i === this.cur;
      const tiled = ws.wins.filter((w) => !w.floating && !w.fullscreen);
      let rects;
      if (mobile) {
        rects = new Map(ws.wins.map((w) => [w, { x: 6, y: 6, w: W - 12, h: H - 12 }]));
      } else {
        rects = new Map();
        const area = { x: left + GAP_OUT, y: GAP_OUT, w: W - left - 2 * GAP_OUT, h: H - 2 * GAP_OUT };
        dwindle(area, tiled.length, ws.ratio).forEach((r, k) => rects.set(tiled[k], r));
        for (const w of ws.wins) {
          if (w.fullscreen) rects.set(w, { x: 6, y: 6, w: W - 12, h: H - 12 });
          else if (w.floating) rects.set(w, this.#clamp(w.rect || (w.rect = this.#centered(w.size))));
        }
      }
      for (const w of ws.wins) {
        const r = rects.get(w);
        const hidden = !visible || (mobile && w !== this.focused);
        w.el.classList.toggle("ws-hidden", hidden);
        w.el.classList.toggle("ws-in", visible && animateWs);
        w.el.classList.toggle("floating", w.floating && !mobile);
        w.el.classList.toggle("fullscreen", w.fullscreen);
        Object.assign(w.el.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
      }
    }
    clearTimeout(this._rz);
    this._rz = setTimeout(() => this.current.forEach((w) => w.onResize?.()), 240);
  }

  #centered(size) {
    const W = this.layer.clientWidth, H = this.layer.clientHeight;
    const w = Math.min(size.w, W - 40), hh = Math.min(size.h, H - 40);
    const off = (this.current.filter((x) => x.floating).length % 5) * 24;
    return { x: (W - w) / 2 + off, y: Math.max(14, (H - hh) / 2.4) + off, w, h: hh };
  }

  #clamp(r) {
    const W = this.layer.clientWidth, H = this.layer.clientHeight;
    r.w = Math.max(260, Math.min(r.w, W)); r.h = Math.max(160, Math.min(r.h, H));
    r.x = Math.max(-r.w + 120, Math.min(r.x, W - 120)); r.y = Math.max(0, Math.min(r.y, H - 40));
    return r;
  }

  // Drag: move a floating window, or drop a tiled one on another to swap them.
  #dragging(win) {
    const startDrag = (e, mode) => {
      if (e.button !== 0 || this.mobile || win.fullscreen) return;
      if (mode === "move" && e.target.closest("button")) return;
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY;
      const r0 = { ...(win.rect || {}) };
      document.body.classList.add("wm-dragging");
      win.el.classList.add("dragging");
      let target = null;
      const move = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (win.floating) {
          if (mode === "move") Object.assign(win.rect, { x: r0.x + dx, y: r0.y + dy });
          else Object.assign(win.rect, { w: Math.max(260, r0.w + dx), h: Math.max(160, r0.h + dy) });
          Object.assign(win.el.style, { left: win.rect.x + "px", top: win.rect.y + "px", width: win.rect.w + "px", height: win.rect.h + "px" });
        } else if (mode === "move") {
          win.el.style.transform = `translate(${dx}px, ${dy}px) scale(.97)`;
          win.el.style.pointerEvents = "none";
          const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".win");
          const other = this.current.find((w) => w.el === under && w !== win && !w.floating);
          if (target !== other) { target?.el.classList.remove("drop-target"); target = other; target?.el.classList.add("drop-target"); }
        }
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        document.body.classList.remove("wm-dragging");
        win.el.classList.remove("dragging");
        win.el.style.transform = "";
        win.el.style.pointerEvents = "";
        if (target) {
          target.el.classList.remove("drop-target");
          const list = this.current, a = list.indexOf(win), b = list.indexOf(target);
          [list[a], list[b]] = [list[b], list[a]];
        }
        this.layout();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    };
    win.bar.addEventListener("pointerdown", (e) => startDrag(e, "move"));
    win.bar.addEventListener("dblclick", (e) => { if (!e.target.closest("button")) this.toggleFullscreen(win); });
    win.el.querySelector(".win-resize").addEventListener("pointerdown", (e) => { if (win.floating) startDrag(e, "resize"); });
  }

  /** Change the first split of the current workspace (Mod+Shift+←/→). */
  nudgeRatio(d) {
    const ws = this.ws[this.cur];
    ws.ratio = Math.min(0.8, Math.max(0.25, ws.ratio + d));
    this.layout();
  }
}

/** Dwindle: each window takes `ratio` of the remaining area along its longer side. */
export function dwindle(area, n, ratio = 0.6) {
  const out = [];
  let r = { ...area };
  for (let i = 0; i < n; i++) {
    if (i === n - 1) { out.push(r); break; }
    const k = i === 0 ? ratio : 0.5;
    if (r.w >= r.h * 1.1) {
      const w1 = Math.round((r.w - GAP_IN) * k);
      out.push({ x: r.x, y: r.y, w: w1, h: r.h });
      r = { x: r.x + w1 + GAP_IN, y: r.y, w: r.w - w1 - GAP_IN, h: r.h };
    } else {
      const h1 = Math.round((r.h - GAP_IN) * k);
      out.push({ x: r.x, y: r.y, w: r.w, h: h1 });
      r = { x: r.x, y: r.y + h1 + GAP_IN, w: r.w, h: r.h - h1 - GAP_IN };
    }
  }
  return out;
}
