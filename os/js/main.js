// A Cinnamon-style desktop that runs in the browser.
import { h, icon, folderArt, docArt, gameArt, computerArt, LOGO_0X } from "./util.js";
import { initAppearance, launchSettings } from "./appearance.js";
import { webgpuHelpHtml } from "./webgpu-help.js";
import { WM } from "./wm.js";
import { buildFS, nodeAt, resolve, kind, DESKTOP, HOME, CONFIDENTIAL, walk, pathStr } from "./vfs.js";
import { buildKB } from "./kb.js";
import { launchBrowser } from "./apps/browser.js";
import { launchFiles } from "./apps/files.js";
import { launchTerminal } from "./apps/terminal.js";
import { launchDoom } from "./apps/doom.js";
import { openText, openImage, openUrl, openInfo, openLocked } from "./apps/viewers.js";
import { showMenu } from "./ctxmenu.js";
import { BACKGROUNDS } from "./appearance.js";

const $ = (s) => document.querySelector(s);

async function main() {
  const [data, profile] = await Promise.all([
    fetch("os/data/projects.json").then((r) => r.json()),
    fetch("os/data/profile.json").then((r) => r.json()),
  ]);
  const fs = buildFS(data, profile);
  const kb = buildKB(data, profile);

  const os = { data, profile, fs, kb };
  const icons = $("#icons");
  os.wm = new WM($("#windows"), { leftReserve: () => iconReserve(), onChange: () => panel.update() });
  let iconReserve = () => 0;

  // ── apps ──
  const APPS = {
    browser: { name: "Web Browser", icon: "globe", desc: "The classic portfolio page", run: (a) => launchBrowser(os, a) },
    files: { name: "Files", icon: "files", desc: "Projects and documents", run: (a) => launchFiles(os, a) },
    terminal: { name: "Terminal", icon: "terminal", desc: "A small zsh-like shell", run: (a) => launchTerminal(os, a) },
    assistant: { name: "Assistant", icon: "spark", desc: "Ask a local AI model about Andrei", run: async (a) => (await import("./apps/assistant.js")).launchAssistant(os, a) },
    linux: { name: "Linux VM (Debian)", icon: "linux", desc: "Debian 12 in your browser: apt, nmap, gdb, xxd (v86)", run: async () => (await import("./apps/linux.js")).launchLinux(os) },
    doom: { name: "DOOM (shareware)", icon: "game", art: "doom", desc: "The game Andrei ported to an intercom tablet, with sound", run: () => launchDoom(os) },
    bugbounty: { name: "Bug Bounty", icon: "game", art: "bounty", desc: "Arcade shooter: clear bugs and malware off a circuit board", run: async () => (await import("./apps/bugbounty.js")).launchBugBounty(os) },
    pdf: { name: "PDF Viewer", icon: "pdf", desc: "Datasheets and schematics (pdf.js)", run: async (a) => (await import("./apps/pdf.js")).launchPdf(os, a.src || null) },
    flasher: { name: "ESP32 Bit Pirate Flasher", icon: "chip", desc: "geo-tp's web flasher for the Bit Pirate firmware (Chrome/Edge, USB)",
      run: () => launchBrowser(os, { url: "https://geo-tp.github.io/ESP32-Bit-Pirate/webflasher/", size: { w: 1100, h: 780 } }) },
    passwords: { name: "Password Generator", icon: "lock", desc: "Passwords, passphrases and PINs, made locally", run: async () => (await import("./apps/passwords.js")).launchPasswords(os) },
    settings: { name: "System Settings", icon: "settings", desc: "Theme, background and desklets", run: () => launchSettings(os) },
    webgpu: { name: "WebGPU help", icon: "info", desc: "Turn on WebGPU so the AI can run here", run: () => os.wm.open({ title: "WebGPU help", icon: "info", app: "info", dialog: true,
      size: { w: 520, h: 420 }, body: h("div", { class: "vw-md md", html: webgpuHelpHtml() }) }) },
  };
  os.APPS = APPS;

  // The mouse's side buttons (4 = back, 5 = forward) go to the window under the pointer
  // (Files, Web Browser), instead of making the browser leave the desktop.
  const sideButtons = (e) => {
    if (e.button !== 3 && e.button !== 4) return;
    e.preventDefault(); e.stopPropagation();
    if (e.type !== "mouseup") return;
    const el = e.target.closest?.(".win");
    const w = (el && os.wm.windows.find((x) => x.el === el)) || os.wm.focused;
    w?.nav?.[e.button === 3 ? "back" : "fwd"]?.();
  };
  for (const t of ["mousedown", "mouseup", "auxclick"]) document.addEventListener(t, sideButtons, true);
  os.openApp = (name, args = {}) => APPS[name].run(args);

  os.openPath = async (parts) => {
    const node = nodeAt(fs, parts);
    if (!node) {
      if (parts[parts.length - 1] === CONFIDENTIAL) return openLocked(os);
      return os.notify("Not found", pathStr(parts));
    }
    switch (kind(node)) {
      case "dir": return launchFiles(os, { path: parts });
      case "locked": return openLocked(os);
      case "md": case "text": case "code": return openText(os, node, parts);
      case "image": return openImage(os, node, parts);
      case "url": return openUrl(os, node);
      case "app": return os.openApp(node.meta.launch);
      case "model": return (await import("./apps/model.js")).openModel(os, node, parts);
      case "kicad": return (await import("./apps/kicad.js")).openKicad(os, node, parts);
      case "pdf": return (await import("./apps/pdf.js")).openPdf(os, node);
      default: return openInfo(os, node, parts);
    }
  };

  // ── notifications ──
  const notes = $("#notes");
  os.notify = (title, body = "", ic = "info", ms = 4500) => {
    const n = h("div", { class: "note", role: "status" },
      h("span", { class: "note-ic", html: icon(ic, 18) }), h("div", {}, h("b", {}, title), body ? h("p", {}, body) : null));
    n.onclick = () => n.remove();
    notes.append(n);
    setTimeout(() => { n.classList.add("out"); setTimeout(() => n.remove(), 300); }, ms);
  };

  // ── desktop icons ──
  const desktopNode = nodeAt(fs, DESKTOP);
  const entries = [
    { name: "Home", art: computerArt(52), open: () => launchFiles(os, { path: HOME }), tip: "Home folder" },
    ...[...data.projects.map((p) => p.name), "Publications", "about-me.md", "Games", CONFIDENTIAL].map((name) => {
      const node = desktopNode.children.get(name);
      if (!node) return null;
      const k = kind(node), p = node.meta.project;
      return { name, k, tip: p ? `${p.title}\n${p.desc}` : name,
        art: k === "dir" ? folderArt(52, { thumb: p?.thumb, games: node.meta.games }) : k === "locked" ? folderArt(52, { locked: true }) : docArt(name, k, 48, node.meta),
        open: () => os.openPath([...DESKTOP, name]) };
    }).filter(Boolean),
  ];
  const godMode = () => localStorage.getItem("desk.unlocked") === "1";
  const items = [];
  for (const it of entries) {
    let dragged = false;
    const el = h("button", {
      class: `dicon${it.k === "locked" ? " k-locked" : ""}`, title: it.tip, "aria-label": it.name,
      ondblclick: it.open,
      onclick: () => {
        if (dragged) { dragged = false; return; }
        icons.querySelectorAll(".dicon.sel").forEach((x) => x.classList.remove("sel"));
        el.classList.add("sel");
        if (matchMedia("(pointer: coarse)").matches) it.open();
      },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); it.open(); } },
    },
      h("span", { class: "d-art", html: it.art }, it.k === "locked" ? h("span", { class: "stamp" }, godMode() ? "UNLOCKED" : "CONFIDENTIAL") : null),
      h("span", { class: "dlabel" }, it.name));
    if (it.k === "locked" && godMode()) el.classList.add("god");
    const item = { ...it, el, cell: null };
    items.push(item);
    icons.append(el);
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !icons.classList.contains("free") || e.pointerType === "touch") return;
      const sx = e.clientX, sy = e.clientY, ox = el.offsetLeft, oy = el.offsetTop;
      let moving = false;
      const move = (ev) => {
        if (!moving && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        if (!moving) { moving = true; el.classList.add("drag"); }
        el.style.left = ox + ev.clientX - sx + "px";
        el.style.top = oy + ev.clientY - sy + "px";
      };
      const up = () => {
        removeEventListener("pointermove", move); removeEventListener("pointerup", up);
        if (!moving) return;
        dragged = true; setTimeout(() => (dragged = false), 0);
        el.classList.remove("drag");
        const { cols, rows } = gridSize();
        const c = Math.max(0, Math.min(cols - 1, Math.round((el.offsetLeft - GRID.x) / GRID.w)));
        const r = Math.max(0, Math.min(rows - 1, Math.round((el.offsetTop - GRID.y) / GRID.h)));
        const other = items.find((o) => o !== item && o.cell && o.cell[0] === c && o.cell[1] === r);
        if (other) other.cell = item.cell; // swap places
        item.cell = [c, r];
        saveIcons();
        placeIcons();
      };
      addEventListener("pointermove", move); addEventListener("pointerup", up);
    });
  }
  $("#desktop").addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".dicon")) icons.querySelectorAll(".dicon.sel").forEach((x) => x.classList.remove("sel"));
  });

  // Icons sit on a grid: projects flow down from the top-left, Home and the confidential
  // folder share the bottom-right corner. Dragged icons snap to the nearest cell (swapping
  // with an icon already there); the layout is kept in this browser.
  const GRID = { w: 100, h: 102, x: 6, y: 10 };
  const ICONS_KEY = "desk.icons";
  const gridSize = () => ({ cols: Math.max(2, Math.floor((icons.clientWidth - GRID.x * 2) / GRID.w)), rows: Math.max(3, Math.floor((icons.clientHeight - GRID.y * 2) / GRID.h)) });
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(ICONS_KEY) || "{}"); } catch {}
  const saveIcons = () => {
    saved = Object.fromEntries(items.filter((i) => i.cell).map((i) => [i.name, i.cell]));
    localStorage.setItem(ICONS_KEY, JSON.stringify(saved));
  };
  os.arrangeIcons = () => { saved = {}; localStorage.removeItem(ICONS_KEY); items.forEach((i) => (i.cell = null)); placeIcons(); };
  function placeIcons() {
    const free = innerWidth >= 760;
    icons.classList.toggle("free", free);
    if (!free) { items.forEach((i) => { i.el.style.left = i.el.style.top = ""; }); return; }
    const { cols, rows } = gridSize();
    const taken = new Set(), key = (c, r) => c + "," + r;
    const take = (i, c, r) => { i.cell = [c, r]; taken.add(key(c, r)); };
    const nearest = (c, r) => {
      for (let d = 0; d < cols + rows; d++)
        for (let dc = -d; dc <= d; dc++) for (const dr of [d - Math.abs(dc), Math.abs(dc) - d]) {
          const cc = c + dc, rr = r + dr;
          if (cc >= 0 && rr >= 0 && cc < cols && rr < rows && !taken.has(key(cc, rr))) return [cc, rr];
        }
      return [0, 0];
    };
    const pinned = { Games: [cols - 3, rows - 1], Home: [cols - 2, rows - 1], [CONFIDENTIAL]: [cols - 1, rows - 1] };
        // saved positions first, then the corner pair, then everything else in column order
    for (const i of items) { const w = saved[i.name]; i.cell = null; if (w) take(i, ...nearest(Math.min(w[0], cols - 1), Math.min(w[1], rows - 1))); }
    for (const i of items) if (!i.cell && pinned[i.name]) take(i, ...nearest(...pinned[i.name]));
    let n = 0;
    for (const i of items) {
      if (i.cell) continue;
      while (taken.has(key(Math.floor(n / rows), n % rows))) n++;
      take(i, Math.floor(n / rows), n % rows);
    }
    for (const i of items) Object.assign(i.el.style, { left: GRID.x + i.cell[0] * GRID.w + "px", top: GRID.y + i.cell[1] * GRID.h + "px" });
  }
  // new windows open to the right of the icons in the left half of the screen
  iconReserve = () => {
    if (!icons.classList.contains("free")) return 0;
    const half = gridSize().cols / 2;
    const used = items.filter((i) => i.cell && i.cell[0] < half).map((i) => i.cell[0] + 1);
    return used.length ? GRID.x + Math.max(...used) * GRID.w : 0;
  };
  placeIcons();
  new ResizeObserver(placeIcons).observe($("#desktop"));

  initAppearance(os);
  const panel = buildPanel(os, APPS);
  const menu = buildMenu(os, APPS);
  os.menu = menu;

  // ── right-click menus ──
  // The browser's menu ("Save page as…") is replaced on the desktop, icons, desklets, the
  // panel and window title bars. Inside windows, text fields, selections and links keep the
  // browser's menu, and Shift+right-click always gives it.
  const SITE_REPO = "https://github.com/AndreiVladescu/AndreiVladescu.github.io";
  const desktopMenu = () => [
    { label: "Open Terminal", icon: "terminal", hint: "Ctrl+Alt+T", action: () => os.openApp("terminal") },
    { label: "Open Files", icon: "files", hint: "Super+E", action: () => os.openApp("files") },
    { label: "Ask the assistant", icon: "spark", action: () => os.openApp("assistant") },
    { label: "Boot the Linux VM", icon: "linux", action: () => os.openApp("linux") },
    "-",
    { label: "Change background", icon: "image", sub: Object.entries(BACKGROUNDS).map(([id, b]) =>
      ({ label: b.name, radio: true, checked: os.appearance.state.bg === id, action: () => os.appearance.setBg(id) })) },
    { label: "Desklets", icon: "grid", sub: Object.entries(os.appearance.desklets.list).map(([id, d]) =>
      ({ label: d.name, checked: os.appearance.desklets.on(id), action: () => os.appearance.desklets.toggle(id, !os.appearance.desklets.on(id)) })) },
    { label: "Arrange icons", icon: "desktop", action: () => os.arrangeIcons(), disabled: !icons.classList.contains("free") },
    { label: "Show desktop", icon: "min", hint: "Super+D", action: () => os.wm.showDesktop() },
    "-",
    { label: "System Settings", icon: "settings", action: () => os.openApp("settings") },
    { label: "View this site's source", icon: "github", action: () => window.open(SITE_REPO, "_blank", "noopener") },
  ];
  const iconMenu = (it) => {
    const node = it.name === "Home" ? null : desktopNode.children.get(it.name);
    const p = node?.meta?.project;
    return [
      { label: "Open", icon: "folder", action: it.open },
      it.k === "locked" ? { label: "Try a passphrase…", icon: "lock", action: it.open } : null,
      p?.repo ? { label: "Open on GitHub", icon: "github", action: () => window.open("https://github.com/" + p.repo, "_blank", "noopener") } : null,
      p ? { label: "Ask the assistant about it", icon: "spark", action: () => os.openApp("assistant", { question: `Tell me about ${p.title}` }) } : null,
      it.name !== "Home" ? { label: "Show in Files", icon: "files", action: () => launchFiles(os, { path: DESKTOP }) } : null,
      "-",
      { label: "Arrange icons", icon: "desktop", action: () => os.arrangeIcons(), disabled: !icons.classList.contains("free") },
    ];
  };
  const windowMenu = (w) => [
    w.dialog ? null : { label: "Minimise", icon: "min", action: () => os.wm.minimize(w) },
    w.dialog ? null : { label: w.state === "max" ? "Restore" : "Maximise", icon: "max", action: () => os.wm.toggleMax(w) },
    w.dialog || os.wm.mobile ? null : { label: "Tile left", icon: "back", hint: "Super+←", action: () => os.wm.snap(w, "left") },
    w.dialog || os.wm.mobile ? null : { label: "Tile right", icon: "fwd", hint: "Super+→", action: () => os.wm.snap(w, "right") },
    w.dialog ? null : "-",
    { label: "Close", icon: "close", hint: "Alt+F4", action: () => os.wm.close(w) },
  ];
  document.addEventListener("contextmenu", (e) => {
    if (e.shiftKey) return;
    const t = e.target;
    if (t.closest?.("input, textarea, select, [contenteditable]")) return;
    const bar = t.closest(".win-bar"), win = t.closest(".win");
    let menuItems = null;
    if (bar) menuItems = windowMenu(os.wm.windows.find((w) => w.el === win) || os.wm.focused);
    else if (win || t.closest(".ctx")) return; // apps keep the browser's menu (copy, links, images)
    else if (t.closest(".dicon")) {
      const it = iconByEl(t.closest(".dicon"));
      icons.querySelectorAll(".dicon.sel").forEach((x) => x.classList.remove("sel"));
      it.el.classList.add("sel");
      menuItems = iconMenu(it);
    } else if (t.closest(".desklet")) {
      const dk = t.closest(".desklet"), id = [...dk.classList].find((c) => c.startsWith("dk-") && os.appearance.desklets.list[c.slice(3)])?.slice(3);
      if (t.closest("a") && !t.closest(".dk-bar")) return;
      menuItems = [
        { label: "Open on GitHub", icon: "github", action: () => window.open("https://github.com/AndreiVladescu", "_blank", "noopener") },
        id ? { label: "Remove this desklet", icon: "close", action: () => os.appearance.desklets.toggle(id, false) } : null,
        { label: "Desklet settings", icon: "settings", action: () => os.openApp("settings") },
      ];
    } else if (t.closest("#panel")) {
      menuItems = [
        { label: "Show desktop", icon: "desktop", hint: "Super+D", action: () => os.wm.showDesktop() },
        { label: "Lock screen", icon: "lock", hint: "Super+L", action: () => os.lock() },
        "-",
        { label: "System Settings", icon: "settings", action: () => os.openApp("settings") },
      ];
    } else if (t.closest("#desktop")) menuItems = desktopMenu();
    if (!menuItems) return;
    e.preventDefault();
    showMenu(e.clientX, e.clientY, menuItems);
  });
  const iconByEl = (el) => items.find((i) => i.el === el);

  // ── keybindings (Cinnamon defaults, where a browser lets a page have them) ──
  let superAlone = false;
  window.addEventListener("keydown", (e) => {
    if (e.key === "Meta") { superAlone = true; return; }
    superAlone = false;
    const k = e.key.toLowerCase();
    const w = os.wm.focused;
    if (e.altKey && e.key === "F1") { e.preventDefault(); return menu.toggle(); }
    if (e.ctrlKey && e.altKey && k === "t") { e.preventDefault(); return os.openApp("terminal"); }
    if (e.altKey && !e.ctrlKey && e.code === "Digit3" && w?.open3d) { e.preventDefault(); return w.open3d(); }
    if (!e.metaKey) return;
    // on a Mac, Cmd + arrows / L / D / E edit text and drive the browser: leave them alone there
    if (/Mac|iPhone|iPad/.test(navigator.platform) || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    const act = {
      arrowup: () => w && w.state !== "max" && os.wm.toggleMax(w),
      arrowdown: () => w && (w.state === "normal" ? os.wm.minimize(w) : ((w.state = "normal"), os.wm.apply(w))),
      arrowleft: () => os.wm.snap(w, "left"),
      arrowright: () => os.wm.snap(w, "right"),
      d: () => os.wm.showDesktop(),
      e: () => os.openApp("files"),
      l: () => lock(),
    }[k];
    if (act) { e.preventDefault(); act(); }
  });
  window.addEventListener("keyup", (e) => { if (e.key === "Meta" && superAlone) { superAlone = false; menu.toggle(); } });

  // ── lock screen ──
  const lockEl = $("#lock");
  lockEl.querySelector(".lk-avatar").innerHTML = LOGO_0X(64);
  function lock() {
    lockEl.hidden = false;
    const tick = () => {
      if (lockEl.hidden) return;
      const d = new Date();
      lockEl.querySelector(".lk-time").textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      lockEl.querySelector(".lk-date").textContent = d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
      setTimeout(tick, 1000);
    };
    tick();
    setTimeout(() => lockEl.querySelector("button").focus(), 50);
  }
  lockEl.querySelector("button").onclick = () => { lockEl.classList.add("out"); setTimeout(() => { lockEl.hidden = true; lockEl.classList.remove("out"); }, 300); };
  os.lock = lock;

  // ── first windows ──
  document.body.classList.add("up");
  const W = os.wm.W, H = os.wm.H, left = iconReserve();
  const roomRight = W >= 1400 && (os.appearance.desklets.on("contrib") || os.appearance.desklets.on("activity")) ? 420 : 0;
  // the classic page fills the screen (un-maximising gives it a normal size); the terminal sits on top, bottom right
  const browserWin = launchBrowser(os, W >= 760 ? { url: "classic/", pos: { x: left + 14, y: 14 }, size: { w: Math.min(1240, W - left - 28 - roomRight), h: H - 28 } } : { url: "classic/" });
  if (W >= 760) os.wm.toggleMax(browserWin);
  if (W >= 1500) {
    const tw = 700, th = 440;
    launchTerminal(os, { run: ["fastfetch"], focus: false, size: { w: tw, h: th }, pos: { x: W - tw - 32, y: H - th - 18 } });
  }
  // a link from webvm-relay: remember the relay and boot the VM with a network
  const relayHash = location.hash.match(/^#vm-relay=(.+)$/);
  if (relayHash) {
    history.replaceState(null, "", location.pathname + location.search);
    // only a relay on this computer: a link must not route someone's VM through a stranger's server
    const u = unhash(relayHash[1]);
    let local = false;
    try { const x = new URL(u); local = /^wss?:$/.test(x.protocol) && ["127.0.0.1", "localhost", "[::1]"].includes(x.hostname); } catch {}
    if (local) { (await import("./apps/linux.js")).setRelay(u); os.openApp("linux"); }
    else os.notify("Relay link ignored", "A VM relay must run on this computer (ws://127.0.0.1:…).", "wifi", 8000);
  }
  const deep = relayHash ? "" : unhash(location.hash.replace(/^#\/?/, ""));
  if (deep) {
    const r = resolve(fs, deep.startsWith("/") ? deep : "/home/andrei/" + deep, HOME);
    if (r) os.openPath(r.parts);
  }
  if (!sessionStorage.getItem("welcomed")) {
    sessionStorage.setItem("welcomed", "1");
    setTimeout(() => os.notify("Welcome",
      W >= 760 ? "Double-click a folder to open it. The menu is in the bottom-left corner; the Terminal can boot a real Linux kernel." :
        "Tap a folder to open it. The menu is in the bottom-left corner.", "info", 7000), 700);
  }
  (await import("./apps/assistant.js")).assistantStartup(os);
}

// ─────────────────────────────────────────────────────────────────────────────
function buildPanel(os, APPS) {
  $("#menu-btn").innerHTML = LOGO_0X(24);
  $("#menu-btn").onclick = () => os.menu.toggle();
  $("#show-desktop").innerHTML = icon("desktop", 18);
  $("#show-desktop").onclick = () => os.wm.showDesktop();

  const PINNED = ["files", "terminal", "browser", "assistant"];
  $("#pinned").replaceChildren(...PINNED.map((id) => h("button", { class: "pn-btn", title: APPS[id].name, "aria-label": APPS[id].name,
    html: icon(APPS[id].icon, 19), onclick: () => os.openApp(id) })));

  const clock = $("#clock");
  const tick = () => {
    const d = new Date();
    clock.textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    clock.title = d.toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  };
  tick(); setInterval(tick, 10000);
  const cal = $("#calendar");
  clock.onclick = () => { cal.hidden = !cal.hidden; if (!cal.hidden) renderCalendar(cal); };
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest("#calendar, #clock")) cal.hidden = true; });

  const ai = $("#m-ai");
  ai.onclick = () => os.openApp("assistant");
  ai.insertAdjacentHTML("afterbegin", icon("spark", 17));
  os.setAIStatus = (state, p) => {
    ai.dataset.state = state;
    ai.title = state === "ready" ? "Assistant: model loaded" : state === "loading" ? `Assistant: loading ${Math.round((p || 0) * 100)}%` : "Assistant";
  };
  os.setAIStatus("off");
  const net = $("#m-net");
  const setNet = () => { net.innerHTML = icon(navigator.onLine ? "wifi" : "wifiOff", 17); net.title = navigator.onLine ? "Connected" : "Offline"; };
  addEventListener("online", setNet); addEventListener("offline", setNet); setNet();
  const batt = $("#m-bat");
  navigator.getBattery?.().then((b) => {
    const set = () => { batt.hidden = false; batt.innerHTML = icon("battery", 17) + `<span>${Math.round(b.level * 100)}%</span>`; batt.title = b.charging ? "Charging" : "On battery"; };
    b.addEventListener("levelchange", set); b.addEventListener("chargingchange", set); set();
  }).catch(() => {});

  const tasks = $("#tasks");
  return {
    update() {
      const { wm } = os;
      const order = [...wm.windows].sort((a, b) => a.id - b.id);
      const had = tasks.contains(document.activeElement) ? document.activeElement.dataset.win : null;
      tasks.replaceChildren(...order.map((w) => h("button", {
        class: "task" + (w === wm.focused && !w.minimized ? " on" : "") + (w.minimized ? " min" : ""),
        title: w.title, "data-win": w.id, onclick: () => wm.toggleFromPanel(w),
      }, h("span", { class: "task-ic", html: icon(w.icon, 16) }), h("span", { class: "task-t" }, w.title))));
      // keep keyboard focus on the same window's button after the rebuild
      if (had) tasks.querySelector(`[data-win="${had}"]`)?.focus({ preventScroll: true });
    },
  };
}

/** decodeURIComponent that leaves a malformed "%…" as it is instead of throwing */
function unhash(s) { try { return decodeURIComponent(s); } catch { return s; } }

function renderCalendar(el) {
  const now = new Date();
  let view = new Date(now.getFullYear(), now.getMonth(), 1);
  const draw = () => {
    const y = view.getFullYear(), m = view.getMonth();
    const first = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
    const days = new Date(y, m + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < first; i++) cells.push(h("span"));
    for (let d = 1; d <= days; d++) cells.push(h("span", { class: y === now.getFullYear() && m === now.getMonth() && d === now.getDate() ? "today" : "" }, String(d)));
    el.replaceChildren(
      h("div", { class: "cal-head" }, now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" })),
      h("div", { class: "cal-nav" },
        h("button", { "aria-label": "Previous month", onclick: () => { view = new Date(y, m - 1, 1); draw(); }, html: icon("back", 14) }),
        h("b", {}, view.toLocaleDateString([], { month: "long", year: "numeric" })),
        h("button", { "aria-label": "Next month", onclick: () => { view = new Date(y, m + 1, 1); draw(); }, html: icon("fwd", 14) })),
      h("div", { class: "cal-grid" }, ...["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => h("i", {}, d)), ...cells));
  };
  draw();
}

function buildMenu(os, APPS) {
  const root = $("#menu");
  const input = root.querySelector("input");
  const list = root.querySelector(".mn-list");
  const cats = root.querySelector(".mn-cats");
  const desc = root.querySelector(".mn-desc");
  let items = [], sel = 0, cat = "all";

  const appItems = () => Object.entries(APPS).map(([id, a]) => ({ label: a.name, sub: a.desc, art: a.art ? gameArt(a.art, 24) : icon(a.icon, 22), app: true, run: () => os.openApp(id) }));
  const projItems = () => os.data.projects.map((p) => ({ label: p.name, sub: p.title, art: folderArt(26, { thumb: p.thumb }), run: () => os.openPath([...DESKTOP, p.name]) }));
  const placeItems = () => [
    { label: "Home", sub: "/home/andrei", art: folderArt(24), run: () => os.openPath(HOME) },
    { label: "Desktop", sub: "~/Desktop", art: folderArt(24), run: () => os.openPath(DESKTOP) },
    { label: "Projects", sub: "~/Projects, by section", art: folderArt(24), run: () => os.openPath([...HOME, "Projects"]) },
    { label: "Publications", sub: `${os.data.publications.length} papers`, art: folderArt(24), run: () => os.openPath([...HOME, "Documents", "Publications"]) },
    { label: "Links", sub: "Other websites", art: folderArt(24), run: () => os.openPath([...HOME, "Links"]) },
    { label: CONFIDENTIAL, sub: "Locked", art: folderArt(24, { locked: true }), run: () => os.openPath([...DESKTOP, CONFIDENTIAL]) },
  ];
  const docItems = () => [
    { label: "about-me.md", sub: "Who is Andrei?", art: docArt("about-me.md", "md", 24), run: () => os.openPath([...HOME, "about-me.md"]) },
    ...os.data.publications.map((p) => ({ label: p.title, sub: p.venue || "Publication", art: docArt("x.pdf", "pdf", 24), run: () => os.openPath([...HOME, "Documents", "Publications"]) })),
  ];
  const CATS = [
    ["all", "All", () => [...appItems(), ...projItems(), ...placeItems(), ...docItems()]],
    ["apps", "Applications", appItems],
    ["projects", "Projects", projItems],
    ["places", "Places", placeItems],
    ["docs", "Documents", docItems],
  ];
  cats.replaceChildren(...CATS.map(([id, label]) => h("li", { role: "tab", "data-cat": id, onmouseenter: () => setCat(id), onclick: () => setCat(id) }, label)));

  root.querySelector(".mn-favs").replaceChildren(...["browser", "files", "terminal", "assistant", "linux", "settings"].map((id) =>
    h("button", { class: "mn-fav", title: APPS[id].name, "aria-label": APPS[id].name, html: icon(APPS[id].icon, 20), onclick: () => { close(); os.openApp(id); } })));
  root.querySelector(".mn-session").replaceChildren(
    h("button", { class: "mn-fav", title: "Lock screen (Super+L)", "aria-label": "Lock screen", html: icon("lock", 18), onclick: () => { close(); os.lock(); } }),
    h("button", { class: "mn-fav", title: "Log out to the classic site", "aria-label": "Log out to the classic site", html: icon("logout", 18), onclick: () => (location.href = "classic/") }),
    h("button", { class: "mn-fav", title: "Restart the desktop", "aria-label": "Restart", html: icon("power", 18), onclick: () => location.reload() }));

  let fileIndex = null;
  const files = () => (fileIndex ||= [...walk(nodeAt(os.fs, DESKTOP), DESKTOP)].filter((x) => x.node.type === "file")
    .map((x) => ({ label: x.node.name, sub: pathStr(x.parts.slice(0, -1)), art: docArt(x.node.name, kind(x.node), 24, x.node.meta), run: () => os.openPath(x.parts) })));

  function setCat(id) { if (input.value) return; cat = id; sel = 0; render(); }
  function render() {
    const q = input.value.trim().toLowerCase();
    cats.querySelectorAll("li").forEach((li) => li.classList.toggle("on", !q && li.dataset.cat === cat));
    if (q) {
      const score = (it) => {
        const l = it.label.toLowerCase();
        const m = l.startsWith(q) || l.split(/[\s_.-]+/).some((w) => w.startsWith(q)) ? 3 : l.includes(q) ? 2 : (it.sub || "").toLowerCase().includes(q) ? 1 : 0;
        return m && it.app ? m + 2 : m; // applications first, like Cinnamon
      };
      items = [...CATS[0][2](), ...files()].map((it) => [score(it), it]).filter(([s]) => s).sort((a, b) => b[0] - a[0]).slice(0, 50).map(([, it]) => it);
      if (q.length > 3) items.push({ label: `Ask: “${input.value.trim()}”`, sub: "Send this question to the assistant", art: icon("spark", 22), run: () => os.openApp("assistant", { question: input.value.trim() }) });
    } else items = CATS.find((c) => c[0] === cat)[2]();
    sel = Math.min(sel, Math.max(0, items.length - 1));
    list.replaceChildren(...items.map((it, i) => h("li", { role: "option",
      onclick: () => { sel = i; go(); }, onmousemove: () => { if (sel !== i) { sel = i; mark(); } } },
      h("span", { class: "mn-ic", html: it.art }), h("span", { class: "mn-label" }, it.label))));
    mark();
  }
  const mark = () => {
    [...list.children].forEach((li, i) => li.classList.toggle("on", i === sel));
    desc.textContent = items[sel] ? `${items[sel].label} — ${items[sel].sub || ""}` : input.value ? "No results" : "";
  };
  function go() { const it = items[sel]; close(); it?.run(); }
  function open() { root.hidden = false; input.value = ""; sel = 0; cat = "all"; render(); setTimeout(() => input.focus(), 10); }
  function close() { root.hidden = true; }
  input.addEventListener("input", () => { sel = 0; render(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); mark(); list.children[sel]?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); list.children[sel]?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter") { e.preventDefault(); go(); }
    else if (e.key === "Escape") close();
  });
  document.addEventListener("pointerdown", (e) => { if (!root.hidden && !e.target.closest("#menu, #menu-btn")) close(); });
  return { toggle: () => (root.hidden ? open() : close()), open, close };
}

main().catch((e) => {
  console.error(e);
  document.body.append(h("div", { class: "fatal" },
    h("p", {}, "The desktop failed to start: " + e.message),
    h("a", { href: "classic/" }, "Open the classic site →")));
});
