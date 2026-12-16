// Viewers for files in the VFS: text/code, Markdown, images, links, the locked
// folder and a fallback for everything else. 3D models and KiCad boards live in
// model.js / kicad.js and load only when needed.
import { h, icon, esc, fmtSize, markdown, safeUrl, sameOrigin, openExternal } from "../util.js";
import { rawUrl, blobUrl, kind } from "../vfs.js";

const MAX_TEXT = 2 * 1024 * 1024;

export async function fetchText(node) {
  if (node.meta.content != null) return node.meta.content;
  if ((node.meta.size || 0) > MAX_TEXT) throw new Error(`File is ${fmtSize(node.meta.size)}; open it on GitHub instead.`);
  const r = await fetch(rawUrl(node.meta));
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const t = await r.text();
  if (t.startsWith("version https://git-lfs")) throw new Error("This file is stored with Git LFS; open it on GitHub.");
  return t;
}

/** Fetch bytes with a progress callback(loaded, total). */
export async function fetchBytes(url, onProgress, total = 0) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  total = +r.headers.get("content-length") || total;
  if (!r.body) return new Uint8Array(await r.arrayBuffer());
  const reader = r.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProgress?.(got, total);
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function fileBar(node, extra = []) {
  const m = node.meta;
  return h("div", { class: "vw-bar" },
    h("span", { class: "vw-path" }, m.repo ? `${m.repo.split("/")[1]}/${m.path}` : node.name),
    m.size ? h("span", { class: "vw-size" }, fmtSize(m.size)) : null,
    ...extra,
    m.repo ? h("a", { class: "vw-btn", href: blobUrl(m), target: "_blank", rel: "noopener", html: icon("github", 14) + "<span>GitHub</span>" }) : null);
}

export function openText(os, node, parts) {
  const k = kind(node);
  const isMd = k === "md";
  const content = h("div", { class: isMd ? "vw-md md" : "vw-code" }, h("div", { class: "vw-loading" }, "Loading…"));
  let src = null, rendered = isMd;
  const toggle = isMd ? h("button", { class: "vw-btn", onclick: () => { rendered = !rendered; toggle.textContent = rendered ? "Source" : "Preview"; paint(); } }, "Source") : null;
  const body = h("div", { class: "viewer" }, fileBar(node, toggle ? [toggle] : []), content);
  const win = os.wm.open({ title: node.name, icon: isMd ? "text" : "code", app: "viewer", body });

  const base = node.meta.repo ? rawUrl(node.meta).replace(/[^/]*$/, "") : location.href;
  const linkBase = node.meta.repo ? blobUrl(node.meta).replace(/[^/]*$/, "") : location.href;
  const resolve = (u, isImg) => {
    if (/^#/.test(u)) return null;
    if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\//.test(u) && isImg) u = u.replace("github.com", "raw.githubusercontent.com").replace("/blob/", "/");
    return safeUrl(u, isImg ? base : linkBase);
  };

  function paint() {
    if (src == null) return;
    if (isMd && rendered) {
      content.className = "vw-md md";
      content.innerHTML = markdown(src, resolve);
    } else {
      content.className = "vw-code";
      const lines = src.replace(/\n$/, "").split(/\r?\n/);
      if (lines.length > 20000) lines.length = 20000;
      content.innerHTML = `<pre>${lines.map((l) => `<span class="ln">${esc(l) || " "}</span>`).join("")}</pre>`; // block lines: no "\n" between them
    }
  }

  fetchText(node).then((t) => { src = t; paint(); }).catch((e) => {
    content.replaceChildren(h("div", { class: "vw-error" }, e.message));
  });
  return win;
}

export function openImage(os, node) {
  const src = node.meta.repo ? rawUrl(node.meta) : node.meta.url;
  const img = h("img", { src, alt: node.name, referrerpolicy: "no-referrer", draggable: "false" });
  const stage = h("div", { class: "vw-img fit", onclick: () => stage.classList.toggle("fit"), title: "Click to toggle actual size" }, img);
  img.onerror = () => stage.replaceChildren(h("div", { class: "vw-error" }, "Could not load the image."));
  return os.wm.open({ title: node.name, icon: "image", app: "viewer", body: h("div", { class: "viewer" }, fileBar(node), stage) });
}

export function openUrl(os, node) {
  if (node.meta.missing) return shortcutMissing(os, node);
  const url = node.meta.url;
  if (!url) return;
  if (sameOrigin(url)) os.openApp("browser", { url });
  else { openExternal(url); os.notify("Opened in a new tab", new URL(url).host, "external"); }
}

// A shortcut whose target is gone: say so, like a desktop would
function shortcutMissing(os, node) {
  const name = node.name.replace(/\.url$/i, "");
  const ok = h("button", { class: "btn primary", onclick: () => os.wm.close(win) }, "OK");
  const body = h("div", { class: "vw-info" },
    h("div", { class: "vw-info-ic warn", html: icon("warn", 46) }),
    h("div", { class: "vw-info-name" }, "Shortcut not found"),
    h("p", { class: "vw-info-note" }, `The item that "${name}" refers to could not be found. It may have been moved or deleted.`),
    h("div", { class: "vw-info-btns" }, ok));
  const win = os.wm.open({ title: "Problem with shortcut", icon: "warn", app: "info", body, dialog: true, size: { w: 420, h: 280 } });
  ok.focus();
  return win;
}

export function openInfo(os, node, parts, note) {
  const m = node.meta;
  const body = h("div", { class: "vw-info" },
    h("div", { class: "vw-info-ic", html: icon(kind(node) === "pdf" ? "pdf" : "file", 46) }),
    h("div", { class: "vw-info-name" }, node.name),
    h("div", { class: "vw-info-meta" }, [m.size ? fmtSize(m.size) : null, m.repo ? m.repo : null].filter(Boolean).join(" · ")),
    h("p", { class: "vw-info-note" }, note || "There's no viewer for this file type here."),
    m.repo ? h("div", { class: "vw-info-btns" },
      h("a", { class: "btn primary", href: blobUrl(m), target: "_blank", rel: "noopener" }, "Open on GitHub"),
      h("a", { class: "btn", href: rawUrl(m), target: "_blank", rel: "noopener" }, "Raw file")) : null);
  return os.wm.open({ title: node.name, icon: "file", app: "info", body, dialog: true, size: { w: 420, h: 330 } });
}

// Only the SHA-256 of the passphrase is in the page. Nothing private is behind it either way:
// unlocking shows a note, not files.
const PASS_SHA256 = "2726736deefc300fca785528dc10001eea63905033694179b4c55a2ab7a15eeb";
async function sha256(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function openLocked(os) {
  const mail = os.profile.contact.find((c) => c.label === "Email");
  const li = os.profile.contact.find((c) => c.label === "LinkedIn");
  const pass = h("input", { type: "password", class: "lk-pass", placeholder: "passphrase", "aria-label": "Passphrase", autocomplete: "off" });
  const msg = h("div", { class: "lk-msg", role: "status" });
  let tries = 0;
  const DENIED = ["ACCESS DENIED", "ACCESS DENIED · attempt logged (not really)",
    "Still no. The passphrase isn't hidden anywhere on this site; ask Andrei."];
  const form = h("form", { class: "lk-form", onsubmit: async (e) => {
    e.preventDefault();
    const v = pass.value.trim().toLowerCase();
    pass.value = "";
    if (v && (await sha256(v)) === PASS_SHA256) return unlock();
    tries++;
    card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
    msg.textContent = v === "iddqd" || v === "idkfa" ? "Nice try. Cheat codes don't work on this door." : DENIED[Math.min(tries - 1, DENIED.length - 1)];
  } }, pass, h("button", { class: "btn", type: "submit" }, "Unlock"));
  const card = h("div", { class: "locked" },
    h("div", { class: "lk-head" }, h("span", { html: icon("lock", 30) }), h("div", {}, h("b", {}, "non-released-stuff"), h("small", {}, "d--------- root root"))),
    h("div", { class: "stamp big" }, "CONFIDENTIAL"),
    h("p", {}, "Projects that aren't public yet. Nothing in here is published on this site, and the assistant doesn't know what's inside either."),
    form, msg,
    h("div", { class: "lk-btns" },
      mail ? h("a", { class: "btn primary", href: mail.url }, "Ask Andrei") : null,
      li ? h("a", { class: "btn", href: li.url, target: "_blank", rel: "noopener" }, "LinkedIn") : null));

  function unlock() {
    const first = localStorage.getItem("desk.unlocked") !== "1";
    localStorage.setItem("desk.unlocked", "1");
    const ic = document.querySelector(".dicon.k-locked");
    if (ic) { ic.classList.add("god"); const st = ic.querySelector(".stamp"); if (st) st.textContent = "UNLOCKED"; }
    os.wm.setTitle(win, "non-released-stuff — Access granted");
    card.classList.add("god");
    card.replaceChildren(
      h("div", { class: "god-head" }, "ACCESS GRANTED"),
      h("pre", { class: "god-ls" }, [
        "~/non-released-stuff# ls -la",
        "drwxr-x---  root root    .",
        "-rw-------  root root    README.txt",
        "",
        "~/non-released-stuff# cat README.txt",
        "You know the passphrase, so you know me.",
        "",
        "The folder is empty on purpose: unreleased",
        "work stays off the public internet until",
        "it's ready. Want to hear about it early?",
        "Send me an email.",
      ].join("\n")),
      h("p", { class: "god-ach" }, h("span", { html: icon("spark", 14) }), first ? " Unlocked (remembered in this browser)" : " Unlocked earlier in this browser"),
      h("div", { class: "lk-btns" }, mail ? h("a", { class: "btn primary", href: mail.url }, "Email Andrei") : null));
    os.notify("Access granted", "non-released-stuff unlocked.", "lock");
  }
  const win = os.wm.open({ title: "non-released-stuff — Permission denied", icon: "lock", app: "locked", body: card, dialog: true, size: { w: 440, h: 470 } });
  setTimeout(() => pass.focus(), 50);
  return win;
}
