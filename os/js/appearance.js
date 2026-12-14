// Themes, backgrounds and desklets (Cinnamon's "Themes", "Backgrounds" and "Desklets").
import { h, icon } from "./util.js";

export const THEMES = {
  sand: { name: "Mint-Y Sand", accent: "#c5a07c" },
  basalt: { name: "Basalt", accent: "#f07f3c" },
  aqua: { name: "Mint-Y Aqua", accent: "#1f9ede" },
};
export const BACKGROUNDS = {
  earth: { name: "Earth & Moon", desc: "Animated, NASA imagery" },
  honeycomb: { name: "Honeycomb", desc: "Basalt hexagons" },
  plain: { name: "Plain", desc: "Dark gradient, no animation" },
};
const CARD = "https://raw.githubusercontent.com/AndreiVladescu/AndreiVladescu/output/basalt-contributions.svg";
const PROFILE = "https://github.com/AndreiVladescu";

const get = (k, d) => localStorage.getItem("desk." + k) ?? d;
const set = (k, v) => localStorage.setItem("desk." + k, v);

export function initAppearance(os) {
  const state = {
    theme: get("theme", "sand"),
    bg: get("bg", "earth"),
    desklet: get("desklet", innerWidth >= 1100 ? "on" : "off"),
  };
  let earth = null;
  const canvas = document.getElementById("wallpaper");

  function applyTheme() {
    const t = THEMES[state.theme] || THEMES.sand;
    document.documentElement.dataset.theme = state.theme;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(t.accent.slice(i, i + 2), 16));
    const st = document.documentElement.style;
    st.setProperty("--accent", t.accent);
    st.setProperty("--sel", `rgba(${r}, ${g}, ${b}, .30)`);
    st.setProperty("--sel-b", `rgba(${r}, ${g}, ${b}, .55)`);
  }
  async function applyBg() {
    document.body.dataset.bg = state.bg;
    if (state.bg === "earth" && !earth) {
      canvas.hidden = false;
      try {
        earth = await (await import("./wallpaper.js")).startEarth(canvas, {
          isCovered: () => os.wm.windows.some((w) => !w.minimized && (w.state === "max" || os.wm.mobile)),
        });
        canvas.classList.add("on");
      } catch (e) { console.warn("wallpaper:", e); canvas.hidden = true; document.body.dataset.bg = "plain"; }
    } else if (state.bg !== "earth" && earth) {
      earth.stop(); earth = null; canvas.classList.remove("on"); canvas.hidden = true;
    }
  }

  // ── contributions desklet ──
  let desklet = null;
  function applyDesklet() {
    if (state.desklet === "on" && !desklet) desklet = makeDesklet();
    else if (state.desklet !== "on" && desklet) { desklet.remove(); desklet = null; }
  }
  function makeDesklet() {
    const img = h("img", { src: CARD, alt: "GitHub contributions, honeycomb calendar", draggable: "false", referrerpolicy: "no-referrer",
      onerror: () => el.remove() });
    const el = h("div", { class: "desklet", title: "GitHub contributions. Drag to move; double-click to open the profile." },
      h("div", { class: "dk-bar" }, h("span", {}, "GitHub contributions"),
        h("button", { "aria-label": "Remove desklet", title: "Remove desklet", html: icon("close", 12), onclick: () => { state.desklet = "off"; set("desklet", "off"); applyDesklet(); } })),
      img);
    const pos = JSON.parse(get("desklet.pos", "null") || "null");
    if (pos) Object.assign(el.style, { left: pos.x + "px", top: pos.y + "px", right: "auto" });
    el.addEventListener("dblclick", () => window.open(PROFILE, "_blank", "noopener"));
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      e.preventDefault();
      const r = el.getBoundingClientRect(), pr = el.parentElement.getBoundingClientRect();
      const ox = e.clientX - r.left, oy = e.clientY - r.top;
      const move = (ev) => {
        const x = Math.max(0, Math.min(pr.width - r.width, ev.clientX - pr.left - ox));
        const y = Math.max(0, Math.min(pr.height - 40, ev.clientY - pr.top - oy));
        Object.assign(el.style, { left: x + "px", top: y + "px", right: "auto" });
      };
      const up = () => {
        removeEventListener("pointermove", move); removeEventListener("pointerup", up);
        set("desklet.pos", JSON.stringify({ x: el.offsetLeft, y: el.offsetTop }));
      };
      addEventListener("pointermove", move); addEventListener("pointerup", up);
    });
    document.getElementById("desktop").insertBefore(el, document.getElementById("windows"));
    return el;
  }

  applyTheme();
  applyDesklet();
  // the wallpaper waits until the desktop is up
  requestIdleCallback?.(() => applyBg(), { timeout: 1500 }) ?? setTimeout(applyBg, 300);

  os.appearance = {
    state,
    setTheme(v) { state.theme = v; set("theme", v); applyTheme(); },
    setBg(v) { state.bg = v; set("bg", v); applyBg(); },
    setDesklet(on) { state.desklet = on ? "on" : "off"; set("desklet", state.desklet); applyDesklet(); },
  };
}

/** System Settings window: themes, backgrounds, desklets. */
export function launchSettings(os) {
  const a = os.appearance;
  const card = (group, id, label, sub, preview, on, pick) =>
    h("button", { class: "st-card" + (on ? " on" : ""), "data-group": group, "data-id": id, onclick: () => { pick(id); render(); } },
      h("span", { class: "st-prev", style: preview }), h("b", {}, label), sub ? h("small", {}, sub) : null);
  const body = h("div", { class: "settings" });
  function render() {
    body.replaceChildren(
      h("h3", {}, "Theme"),
      h("div", { class: "st-grid" }, ...Object.entries(THEMES).map(([id, t]) =>
        card("theme", id, t.name, "", `background: linear-gradient(135deg, #2b2b2b 55%, ${t.accent} 55%)`, a.state.theme === id, (v) => a.setTheme(v)))),
      h("h3", {}, "Background"),
      h("div", { class: "st-grid" }, ...Object.entries(BACKGROUNDS).map(([id, b]) =>
        card("bg", id, b.name, b.desc, `background: ${id === "earth" ? "radial-gradient(circle at 70% 55%, #3a76c4 0 22%, #0e2140 23%, #05070b 40%)" : id === "honeycomb" ? "#0c0c0c url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='48'%3E%3Cpath d='M14 0l14 8v16l-14 8L0 24V8z' fill='none' stroke='%23f07f3c' stroke-opacity='.5'/%3E%3C/svg%3E\")" : "linear-gradient(170deg, #20262a, #111415)"}`,
        a.state.bg === id, (v) => a.setBg(v)))),
      h("h3", {}, "Desklets"),
      h("label", { class: "st-row" }, h("input", { type: "checkbox", checked: a.state.desklet === "on" || null, onchange: (e) => a.setDesklet(e.target.checked) }),
        h("span", {}, "GitHub contributions (honeycomb calendar)")),
      h("p", { class: "st-note" }, "Choices are saved in this browser."));
  }
  render();
  return os.wm.open({ title: "System Settings — Appearance", icon: "settings", app: "settings", body, size: { w: 620, h: 560 } });
}
