// VladOS: a Hyprland-style desktop that runs in the browser.
import { h, icon, esc } from "./util.js";
import { WM } from "./wm.js";
import { buildFS, nodeAt, resolve, kind, DESKTOP, HOME, CONFIDENTIAL, SECTION_LABEL, walk, pathStr } from "./vfs.js";
import { buildKB } from "./kb.js";
import { launchBrowser } from "./apps/browser.js";
import { launchFiles } from "./apps/files.js";
import { launchTerminal } from "./apps/terminal.js";
import { openText, openImage, openUrl, openInfo, openLocked } from "./apps/viewers.js";

const $ = (s) => document.querySelector(s);
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

async function main() {
  const [data, profile] = await Promise.all([
    fetch("os/data/projects.json").then((r) => r.json()),
    fetch("os/data/profile.json").then((r) => r.json()),
  ]);
  const fs = buildFS(data, profile);
  const kb = buildKB(data, profile);

  const os = { data, profile, fs, kb };
  const desktopEl = $("#desktop");
  const icons = $("#icons");
  os.wm = new WM($("#windows"), { reserved: () => (icons.offsetWidth ? icons.offsetWidth + 6 : 0), onChange: () => bar.update() });

  // ── apps ──
  const APPS = {
    browser: { name: "Web", icon: "globe", desc: "Browse the classic site", run: (a) => launchBrowser(os, a) },
    files: { name: "Files", icon: "files", desc: "Projects and documents", run: (a) => launchFiles(os, a) },
    terminal: { name: "Terminal", icon: "terminal", desc: "zsh-ish shell", run: (a) => launchTerminal(os, a) },
    assistant: { name: "Assistant", icon: "spark", desc: "Ask the local AI about Andrei", run: async (a) => (await import("./apps/assistant.js")).launchAssistant(os, a) },
    linux: { name: "Real Linux", icon: "linux", desc: "Boot Linux 6.8 in your browser (v86)", run: async () => (await import("./apps/linux.js")).launchLinux(os) },
  };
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
      case "model": return (await import("./apps/model.js")).openModel(os, node, parts);
      case "kicad": return (await import("./apps/kicad.js")).openKicad(os, node, parts);
      case "pdf": return openInfo(os, node, parts, "PDFs open best on GitHub.");
      default: return openInfo(os, node, parts);
    }
  };

  // ── notifications (mako-style) ──
  const notes = $("#notes");
  os.notify = (title, body = "", ic = "info", ms = 4200) => {
    const n = h("div", { class: "note", role: "status" },
      h("span", { class: "note-ic", html: icon(ic, 18) }), h("div", {}, h("b", {}, title), body ? h("p", {}, body) : null));
    n.onclick = () => n.remove();
    notes.append(n);
    setTimeout(() => { n.classList.add("out"); setTimeout(() => n.remove(), 300); }, ms);
  };

  // ── desktop icons ──
  const desktopNode = nodeAt(fs, DESKTOP);
  const order = [...data.projects.map((p) => p.name), "Publications", "about-me.md", CONFIDENTIAL];
  for (const name of order) {
    const node = desktopNode.children.get(name);
    if (!node) continue;
    const p = node.meta.project;
    const k = kind(node);
    const el = h("button", {
      class: `dicon k-${k} sec-${p?.section || "none"}`, title: p ? `${p.title}\n${p.desc}` : name,
      "aria-label": p ? `${name}: ${p.title}` : name,
      ondblclick: () => os.openPath([...DESKTOP, name]),
      onclick: (e) => {
        icons.querySelectorAll(".dicon.sel").forEach((x) => x.classList.remove("sel"));
        el.classList.add("sel");
        if (matchMedia("(pointer: coarse)").matches) os.openPath([...DESKTOP, name]);
      },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); os.openPath([...DESKTOP, name]); } },
    },
      k === "dir" || k === "locked"
        ? h("div", { class: "folder" },
            h("div", { class: "f-back" }),
            p?.thumb ? h("img", { class: "f-paper", src: p.thumb, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: (e) => e.target.remove() }) : h("div", { class: "f-paper blank" }),
            h("div", { class: "f-front" }, k === "locked" ? h("span", { html: icon("lock", 16) }) : p ? h("span", { class: "f-tag" }, (SECTION_LABEL[p.section] || "").split(" ")[0]) : null),
            k === "locked" ? h("span", { class: "stamp" }, "CONFIDENTIAL") : null)
        : h("div", { class: "file-ic", html: icon("text", 44) }),
      h("span", { class: "dlabel" }, name));
    icons.append(el);
  }
  const fitIcons = () => {
    const rows = Math.max(3, Math.floor((icons.clientHeight - 8) / 98));
    icons.style.setProperty("--rows", rows);
    os.wm.layout();
  };
  new ResizeObserver(fitIcons).observe(desktopEl);

  // ── waybar ──
  const bar = buildBar(os, APPS);

  // ── launcher (rofi-style) ──
  const launcher = buildLauncher(os, APPS);
  os.launcher = launcher;

  // ── keybinds: Super or Alt as the modifier ──
  window.addEventListener("keydown", (e) => {
    const mod = e.metaKey || e.altKey;
    if (!mod || e.ctrlKey) return; // Ctrl+Alt is AltGr on many keyboards
    const inField = e.target.closest?.("input, textarea, .xterm");
    const k = e.key.toLowerCase();
    const num = /^Digit([1-5])$/.exec(e.code)?.[1];
    const act = {
      enter: () => os.openApp("terminal"),
      " ": () => launcher.toggle(),
      d: () => launcher.toggle(),
      q: () => os.wm.close(os.wm.focused),
      f: () => os.wm.toggleFullscreen(os.wm.focused),
      v: () => os.wm.toggleFloat(os.wm.focused),
      e: () => os.openApp("files"),
      b: () => os.openApp("browser"),
      a: () => os.openApp("assistant"),
      l: () => lock(),
      arrowright: () => (e.shiftKey ? os.wm.nudgeRatio(0.05) : os.wm.cycle(1)),
      arrowleft: () => (e.shiftKey ? os.wm.nudgeRatio(-0.05) : os.wm.cycle(-1)),
    }[k];
    if (num) {
      e.preventDefault();
      e.shiftKey ? os.wm.moveTo(os.wm.focused, num - 1) : os.wm.switchTo(num - 1);
    } else if (act && !(inField && k.length === 1 && k !== " " && !e.metaKey && !["q", "l"].includes(k))) {
      e.preventDefault();
      act();
    }
  });

  // ── lock screen (hyprlock-style) ──
  const lockEl = $("#lock");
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
  lockEl.querySelector("button").onclick = () => { lockEl.classList.add("out"); setTimeout(() => { lockEl.hidden = true; lockEl.classList.remove("out"); }, 350); };
  os.lock = lock;

  // ── boot, then the first windows ──
  await boot(data.projects.length);
  desktopEl.classList.add("up");
  const deep = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  launchBrowser(os, { url: "classic/" });
  if (window.innerWidth >= 1500) {
    launchTerminal(os, { run: ["fastfetch"], focus: false });
    os.wm.focus(os.wm.current[0]);
  }
  if (deep) {
    const r = resolve(fs, deep.startsWith("/") ? deep : "/home/andrei/" + deep, HOME);
    if (r) os.openPath(r.parts);
  }
  setTimeout(() => os.notify("Welcome to VladOS",
    window.innerWidth >= 760 ? "Double-click a project folder. Alt+Space opens the launcher; try the Assistant or type boot in the Terminal." :
      "Tap a project folder, or the ✦ button for the launcher.", "spark", 7000), 600);
}

// ─────────────────────────────────────────────────────────────────────────────
function buildBar(os, APPS) {
  const ws = $("#bar-ws"), title = $("#bar-title"), clock = $("#bar-clock");
  $("#bar-logo").onclick = () => os.launcher.toggle();
  ws.replaceChildren(...[0, 1, 2, 3, 4].map((i) =>
    h("button", { class: "ws", "aria-label": `Workspace ${i + 1}`, title: `Workspace ${i + 1} (Alt+${i + 1})`, onclick: () => os.wm.switchTo(i) }, String(i + 1))));
  const tick = () => {
    const d = new Date();
    clock.textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    clock.title = d.toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  };
  tick(); setInterval(tick, 10000);

  // right-side modules
  const ai = $("#m-ai");
  ai.onclick = () => os.openApp("assistant");
  os.setAIStatus = (state, p) => {
    ai.dataset.state = state;
    ai.querySelector("span:last-child").textContent = state === "ready" ? "qwen3" : state === "loading" ? `${Math.round((p || 0) * 100)}%` : "ai";
  };
  os.setAIStatus("off");
  const net = $("#m-net");
  const setNet = () => { net.innerHTML = icon(navigator.onLine ? "wifi" : "wifiOff", 15); net.title = navigator.onLine ? "Online" : "Offline"; };
  addEventListener("online", setNet); addEventListener("offline", setNet); setNet();
  $("#m-cpu").innerHTML = icon("cpu", 15) + `<span>${navigator.hardwareConcurrency || "?"}</span>`;
  $("#m-cpu").title = `${navigator.hardwareConcurrency || "?"} logical CPUs`;
  $("#m-mem").innerHTML = icon("mem", 15) + `<span>${navigator.deviceMemory ? navigator.deviceMemory + "G" : "–"}</span>`;
  $("#m-mem").title = navigator.deviceMemory ? `≥ ${navigator.deviceMemory} GiB RAM` : "Memory size hidden by your browser";
  const batt = $("#m-bat");
  navigator.getBattery?.().then((b) => {
    const set = () => { batt.hidden = false; batt.innerHTML = icon("battery", 15) + `<span>${Math.round(b.level * 100)}%</span>`; batt.title = b.charging ? "Charging" : "On battery"; };
    b.addEventListener("levelchange", set); b.addEventListener("chargingchange", set); set();
  }).catch(() => {});

  // power menu
  const menu = $("#power-menu");
  $("#m-power").onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; };
  document.addEventListener("click", (e) => { if (!e.target.closest("#power-menu")) menu.hidden = true; });
  menu.querySelector('[data-act="lock"]').onclick = () => { menu.hidden = true; os.lock(); };
  menu.querySelector('[data-act="reboot"]').onclick = () => { sessionStorage.removeItem("booted"); location.reload(); };
  menu.querySelector('[data-act="classic"]').onclick = () => { location.href = "classic/"; };

  return {
    update() {
      const { wm } = os;
      [...ws.children].forEach((b, i) => {
        b.classList.toggle("on", i === wm.cur);
        b.classList.toggle("used", wm.ws[i].wins.length > 0);
      });
      title.textContent = wm.focused ? wm.focused.title : "Desktop";
    },
  };
}

function buildLauncher(os, APPS) {
  const root = $("#launcher");
  const input = root.querySelector("input");
  const list = root.querySelector(".ln-list");
  let items = [], sel = 0;

  const base = () => [
    ...os.wm.windows.filter((w) => w !== os.wm.focused).map((w) => ({ label: w.title, sub: `open window · workspace ${w.ws + 1}`, icon: "grid",
      run: () => { os.wm.switchTo(w.ws); os.wm.focus(w); os.wm.layout(); } })),
    ...Object.entries(APPS).map(([id, a]) => ({ label: a.name, sub: a.desc, icon: a.icon, run: () => os.openApp(id) })),
    ...os.data.projects.map((p) => ({ label: p.name, sub: p.desc, icon: "folder", run: () => os.openPath([...DESKTOP, p.name]) })),
    { label: "about-me.md", sub: "Who is Andrei?", icon: "text", run: () => os.openPath([...HOME, "about-me.md"]) },
    { label: "Publications", sub: `${os.data.publications.length} papers`, icon: "book", run: () => os.openPath([...HOME, "Documents", "Publications"]) },
    { label: CONFIDENTIAL, sub: "Locked", icon: "lock", run: () => os.openPath([...DESKTOP, CONFIDENTIAL]) },
    { label: "Classic site", sub: "Leave the desktop", icon: "external", run: () => (location.href = "classic/") },
    { label: "Lock screen", sub: "Alt+L", icon: "lock", run: () => os.lock() },
  ];
  let fileIndex = null;
  const files = () => (fileIndex ||= [...walk(nodeAt(os.fs, DESKTOP), DESKTOP)].filter((x) => x.node.type === "file")
    .map((x) => ({ label: x.node.name, sub: pathStr(x.parts.slice(0, -1)), icon: "file", run: () => os.openPath(x.parts) })));

  function render() {
    const q = input.value.trim().toLowerCase();
    const score = (it) => { const l = it.label.toLowerCase(); return l.startsWith(q) ? 3 : l.includes(q) ? 2 : (it.sub || "").toLowerCase().includes(q) ? 1 : 0; };
    items = q ? [...base(), ...files()].map((it) => [score(it), it]).filter(([s]) => s).sort((a, b) => b[0] - a[0]).slice(0, 40).map(([, it]) => it) : base();
    if (q && q.length > 3) items.push({ label: `Ask: “${input.value.trim()}”`, sub: "Send to the assistant", icon: "spark", run: () => os.openApp("assistant", { question: input.value.trim() }) });
    sel = Math.min(sel, items.length - 1);
    list.replaceChildren(...items.map((it, i) => h("li", { class: i === sel ? "on" : "", role: "option", "aria-selected": String(i === sel),
      onclick: () => { sel = i; go(); }, onmousemove: () => { if (sel !== i) { sel = i; mark(); } } },
      h("span", { class: "ln-ic", html: icon(it.icon, 17) }), h("span", { class: "ln-label" }, it.label), h("span", { class: "ln-sub" }, it.sub || ""))));
  }
  const mark = () => [...list.children].forEach((li, i) => { li.classList.toggle("on", i === sel); li.setAttribute("aria-selected", String(i === sel)); });
  function go() { const it = items[sel]; close(); it?.run(); }
  function open() { root.hidden = false; input.value = ""; sel = 0; render(); setTimeout(() => input.focus(), 10); }
  function close() { root.hidden = true; }
  input.addEventListener("input", () => { sel = 0; render(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); mark(); list.children[sel]?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); list.children[sel]?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter") { e.preventDefault(); go(); }
    else if (e.key === "Escape") close();
  });
  root.addEventListener("click", (e) => { if (e.target === root) close(); });
  $("#dock-launch").onclick = open;
  return { toggle: () => (root.hidden ? open() : close()), open, close };
}

// ── boot screen ──
async function boot(nProjects) {
  const el = $("#boot");
  if (sessionStorage.getItem("booted") || reducedMotion) { el.remove(); return; }
  sessionStorage.setItem("booted", "1");
  const log = el.querySelector(".boot-log");
  const lines = [
    "Linux version 6.8.12-web (andrei@vlados) #1 SMP PREEMPT_DYNAMIC",
    "Command line: quiet splash hyprland=1",
    "[ OK ] Reached target Local File Systems.",
    "[ OK ] Started Network Manager.",
    `[ OK ] Mounted /home/andrei/Desktop (${nProjects} projects).`,
    "[ OK ] Started v86 Real Linux Service (on demand).",
    "[ OK ] Started Local AI Assistant (Qwen3-0.6B, on demand).",
    "[ OK ] Reached target Graphical Interface.",
    "Starting Hyprland-style session for guest…",
  ];
  let skip = false;
  const stop = () => (skip = true);
  addEventListener("keydown", stop, { once: true });
  el.addEventListener("click", stop, { once: true });
  for (const l of lines) {
    if (skip) break;
    log.append(h("div", { html: esc(l).replace("[ OK ]", '<span class="ok">[  OK  ]</span>') }));
    await new Promise((r) => setTimeout(r, 85 + Math.random() * 90));
  }
  if (!skip) await new Promise((r) => setTimeout(r, 250));
  el.classList.add("out");
  setTimeout(() => el.remove(), 450);
}

main().catch((e) => {
  console.error(e);
  document.body.append(h("div", { class: "fatal" },
    h("p", {}, "The desktop failed to start: " + e.message),
    h("a", { href: "classic/" }, "Open the classic site →")));
});
