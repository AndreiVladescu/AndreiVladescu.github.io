// File manager.
import { h, icon, fmtSize, folderArt, docArt } from "../util.js";
import { HOME, DESKTOP, CONFIDENTIAL, nodeAt, pathStr, kind } from "../vfs.js";

const PLACES = [
  ["Home", HOME, "home"],
  ["Desktop", DESKTOP, "grid"],
  ["Projects", [...HOME, "Projects"], "folder"],
  ["Publications", [...HOME, "Documents", "Publications"], "book"],
  ["Links", [...HOME, "Links"], "link"],
];

export function launchFiles(os, { path = DESKTOP } = {}) {
  let cwd = [...path];
  let view = localStorage.getItem("files.view") || "grid";
  const back = [], fwd = [];

  const crumbs = h("nav", { class: "fm-crumbs", "aria-label": "Path" });
  const list = h("div", { class: "fm-list", role: "listbox", tabindex: "0", "aria-label": "Files" });
  const status = h("div", { class: "fm-status" });
  const side = h("nav", { class: "fm-side", "aria-label": "Places" },
    h("div", { class: "fm-side-h" }, "My Computer"),
    ...PLACES.map(([label, p, ic]) => h("button", { class: "fm-place", "data-path": p.join("/"), onclick: () => go(p) },
      h("span", { html: icon(ic, 15) }), label)),
    h("div", { class: "fm-side-h" }, "Bookmarks"),
    h("button", { class: "fm-place fm-locked", onclick: () => os.openPath([...DESKTOP, CONFIDENTIAL]) },
      h("span", { html: icon("lock", 15) }), CONFIDENTIAL));
  const viewBtn = h("button", { class: "br-btn", title: "Toggle list / grid", "aria-label": "Toggle list or grid view",
    html: icon(view === "grid" ? "text" : "grid", 15), onclick: () => {
      view = view === "grid" ? "list" : "grid"; localStorage.setItem("files.view", view);
      viewBtn.innerHTML = icon(view === "grid" ? "text" : "grid", 15); render();
    } });
  const top = h("div", { class: "fm-top" },
    h("button", { class: "br-btn", title: "Back", "aria-label": "Back", html: icon("back", 15), onclick: () => goBack() }),
    h("button", { class: "br-btn", title: "Forward", "aria-label": "Forward", html: icon("fwd", 15), onclick: () => goFwd() }),
    h("button", { class: "br-btn", title: "Up", "aria-label": "Parent folder", html: icon("up", 15), onclick: () => cwd.length && go(cwd.slice(0, -1)) }),
    crumbs, viewBtn);
  const body = h("div", { class: "files" }, side, h("div", { class: "fm-main" }, top, list, status));
  const win = os.wm.open({ title: "Files", icon: "files", app: "files", body });
  function goBack() { if (back.length) { fwd.push(cwd); go(back.pop(), false); } }
  function goFwd() { if (fwd.length) { back.push(cwd); go(fwd.pop(), false); } }
  win.nav = { back: goBack, fwd: goFwd }; // also the mouse's side buttons

  function go(p, record = true) {
    const node = nodeAt(os.fs, p);
    if (!node || node.type !== "dir") return;
    if (node.meta.locked) { os.openPath(p); return; }
    if (record) { back.push(cwd); fwd.length = 0; }
    cwd = [...p];
    render();
  }

  function render() {
    const node = nodeAt(os.fs, cwd);
    os.wm.setTitle(win, cwd.length ? cwd[cwd.length - 1] : "File System");
    side.querySelectorAll(".fm-place").forEach((b) => b.classList.toggle("on", b.dataset.path === cwd.join("/")));
    const start = cwd.length >= HOME.length && HOME.every((x, i) => cwd[i] === x) ? HOME.length - 1 : 0;
    crumbs.replaceChildren(...cwd.slice(start).map((name, j) => {
      const i = j + start;
      const isHome = i === HOME.length - 1 && start;
      return h("button", { class: "fm-crumb" + (i === cwd.length - 1 ? " on" : ""), onclick: () => go(cwd.slice(0, i + 1)) },
        isHome ? h("span", { html: icon("home", 14) }) : null, isHome ? "andrei" : name);
    }));
    const entries = [...node.children.values()].sort((a, b) =>
      (b.type === "dir") - (a.type === "dir") || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    list.className = `fm-list ${view}`;
    list.replaceChildren(...entries.map((child) => {
      const k = kind(child);
      const item = h("div", { class: `fm-item k-${k}`, role: "option", tabindex: "-1", title: child.name,
        ondblclick: () => open(child), onclick: (e) => { select(item); if (e.detail === 1 && matchMedia("(pointer: coarse)").matches) open(child); },
        onkeydown: (e) => { if (e.key === "Enter") open(child); } },
        h("div", { class: "fm-ic", html: k === "dir" || k === "locked" ? folderArt(view === "grid" ? 52 : 20, { locked: k === "locked", thumb: view === "grid" ? child.meta.project?.thumb : null }) : docArt(child.name, k, view === "grid" ? 48 : 20) },
          k === "locked" && view === "grid" ? h("span", { class: "stamp sm" }, "CONFIDENTIAL") : null),
        h("span", { class: "fm-name" }, child.name),
        view === "list" ? h("span", { class: "fm-size" }, child.type === "dir" ? (k === "locked" ? "locked" : `${child.children.size} items`) : fmtSize(child.size)) : null);
      item._node = child;
      return item;
    }));
    const files = entries.filter((e) => e.type === "file");
    const proj = node.meta.project;
    status.textContent = `${entries.length} items` + (files.length ? ` · ${fmtSize(files.reduce((a, f) => a + (f.size || 0), 0))}` : "") +
      (proj?.repo ? ` · github.com/${proj.repo}` : "") + (proj?.truncated ? " · large repo, first files shown" : "");
    list.scrollTop = 0;
  }

  function select(item) {
    list.querySelectorAll(".fm-item.sel").forEach((x) => x.classList.remove("sel"));
    item.classList.add("sel");
    item.focus();
  }

  function open(child) {
    const p = [...cwd, child.name];
    if (child.type === "dir" && !child.meta.locked) go(p);
    else os.openPath(p);
  }

  list.addEventListener("keydown", (e) => {
    const items = [...list.children];
    if (!items.length) return;
    const i = items.findIndex((x) => x.classList.contains("sel"));
    const cols = view === "grid" ? Math.max(1, Math.floor(list.clientWidth / items[0].offsetWidth)) : 1;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (step) { e.preventDefault(); select(items[Math.min(items.length - 1, Math.max(0, i + step))]); }
    else if (e.key === "Enter" && i >= 0) open(items[i]._node);
    else if (e.key === "Backspace" && cwd.length) go(cwd.slice(0, -1));
  });

  render();
  return win;
}
