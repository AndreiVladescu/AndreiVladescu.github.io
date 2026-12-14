// Web browser window. Same-origin pages (this site and the project write-ups,
// which all live on andreivladescu.github.io) load inside, and so do other GitHub Pages
// sites (which can't forbid framing) and YouTube and Vimeo videos, through their
// embeddable players. The frame may use Web Serial and WebUSB, so web flashers work in it.
// Anything else opens in a real tab, since most sites refuse to be framed.
import { h, icon, openExternal, sameOrigin } from "../util.js";

export function launchBrowser(os, { url = "classic/", pos, size } = {}) {
  const iframe = h("iframe", { class: "br-frame", title: "Web page", referrerpolicy: "strict-origin-when-cross-origin",
    allow: "autoplay; encrypted-media; picture-in-picture; fullscreen; serial; usb; clipboard-write" });
  const addr = h("input", { class: "br-addr", spellcheck: "false", "aria-label": "Address", autocomplete: "off" });
  const lock = h("span", { class: "br-lock", title: "Served over HTTPS", html: icon("lock", 12) });
  const bar = h("div", { class: "br-bar" },
    h("button", { class: "br-btn", title: "Back", "aria-label": "Back", html: icon("back", 15), onclick: () => hist(-1) }),
    h("button", { class: "br-btn", title: "Forward", "aria-label": "Forward", html: icon("fwd", 15), onclick: () => hist(1) }),
    h("button", { class: "br-btn", title: "Reload", "aria-label": "Reload", html: icon("reload", 15), onclick: () => reload() }),
    h("button", { class: "br-btn", title: "Home", "aria-label": "Home", html: icon("home", 15), onclick: () => go("classic/") }),
    h("form", { class: "br-form", onsubmit: (e) => { e.preventDefault(); go(addr.value.trim()); } }, lock, addr),
    h("button", { class: "br-btn", title: "Open in a new tab", "aria-label": "Open in a new tab", html: icon("external", 15),
      onclick: () => openExternal(current()) }));
  const progress = h("div", { class: "br-progress" });
  const body = h("div", { class: "browser" }, bar, progress, iframe);

  const win = os.wm.open({ title: "Web — Andrei Vladescu", icon: "globe", app: "browser", body, pos, size });
  win.nav = { back: () => hist(-1), fwd: () => hist(1) }; // also the mouse's side buttons

  let shown = null; // the address typed for an embedded player (its frame shows the player URL)
  function current() {
    try { return iframe.contentWindow.location.href; } catch { return shown || iframe.src; }
  }
  // Each window keeps its own trail of addresses. The frame's history.go() would walk the
  // whole tab's history instead: it could leave the desktop or move another window.
  const trail = [], ahead = [];
  let travelling = false;
  function hist(d) {
    if (d < 0 && trail.length > 1) { ahead.push(trail.pop()); travel(trail[trail.length - 1]); }
    else if (d > 0 && ahead.length) { const u = ahead.pop(); trail.push(u); travel(u); }
  }
  function travel(u) { travelling = true; go(u, false); }
  // replace() swaps the page without adding to the tab's history (and works cross-origin)
  function load(src) {
    if (iframe.getAttribute("src")) { try { iframe.contentWindow.location.replace(src); return; } catch {} }
    iframe.src = src;
  }
  function reload() { try { iframe.contentWindow.location.reload(); } catch { load(iframe.src); } }

  function go(input, record = true) {
    if (!input) return;
    let target;
    if (/^(https?:)?\/\//i.test(input) || /^[\w-]+(\.[\w-]+)+(\/|$)/.test(input)) {
      target = /^https?:/i.test(input) ? input : "https://" + input.replace(/^\/\//, "");
    } else if (input.startsWith("/") || input.startsWith("classic")) {
      target = new URL(input, location.href).href;
    } else {
      target = "https://duckduckgo.com/?q=" + encodeURIComponent(input);
    }
    if (isDesktop(target)) { os.notify("Already here", "That address is this desktop."); return; }
    const player = embeddable(target);
    if (player) {
      progress.classList.add("on");
      load(player);
      shown = target;
      remember(target, record);
      addr.value = target;
      os.wm.setTitle(win, `Web — ${new URL(target).host.replace(/^www\./, "")}`);
      return;
    }
    if (!sameOrigin(target) && /\.github\.io$/i.test(new URL(target).hostname)) {
      progress.classList.add("on");
      load(shown = target);
      addr.value = target;
      remember(target, record);
      os.wm.setTitle(win, `Web — ${new URL(target).hostname}`);
      return;
    }
    if (!sameOrigin(target)) {
      openExternal(target);
      os.notify("Opened in a new tab", new URL(target).host + " can't be shown inside this window.", "external");
      return;
    }
    progress.classList.add("on");
    load(target);
    shown = null; // the load handler records it, as it does for links followed inside the page
  }
  function remember(u, record) { if (record) { if (trail[trail.length - 1] !== u) trail.push(u); ahead.length = 0; } }

  // video sites that allow their players to be embedded
  function embeddable(u) {
    let x;
    try { x = new URL(u); } catch { return null; }
    const host = x.hostname.replace(/^(www|m|music)\./, "");
    const yt = (id, list) => `https://www.youtube-nocookie.com/embed/${id || "videoseries"}?autoplay=1&rel=0${list ? "&list=" + encodeURIComponent(list) : ""}` +
      (x.searchParams.get("t") ? "&start=" + parseInt(x.searchParams.get("t"), 10) : "");
    if (host === "youtu.be") return yt(x.pathname.slice(1).split("/")[0]);
    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (x.pathname === "/watch" && x.searchParams.get("v")) return yt(x.searchParams.get("v"), x.searchParams.get("list"));
      const m = x.pathname.match(/^\/(shorts|embed|live)\/([\w-]{6,})/);
      if (m) return yt(m[2]);
      if (x.pathname === "/playlist" && x.searchParams.get("list")) return yt(null, x.searchParams.get("list"));
    }
    if (host === "vimeo.com") { const id = x.pathname.match(/^\/(\d+)/)?.[1]; if (id) return `https://player.vimeo.com/video/${id}?autoplay=1`; }
    return null;
  }
  const isDesktop = (u) => { const x = new URL(u, location.href); return x.origin === location.origin && (x.pathname === "/" || x.pathname === "/index.html"); };

  iframe.addEventListener("load", () => {
    progress.classList.remove("on");
    let doc;
    try { doc = iframe.contentDocument; } catch { doc = null; }
    const moved = travelling;
    travelling = false;
    if (!doc) { addr.value = shown || iframe.src; return; }
    shown = null;
    addr.value = iframe.contentWindow.location.href;
    if (!moved) remember(addr.value, true);
    os.wm.setTitle(win, `Web — ${doc.title || iframe.contentWindow.location.pathname}`);
    // the mouse's side buttons over the page: this window's back and forward
    const side = (e) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault(); e.stopPropagation();
      if (e.type === "mouseup") hist(e.button === 3 ? -1 : 1);
    };
    for (const t of ["mousedown", "mouseup", "auxclick"]) doc.addEventListener(t, side, true);
    // Links to other sites open in a new tab; links back to "/" would nest the desktop.
    doc.addEventListener("click", (e) => {
      const a = e.target.closest?.("a[href]");
      if (!a || e.defaultPrevented) return;
      const href = a.href;
      if (/^mailto:/i.test(href)) return;
      if (!sameOrigin(href)) { e.preventDefault(); openExternal(href); }
      else if (isDesktop(href)) { e.preventDefault(); os.notify("You're in the desktop", "That link leads back here."); }
    }, true);
    doc.querySelectorAll('a[target="_blank"]').forEach((a) => { if (sameOrigin(a.href) && !isDesktop(a.href)) a.removeAttribute("target"); });
  });

  go(url);
  return win;
}
