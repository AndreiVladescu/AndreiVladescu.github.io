// Themes, backgrounds and desklets (Cinnamon's "Themes", "Backgrounds" and "Desklets").
import { h } from "./util.js";
import { initDesklets, DESKLETS } from "./desklets.js";

export const THEMES = {
  sand: { name: "Mint-Y Sand", accent: "#c5a07c" },
  basalt: { name: "Basalt", accent: "#f07f3c" },
  aqua: { name: "Mint-Y Aqua", accent: "#1f9ede" },
};
export const BACKGROUNDS = {
  earth: { name: "Earth & Moon", desc: "Animated, NASA imagery" },
  bench: { name: "Workbench", desc: "The Deco X55 on the probe station, toon-shaded" },
  honeycomb: { name: "Honeycomb", desc: "Basalt hexagons" },
  plain: { name: "Plain", desc: "Dark gradient, no animation" },
};

const get = (k, d) => localStorage.getItem("desk." + k) ?? d;
const set = (k, v) => localStorage.setItem("desk." + k, v);

export function initAppearance(os) {
  const state = {
    theme: get("theme", "sand"),
    bg: get("bg", "earth"),
  };
  let canvas = document.getElementById("wallpaper");

  function applyTheme() {
    const t = THEMES[state.theme] || THEMES.sand;
    document.documentElement.dataset.theme = state.theme;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(t.accent.slice(i, i + 2), 16));
    const st = document.documentElement.style;
    st.setProperty("--accent", t.accent);
    st.setProperty("--sel", `rgba(${r}, ${g}, ${b}, .30)`);
    st.setProperty("--sel-b", `rgba(${r}, ${g}, ${b}, .55)`);
  }
  // animated backgrounds are three.js scenes, loaded when picked
  const SCENES = { earth: async () => (await import("./wallpaper.js")).startEarth, bench: async () => (await import("./bench.js")).startBench };
  let live = null, liveId = null, pending = 0;
  async function applyBg() {
    const want = state.bg, my = ++pending;
    document.body.dataset.bg = want;
    if (liveId === want) return;
    if (live) { live.stop(); live = null; liveId = null; canvas.classList.remove("on"); }
    if (!SCENES[want]) { canvas.hidden = true; return; }
    canvas.hidden = false;
    try {
      // a fresh canvas: a WebGL context can't be reused by the next renderer once disposed
      const fresh = canvas.cloneNode(false);
      canvas.replaceWith(fresh); canvas = fresh;
      const start = await SCENES[want]();
      const scene = await start(canvas, {
        isCovered: () => os.wm.windows.some((w) => !w.minimized && (w.state === "max" || os.wm.mobile)),
      });
      if (my !== pending) { scene.stop(); return; }
      live = scene; liveId = want;
      canvas.classList.add("on");
    } catch (e) { console.warn("wallpaper:", e); canvas.hidden = true; document.body.dataset.bg = "plain"; }
  }

  applyTheme();
  const desklets = initDesklets(os);
  // the wallpaper waits until the desktop is up
  // Safari (and so every iOS browser) has no requestIdleCallback
  if (window.requestIdleCallback) requestIdleCallback(() => applyBg(), { timeout: 1500 });
  else setTimeout(applyBg, 300);

  os.appearance = {
    state,
    setTheme(v) { state.theme = v; set("theme", v); applyTheme(); },
    setBg(v) { state.bg = v; set("bg", v); applyBg(); },
    desklets,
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
        card("bg", id, b.name, b.desc, `background: ${id === "earth" ? "radial-gradient(circle at 70% 55%, #3a76c4 0 22%, #0e2140 23%, #05070b 40%)" : id === "bench" ? "radial-gradient(circle at 62% 58%, #6dff8e 0 2%, rgba(60,220,100,.35) 6%, transparent 16%), linear-gradient(160deg, transparent 0 38%, #1b1b1d 38% 70%, transparent 70%), linear-gradient(180deg, #2a1a10, #5a3a22)" : id === "honeycomb" ? "#0c0c0c url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='48'%3E%3Cpath d='M14 0l14 8v16l-14 8L0 24V8z' fill='none' stroke='%23f07f3c' stroke-opacity='.5'/%3E%3C/svg%3E\")" : "linear-gradient(170deg, #20262a, #111415)"}`,
        a.state.bg === id, (v) => a.setBg(v)))),
      h("h3", {}, "Desklets"),
      ...Object.entries(DESKLETS).map(([id, d]) => h("label", { class: "st-row" },
        h("input", { type: "checkbox", checked: a.desklets.on(id) || null, onchange: (e) => a.desklets.toggle(id, e.target.checked) }),
        h("span", {}, h("b", {}, d.name), " · ", h("small", {}, d.desc)))),
      h("p", { class: "st-note" }, "Choices are saved in this browser."));
  }
  render();
  return os.wm.open({ title: "System Settings — Appearance", icon: "settings", app: "settings", body, size: { w: 620, h: 560 } });
}
