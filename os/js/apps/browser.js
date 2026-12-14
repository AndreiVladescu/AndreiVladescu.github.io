// Web browser window. Same-origin pages (this site and the project write-ups,
// which all live on andreivladescu.github.io) load inside; anything else opens
// in a real tab, since most sites refuse to be framed.
import { h, icon, openExternal, sameOrigin } from "../util.js";

export function launchBrowser(os, { url = "classic/", pos, size } = {}) {
  const iframe = h("iframe", { class: "br-frame", title: "Web page", referrerpolicy: "strict-origin-when-cross-origin" });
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

  function current() {
    try { return iframe.contentWindow.location.href; } catch { return iframe.src; }
  }
  function hist(d) { try { iframe.contentWindow.history.go(d); } catch { /* cross-origin */ } }
  function reload() { try { iframe.contentWindow.location.reload(); } catch { iframe.src = iframe.src; } }

  function go(input) {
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
    if (!sameOrigin(target)) {
      openExternal(target);
      os.notify("Opened in a new tab", new URL(target).host + " can't be shown inside this window.", "external");
      return;
    }
    progress.classList.add("on");
    iframe.src = target;
  }

  const isDesktop = (u) => { const x = new URL(u, location.href); return x.origin === location.origin && (x.pathname === "/" || x.pathname === "/index.html"); };

  iframe.addEventListener("load", () => {
    progress.classList.remove("on");
    let doc;
    try { doc = iframe.contentDocument; } catch { doc = null; }
    if (!doc) { addr.value = iframe.src; return; }
    addr.value = iframe.contentWindow.location.href;
    os.wm.setTitle(win, `Web — ${doc.title || iframe.contentWindow.location.pathname}`);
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
