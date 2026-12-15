// Small shared helpers: DOM builder, escaping, icons, sizes, safe Markdown.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "html") el.innerHTML = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : String(c));
  }
  return el;
}

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function fmtSize(n) {
  if (n == null) return "–";
  const u = ["B", "K", "M", "G"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return (i ? n.toFixed(n < 10 ? 1 : 0) : n) + u[i];
}

/** Only http(s), mailto and relative URLs survive. */
export function safeUrl(u, base) {
  try {
    const url = new URL(u, base || location.href);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

export const sameOrigin = (u) => { try { return new URL(u, location.href).origin === location.origin; } catch { return false; } };

export function openExternal(url) {
  const u = safeUrl(url);
  if (u) window.open(u, "_blank", "noopener,noreferrer");
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function loadCss(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  document.head.append(h("link", { rel: "stylesheet", href }));
}

export function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = h("script", { src, crossorigin: "anonymous" });
    s.onload = res; s.onerror = () => rej(new Error("failed to load " + src));
    document.head.append(s);
  });
}

// ── Icons (hand-drawn, 24×24, stroke = currentColor) ──────────────────────────
const P = {
  folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/>',
  file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>',
  text: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  code: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M10.5 12.5 8.5 15l2 2.5M14 12.5l2 2.5-2 2.5"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5.5-5 4 3.5 2.5-2 4 3.5"/>',
  cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="1.5"/><path d="M9 3v3M12 3v3M15 3v3M9 18v3M12 18v3M15 18v3M3 9h3M3 12h3M3 15h3M18 9h3M18 12h3M18 15h3"/><rect x="9.5" y="9.5" width="5" height="5"/>',
  pdf: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/><path d="M8.5 16.5h7"/><path d="M8.5 13h4"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  terminal: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7 9.5 3 2.5-3 2.5M12.5 15h4.5"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5S9.4 5.9 12 3.5z"/>',
  spark: '<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18.5l-1.8-5.9-5.7-1.8L10.2 9z"/><path d="M19 3.5v3M17.5 5h3"/>',
  linux: '<rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="m8 9 2.5 2-2.5 2M12.5 14h3.5"/><path d="M4 17h16"/>',
  files: '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><path d="M3 11h18"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  power: '<path d="M12 3.5v8"/><path d="M7.2 6.7a7 7 0 1 0 9.6 0"/>',
  wifi: '<path d="M3.5 9.5a12 12 0 0 1 17 0M6.5 12.5a7.8 7.8 0 0 1 11 0M9.5 15.5a3.6 3.6 0 0 1 5 0"/><circle cx="12" cy="18.5" r=".8" fill="currentColor"/>',
  wifiOff: '<path d="M3.5 9.5a12 12 0 0 1 4-2.6M20.5 9.5a12 12 0 0 0-8.6-3.5M9.5 15.5a3.6 3.6 0 0 1 5 0M4 4l16 16"/>',
  cpu: '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3"/>',
  mem: '<rect x="3.5" y="7.5" width="17" height="9" rx="1.5"/><path d="M7 7.5v9M11 7.5v9M15 7.5v9M6 16.5v2M18 16.5v2"/>',
  battery: '<rect x="3" y="7.5" width="16" height="9" rx="2"/><path d="M21 10.5v3"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  max: '<rect x="6" y="6" width="12" height="12"/>',
  min: '<path d="M6 12.5h12"/>',
  desktop: '<rect x="3.5" y="4.5" width="17" height="12" rx="1.5"/><path d="M9 20h6M12 16.5V20"/>',
  game: '<rect x="2.5" y="7" width="19" height="10" rx="5"/><path d="M7 10v4M5 12h4"/><circle cx="15.5" cy="11" r=".9" fill="currentColor"/><circle cx="17.8" cy="13.2" r=".9" fill="currentColor"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/><circle cx="12" cy="12" r="6.2"/>',
  logout: '<path d="M14 4.5H6.5v15H14M10 12h10M16.5 8.5 20 12l-3.5 3.5"/>',
  float: '<rect x="3.5" y="8" width="12" height="12" rx="2"/><path d="M8.5 8V5.5a1.5 1.5 0 0 1 1.5-1.5h8.5A1.5 1.5 0 0 1 20 5.5V14a1.5 1.5 0 0 1-1.5 1.5H15.5"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  fwd: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  reload: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
  home: '<path d="m4 11 8-7 8 7M6 9.5V20h12V9.5"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  github: '<path d="M9 19c-4 1.3-4-2-6-2.5M15 21v-3.3a3 3 0 0 0-.8-2.2c2.7-.3 5.5-1.3 5.5-6a4.7 4.7 0 0 0-1.3-3.2 4.3 4.3 0 0 0-.1-3.2s-1-.3-3.3 1.3a11.3 11.3 0 0 0-6 0C6.7 2.8 5.7 3.1 5.7 3.1a4.3 4.3 0 0 0-.1 3.2A4.7 4.7 0 0 0 4.3 9.5c0 4.6 2.8 5.7 5.5 6a3 3 0 0 0-.8 2.2V21"/>',
  send: '<path d="m4 12 16-8-6 16-2.5-6.5z"/><path d="m11.5 13.5 3-3"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.2"/>',
};

export function icon(name, size = 16, cls = "") {
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.file}</svg>`;
}

export const iconEl = (name, size, cls) => {
  const s = document.createElement("span");
  s.className = "ic-wrap";
  s.innerHTML = icon(name, size, cls);
  return s;
};

// ── Markdown → sanitised HTML ─────────────────────────────────────────────────
const ALLOWED = {
  A: ["href", "title"], IMG: ["src", "alt", "width", "height", "title"], P: ["align"], DIV: ["align"],
  H1: ["align"], H2: ["align"], H3: ["align"], H4: [], H5: [], H6: [], BR: [], HR: [], B: [], I: [], EM: [],
  STRONG: [], DEL: [], S: [], CODE: [], PRE: [], BLOCKQUOTE: [], UL: [], OL: ["start"], LI: [], TABLE: [],
  THEAD: [], TBODY: [], TR: [], TH: ["align"], TD: ["align"], SUB: [], SUP: [], DETAILS: [], SUMMARY: [],
  KBD: [], PICTURE: [], SOURCE: ["srcset", "media"], CENTER: [], SPAN: [],
};

function sanitize(html, resolveUrl) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const walk = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === 1) {
        const allowed = ALLOWED[child.tagName];
        if (!allowed) {
          if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "FORM", "INPUT", "TEXTAREA", "SVG"].includes(child.tagName)) {
            child.remove();
          } else {
            walk(child);
            child.replaceWith(...child.childNodes);
          }
          continue;
        }
        for (const attr of [...child.attributes]) {
          if (!allowed.includes(attr.name)) child.removeAttribute(attr.name);
        }
        for (const a of ["href", "src", "srcset"]) {
          if (!child.hasAttribute(a)) continue;
          const v = child.getAttribute(a);
          const r = a === "srcset" ? null : resolveUrl(v, a === "src" || child.tagName === "SOURCE");
          if (a === "srcset") child.setAttribute(a, resolveUrl(v.split(/\s+/)[0], true) || "");
          else if (r) child.setAttribute(a, r);
          else child.removeAttribute(a);
        }
        if (child.tagName === "A") { child.setAttribute("target", "_blank"); child.setAttribute("rel", "noopener noreferrer"); }
        if (child.tagName === "IMG") { child.setAttribute("loading", "lazy"); child.setAttribute("referrerpolicy", "no-referrer"); }
        walk(child);
      } else if (child.nodeType !== 3) {
        child.remove();
      }
    }
  };
  const root = doc.body.firstChild;
  walk(root);
  return root.innerHTML;
}

function inline(s) {
  // code spans first, protected from the rest
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = s
    .replace(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, '<a href="$2">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2">$2</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[+i])}</code>`);
}

/**
 * Render Markdown (with inline HTML) to sanitised HTML.
 * resolveUrl(url, isImage) → absolute URL or null.
 */
export function markdown(src, resolveUrl = (u) => safeUrl(u)) {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let i = 0;
  const para = [];
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(" "))}</p>`); para.length = 0; } };
  while (i < lines.length) {
    const line = lines[i];
    let m;
    if ((m = line.match(/^\s*(```|~~~)\s*([\w+-]*)/))) {
      flush();
      const fence = m[1], buf = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`);
      continue;
    }
    if ((m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) { flush(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); out.push("<hr>"); i++; continue; }
    if (/^\s*>/.test(line)) {
      flush();
      const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ""));
      out.push(`<blockquote>${markdown(buf.join("\n"), resolveUrl)}</blockquote>`);
      continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      flush();
      const ordered = /^\s*\d/.test(line);
      const items = [];
      while (i < lines.length && (/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
        const l = lines[i++];
        if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) items.push(l.replace(/^\s*([-*+]|\d+[.)])\s+/, "").replace(/^\[( |x)\]\s*/i, (_, x) => (x === " " ? "☐ " : "☑ ")));
        else items[items.length - 1] += " " + l.trim();
      }
      out.push(`<${ordered ? "ol" : "ul"}>${items.map((t) => `<li>${inline(t)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      flush();
      const row = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = row(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(row(lines[i++]));
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    if (!line.trim()) { flush(); i++; continue; }
    if (/^\s*<\/?[a-zA-Z]/.test(line)) { flush(); out.push(inline(line)); i++; continue; }
    para.push(line.trim());
    i++;
  }
  flush();
  return sanitize(out.join("\n"), resolveUrl);
}

// ── Mint-Y-style artwork (folders, documents) and the 0x mark ─────────────────
export const LOGO_0X = (size = 20) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="22" fill="#141414"/>` +
  `<ellipse cx="33" cy="51" rx="14" ry="21" fill="none" stroke="#e0352f" stroke-width="9"/><path d="m27 63 12-24" stroke="#e0352f" stroke-width="6" stroke-linecap="round"/>` +
  `<path d="m59 39 23 28M82 39 59 67" stroke="#e0352f" stroke-width="9" stroke-linecap="round"/></svg>`;

let artId = 0;
export function folderArt(size = 48, { locked = false, thumb = null, games = false } = {}) {
  const id = "fa" + ++artId;
  // With a thumbnail, a photo sticks out of the folder like a print; the SVG viewBox
  // and a clip path keep it inside the icon whatever the photo's aspect ratio.
  const paper = thumb
    ? `<clipPath id="${id}"><rect x="9" y="4.5" width="30" height="20" rx="1"/></clipPath>` +
      `<g transform="rotate(-5 24 15)"><rect x="8" y="3.5" width="32" height="22" rx="1.5" fill="#f5f5f5"/>` +
      `<rect x="9" y="4.5" width="30" height="20" fill="#9a9a9a"/>` +
      `<image href="${esc(thumb)}" x="9" y="4.5" width="30" height="20" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/></g>`
    : `<rect x="7" y="13" width="34" height="9" rx="1" fill="#f3f1ec"/>`;
  const front = thumb ? 21 : 17.5;
  return `<svg class="art" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">` +
    `<path d="M4 9.5A1.5 1.5 0 0 1 5.5 8h12.3l3.4 3.5h21.3a1.5 1.5 0 0 1 1.5 1.5v26.5a1.5 1.5 0 0 1-1.5 1.5h-37A1.5 1.5 0 0 1 4 39.5z" fill="#d9a243"/>` +
    paper +
    `<path d="M4 ${front}h40v${41 - front - 1.5}a1.5 1.5 0 0 1-1.5 1.5h-37A1.5 1.5 0 0 1 4 39.5z" fill="#f6c25e"/>` +
    `<path d="M4 ${front}h40v2.2H4z" fill="#f9d488"/>` +
    (games ? `<g transform="translate(24 30)"><path d="M-10.5-4.5h21a5 5 0 0 1 4.8 3.6l2 7.4a3.2 3.2 0 0 1-5.4 3l-3.6-3.9h-12.6l-3.6 3.9a3.2 3.2 0 0 1-5.4-3l2-7.4a5 5 0 0 1 4.8-3.6z" fill="#3a3a3a"/>` +
      `<path d="M-8.5-1v5M-11 1.5h5" stroke="#e8e8e8" stroke-width="1.5" stroke-linecap="round"/><circle cx="7" cy="0" r="1.3" fill="#e05a4f"/><circle cx="10" cy="2.6" r="1.3" fill="#5aa3e0"/></g>` : "") +
    (locked ? `<circle cx="36" cy="34" r="8" fill="#3a3a3a"/><rect x="32.2" y="33" width="7.6" height="5.6" rx="1" fill="#e8e8e8"/><path d="M33.8 33v-1.6a2.2 2.2 0 0 1 4.4 0V33" fill="none" stroke="#e8e8e8" stroke-width="1.4"/>` : "") +
    `</svg>`;
}

/** A desktop PC: monitor with a small Earth on the screen, on a stand. */
export function computerArt(size = 48) {
  const id = "pc" + ++artId;
  return `<svg class="art" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">` +
    `<defs><radialGradient id="${id}s" cx=".3" cy=".25" r="1"><stop offset="0" stop-color="#2f5d8a"/><stop offset="1" stop-color="#0b1424"/></radialGradient>` +
    `<radialGradient id="${id}e" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#7fb4e8"/><stop offset=".6" stop-color="#2d6aa8"/><stop offset="1" stop-color="#123a66"/></radialGradient></defs>` +
    `<rect x="3" y="6" width="42" height="29" rx="2.5" fill="#3b3b3b"/><rect x="3" y="6" width="42" height="29" rx="2.5" fill="none" stroke="#5a5a5a" stroke-width=".8"/>` +
    `<rect x="5.5" y="8.5" width="37" height="24" rx="1" fill="url(#${id}s)"/>` +
    `<circle cx="30" cy="22" r="7" fill="url(#${id}e)"/><circle cx="19.5" cy="15.5" r="1.8" fill="#c9c9c9"/>` +
    `<circle cx="12" cy="12" r=".5" fill="#fff"/><circle cx="38" cy="12" r=".4" fill="#fff"/><circle cx="10" cy="27" r=".4" fill="#fff"/>` +
    `<path d="M20 35h8l1.2 5h-10.4z" fill="#8c8c8c"/><rect x="13" y="40" width="22" height="3" rx="1.5" fill="#b0b0b0"/></svg>`;
}

const DOC = {
  app: ["#b3261e"],
  md: ["#5f86b3"], text: ["#8a8a8a"], code: ["#4a87c7"], image: ["#c47f2c"], model: ["#2f9686"],
  kicad: ["#3d8c48"], pdf: ["#c64640"], url: ["#4a87c7"], binary: ["#7a7a7a"],
};
// App icons for the games (node meta.icon, APPS[id].art). All original drawings: a horned
// pixel helmet, the Bug Bounty beetle and probe, and a shield over crossed swords.
const HELMET = ["h..........h", "hh........hh", "Hhh.MMMM.hhH", ".HhMMmmMMhH.", "..MMmmmmmm..", "..MmmmmmmM..",
  "..mddmmddm..", "..mdemmedm..", "..mmmddmmm..", "..mmmmmmmm..", "...mdmmdm...", "...m.mm.m..."];
const HELMET_COL = { h: "#efe4c8", H: "#b9a886", M: "#c9d0d6", m: "#8d969e", d: "#1a1114", e: "#ff3b2f" };
const GAME_ART = {
  doom: () => `<rect x="3" y="3" width="42" height="42" rx="9" fill="#4a120e"/><rect x="3" y="24" width="42" height="21" rx="9" fill="#2c0a09"/>` +
    `<rect x="3" y="20" width="42" height="12" fill="#3a0e0b"/><rect x="3.75" y="3.75" width="40.5" height="40.5" rx="8.3" fill="none" stroke="#8a2a20" stroke-width="1.5"/>` +
    `<circle cx="19.5" cy="28.5" r="5" fill="#ff3b2f" opacity=".35"/><circle cx="28.5" cy="28.5" r="5" fill="#ff3b2f" opacity=".35"/>` +
    HELMET.map((row, y) => [...row].map((c, x) => (c === "." ? "" : `<rect x="${6 + x * 3}" y="${6 + y * 3}" width="3.05" height="3.05" fill="${HELMET_COL[c]}"/>`)).join("")).join(""),
  bounty: () => `<rect x="3" y="3" width="42" height="42" rx="9" fill="#0c1c17"/>` +
    `<path d="M3 16h8l5 5v9M45 33h-9l-5-5M14 45v-7l6-6M34 3v6l-4 4" fill="none" stroke="#1f4a3d" stroke-width="2"/>` +
    `<g fill="#0c1c17" stroke="#2f6a57" stroke-width="1.6"><circle cx="16" cy="30" r="2.2"/><circle cx="31" cy="28" r="2.2"/><circle cx="30" cy="13" r="2.2"/></g>` +
    `<rect x="3.75" y="3.75" width="40.5" height="40.5" rx="8.3" fill="none" stroke="#2f6a57" stroke-width="1.5"/>` +
    // the beetle
    `<g transform="translate(29 16) rotate(28)"><path d="M-6-4l-6-3M-7 1h-6M-6 6l-6 3M6-4l6-3M7 1h6M6 6l6 3M-2.5-8l-3-5M2.5-8l3-5" stroke="#7bd88f" stroke-width="1.7" stroke-linecap="round" fill="none"/>` +
    `<ellipse cx="0" cy="1.5" rx="7.5" ry="9.5" fill="#7bd88f"/><ellipse cx="0" cy="-6" rx="5.2" ry="4" fill="#2e6b46"/><path d="M0-2v13" stroke="#0c1c17" stroke-width="1.3"/>` +
    `<rect x="-3.6" y="-7.8" width="2.2" height="2.2" fill="#fff"/><rect x="1.4" y="-7.8" width="2.2" height="2.2" fill="#fff"/></g>` +
    // the probe, tip glowing, and a shot on its way
    `<g transform="translate(13 36) rotate(42)"><path d="M-5 4l-6 8 6-2zM5 4l6 8-6-2z" fill="#3d6f9e"/><rect x="-4.5" y="-1" width="9" height="12" rx="2.5" fill="#6fa8dc"/>` +
    `<path d="M-4.5 3h9M-4.5 6.5h9" stroke="#2c5177" stroke-width="1.2"/><rect x="-3" y="-6" width="6" height="5.5" fill="#8d98a3"/>` +
    `<path d="M-2.4-6L0-15l2.4 9z" fill="#dfe5ea"/><path d="M-1.1-11L0-15l1.1 4z" fill="#ffb060"/><circle cx="0" cy="-14" r="3.4" fill="#ffb060" opacity=".4"/>` +
    `<ellipse cx="0" cy="-21" rx="1.5" ry="3.2" fill="#fff6d8"/></g>`,
  heroes: () => `<rect x="3" y="3" width="42" height="42" rx="9" fill="#1d2f5c"/><rect x="3" y="26" width="42" height="19" rx="9" fill="#16244a"/><rect x="3" y="22" width="42" height="12" fill="#192a52"/>` +
    `<rect x="3.75" y="3.75" width="40.5" height="40.5" rx="8.3" fill="none" stroke="#c9a24a" stroke-width="1.5"/>` +
    [1, -1].map((sd) => `<g transform="translate(24 24) scale(${sd} 1) rotate(45)"><rect x="-1.6" y="-21" width="3.2" height="27" fill="#d5dbe2"/><path d="M-1.6-21L0-24.5l1.6 3.5z" fill="#d5dbe2"/>` +
      `<rect x="-0.4" y="-21" width="0.9" height="27" fill="#8f9aa6"/><rect x="-5.5" y="6" width="11" height="2.6" rx="1" fill="#c9a24a"/><rect x="-1.4" y="8.6" width="2.8" height="6" fill="#6b4a22"/><circle cx="0" cy="16" r="2.1" fill="#c9a24a"/></g>`).join("") +
    `<path d="M24 11.5l11.5 3.5v9.5c0 7.5-5.5 12-11.5 14.5-6-2.5-11.5-7-11.5-14.5V15z" fill="#b3262b" stroke="#e3c06a" stroke-width="1.8" stroke-linejoin="round"/>` +
    `<path d="M24 12.5v25.5c5.5-2.5 10.5-6.5 10.5-13.5V15.8z" fill="#8f1c22"/>` +
    // a small keep on the shield
    `<path d="M18.5 30v-9.5h2.2v2h2.1v-2h2.4v2h2.1v-2h2.2V30z" fill="#f3ead2"/><path d="M22.6 30v-3.6a1.4 1.4 0 0 1 2.8 0V30z" fill="#5a1418"/>`,
};
export const hasGameArt = (name) => !!GAME_ART[name];
export function gameArt(name, size = 48, { link = false } = {}) {
  return `<svg class="art" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">${GAME_ART[name]()}` +
    // the shortcut badge of a link
    (link ? `<rect x="1.5" y="29.5" width="17" height="17" rx="3.5" fill="#fbfbfb" stroke="#8c8c8c"/><path d="M6 42.5c0-5.5 2.8-8 7.5-8M10 33.5l4 1-1.2 4" fill="none" stroke="#2a6fd6" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` : "") + `</svg>`;
}

export function docArt(name, kind, size = 48, meta = null) {
  if (meta?.icon && GAME_ART[meta.icon]) return gameArt(meta.icon, size, { link: kind === "url" });
  const [color] = DOC[kind] || DOC.binary;
  let ext = name.lastIndexOf(".") > 0 ? name.split(".").pop() : "";
  ext = { kicad_pcb: "PCB", kicad_sch: "SCH", kicad_pro: "PRO", markdown: "MD" }[ext.toLowerCase()] || ext;
  ext = ext.length <= 4 ? ext.toUpperCase() : "";
  const lines = kind === "image"
    ? `<rect x="15" y="15" width="18" height="12" rx="1" fill="#d9d9d9"/><path d="m15 27 6-6 4 4 3-2 5 4z" fill="#a9a9a9"/>`
    : `<path d="M15 16h14M15 20h18M15 24h18M15 28h12" stroke="#c9c9c9" stroke-width="1.6"/>`;
  return `<svg class="art" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">` +
    `<path d="M10 4h19l10 10v29a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" fill="#f4f4f4"/>` +
    `<path d="M29 4v9a1 1 0 0 0 1 1h9z" fill="#cfcfcf"/>${lines}` +
    (ext ? `<rect x="9" y="32" width="${Math.max(16, 7 + ext.length * 5.4)}" height="9" rx="1.5" fill="${color}"/>` +
    `<text x="${9 + Math.max(16, 7 + ext.length * 5.4) / 2}" y="39" font-family="DejaVu Sans,Verdana,sans-serif" font-size="6.6" font-weight="700" fill="#fff" text-anchor="middle">${esc(ext)}</text>` : "") + `</svg>`;
}
