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
      const lines = src.split("\n");
      if (lines.length > 20000) lines.length = 20000;
      content.innerHTML = `<pre>${lines.map((l) => `<span class="ln">${esc(l) || " "}</span>`).join("\n")}</pre>`;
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
  const url = node.meta.url;
  if (!url) return;
  if (sameOrigin(url)) os.openApp("browser", { url });
  else { openExternal(url); os.notify("Opened in a new tab", new URL(url).host, "external"); }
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
  return os.wm.open({ title: node.name, icon: "file", app: "info", body, floating: true, size: { w: 420, h: 330 } });
}

export function openLocked(os) {
  const mail = os.profile.contact.find((c) => c.label === "Email");
  const li = os.profile.contact.find((c) => c.label === "LinkedIn");
  const pass = h("input", { type: "password", class: "lk-pass", placeholder: "passphrase", "aria-label": "Passphrase", autocomplete: "off" });
  const msg = h("div", { class: "lk-msg", role: "status" });
  let tries = 0;
  const form = h("form", { class: "lk-form", onsubmit: (e) => {
    e.preventDefault();
    tries++;
    card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
    msg.textContent = ["ACCESS DENIED", "ACCESS DENIED · attempt logged (not really)", "Still no. Try asking nicely instead ↓"][Math.min(tries - 1, 2)];
    pass.value = "";
  } }, pass, h("button", { class: "btn", type: "submit" }, "Unlock"));
  const card = h("div", { class: "locked" },
    h("div", { class: "lk-head" }, h("span", { html: icon("lock", 30) }), h("div", {}, h("b", {}, "non-released-stuff"), h("small", {}, "d--------- root root"))),
    h("div", { class: "stamp big" }, "CONFIDENTIAL"),
    h("p", {}, "Projects that aren't public yet. Nothing in here is published on this site, and the assistant doesn't know what's inside either."),
    form, msg,
    h("div", { class: "lk-btns" },
      mail ? h("a", { class: "btn primary", href: mail.url }, "Ask Andrei") : null,
      li ? h("a", { class: "btn", href: li.url, target: "_blank", rel: "noopener" }, "LinkedIn") : null));
  const win = os.wm.open({ title: "non-released-stuff — Permission denied", icon: "lock", app: "locked", body: card, floating: true, size: { w: 440, h: 470 } });
  setTimeout(() => pass.focus(), 50);
  return win;
}
