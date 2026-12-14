// Desklets (Cinnamon-style widgets on the desktop): GitHub contributions, recent
// public activity, and the bench. Public data only: the daily counts that the
// profile's honeycomb card already shows, and GitHub's public events feed.
import { h, icon, esc } from "./util.js";

const USER = "AndreiVladescu";
const CONTRIB = `https://raw.githubusercontent.com/${USER}/${USER}/output/basalt-contributions.json`;
const EVENTS = `https://api.github.com/users/${USER}/events/public?per_page=40`;
const BENCH = new URL("../img/bench.svg", import.meta.url).href;
const ORANGE = ["#262626", "#5b2c12", "#99461a", "#d4652a", "#ff9d57"];

export const DESKLETS = {
  contrib: { name: "GitHub contributions", desc: "This year's total, two charts and the honeycomb calendar" },
  activity: { name: "Recent activity", desc: "Latest public GitHub events" },
  bench: { name: "On the bench", desc: "A router on the probe station, LED blinking" },
};

const get = (k, d) => localStorage.getItem("desk." + k) ?? d;
const set = (k, v) => localStorage.setItem("desk." + k, v);
const fmt = (n) => n.toLocaleString("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (s) => new Date(s + "T00:00:00");
const dayLabel = (s) => day(s).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

async function cachedJSON(url, key, ttl) {
  try {
    const c = JSON.parse(sessionStorage.getItem(key) || "null");
    if (c && Date.now() - c.t < ttl) return c.d;
  } catch {}
  const r = await fetch(url, { headers: url.includes("api.github.com") ? { Accept: "application/vnd.github+json" } : {} });
  if (!r.ok) throw new Error(r.status + "");
  const d = await r.json();
  try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), d })); } catch {}
  return d;
}

// ── charts (SVG strings) ─────────────────────────────────────────────────────
function levels(values) {
  const nz = values.filter((v) => v > 0).sort((a, b) => a - b);
  const q = (p) => nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] || 1;
  const t = [q(0.25), q(0.5), q(0.8)];
  return (v) => (v <= 0 ? 0 : v <= t[0] ? 1 : v <= t[1] ? 2 : v <= t[2] ? 3 : 4);
}

/** Honeycomb calendar: one column per week, flat-top hexagons, odd columns offset. */
export function honeycomb(days, { r = 4.2, gap = 0.7, labels = false } = {}) {
  const lvl = levels(days.map((d) => d[1]));
  const first = day(days[0][0]).getDay();
  const w = 1.5 * r + gap, hh = Math.sqrt(3) * r + gap;
  const left = labels ? 26 : 1, top = labels ? 16 : 1;
  const hex = (cx, cy) => [0, 1, 2, 3, 4, 5].map((i) => `${(cx + r * Math.cos((Math.PI / 3) * i)).toFixed(1)},${(cy + r * Math.sin((Math.PI / 3) * i)).toFixed(1)}`).join(" ");
  let cells = "", months = "", lastMonth = -1, cols = 0;
  days.forEach(([date, n], i) => {
    const k = i + first, col = Math.floor(k / 7), row = k % 7;
    cols = col + 1;
    const cx = left + r + col * w, cy = top + hh / 2 + row * hh + (col % 2 ? hh / 2 : 0);
    cells += `<polygon points="${hex(cx, cy)}" fill="${ORANGE[lvl(n)]}"><title>${n} contribution${n === 1 ? "" : "s"} · ${dayLabel(date)}</title></polygon>`;
    const m = day(date).getMonth();
    if (labels && row === 0 && m !== lastMonth) { months += `<text x="${cx - r}" y="10" class="ax">${MONTHS[m]}</text>`; lastMonth = m; }
  });
  const W = left + cols * w + r, H = top + 7.5 * hh + 2;
  const days3 = labels ? ["Mon", "Wed", "Fri"].map((t, i) => `<text x="0" y="${top + hh * (1.5 + 2 * i) + 3}" class="ax">${t}</text>`).join("") : "";
  return `<svg viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" class="hc" role="img" aria-label="Contribution calendar">${months}${days3}${cells}</svg>`;
}

/** Bar chart. items: [[label, value, tooltip]] */
export function bars(items, { w = 160, h = 46, labels = false, every = 1 } = {}) {
  const max = Math.max(1, ...items.map((i) => i[1]));
  const padL = labels ? 30 : 0, padB = labels ? 16 : 0, padT = labels ? 8 : 2;
  const bw = (w - padL) / items.length;
  let out = "";
  if (labels) {
    for (const f of [0.5, 1]) {
      const y = padT + (h - padT - padB) * (1 - f);
      out += `<line x1="${padL}" x2="${w}" y1="${y}" y2="${y}" class="grid"/><text x="${padL - 4}" y="${y + 3}" class="ax" text-anchor="end">${Math.round(max * f)}</text>`;
    }
  }
  items.forEach(([label, v, tip], i) => {
    const bh = Math.max(v ? 1.5 : 0.8, (h - padT - padB) * (v / max));
    const x = padL + i * bw + bw * 0.14, y = h - padB - bh;
    out += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw * 0.72).toFixed(1)}" height="${bh.toFixed(1)}" rx="1" fill="${v ? ORANGE[3] : "#333"}"><title>${esc(tip)}</title></rect>`;
    if (labels && i % every === 0) out += `<text x="${(x + bw * 0.36).toFixed(1)}" y="${h - 4}" class="ax" text-anchor="middle">${esc(label)}</text>`;
  });
  return `<svg viewBox="0 0 ${w} ${h}" class="bars" role="img">${out}</svg>`;
}

function contribViews(d) {
  const last30 = d.days.slice(-30).map(([date, n]) => [String(day(date).getDate()), n, `${n} on ${dayLabel(date)}`]);
  const months = d.months.map(([ym, n]) => { const m = +ym.slice(5) - 1; return [MONTHS[m][0], n, `${fmt(n)} in ${MONTHS[m]} ${ym.slice(0, 4)}`]; });
  const monthsL = d.months.map(([ym, n]) => { const m = +ym.slice(5) - 1; return [MONTHS[m], n, `${fmt(n)} in ${MONTHS[m]} ${ym.slice(0, 4)}`]; });
  const sum30 = last30.reduce((a, b) => a + b[1], 0);
  return {
    last30: { title: "Last 30 days", sub: `${fmt(sum30)} contributions`, small: bars(last30, { w: 170, h: 44 }), big: bars(last30, { w: 760, h: 300, labels: true, every: 3 }) },
    months: { title: "Per month", sub: "last 12 months", small: bars(months, { w: 170, h: 44 }), big: bars(monthsL, { w: 760, h: 300, labels: true }) },
    calendar: { title: "Calendar", sub: `${fmt(d.total)} in the last year · ${d.active} active days · longest streak ${d.longest}`, small: honeycomb(d.days), big: honeycomb(d.days, { r: 7.4, gap: 1.2, labels: true }) },
  };
}

// ── desklet frame ───────────────────────────────────────────────────────────
export function initDesklets(os) {
  if (get("desklet", null) === "off") { set("dk.contrib", "off"); localStorage.removeItem("desk.desklet"); }
  const wide = innerWidth >= 1100;
  const on = (id) => get("dk." + id, wide ? "on" : "off") === "on";
  const live = {};
  const desktop = document.getElementById("desktop"), windows = document.getElementById("windows");

  function frame(id, title, content, { width, link } = {}) {
    const el = h("section", { class: "desklet dk-" + id, style: `width:${width}px`, "aria-label": title },
      h("header", { class: "dk-bar" }, h("span", {}, title),
        link ? h("a", { href: link, target: "_blank", rel: "noopener", title: "Open on GitHub", "aria-label": "Open on GitHub", html: icon("external", 12) }) : null,
        h("button", { "aria-label": "Remove desklet", title: "Remove desklet", html: icon("close", 12), onclick: () => api.toggle(id, false) })),
      content);
    const pos = JSON.parse(get("dk." + id + ".pos", "null") || "null");
    if (pos && pos.x < innerWidth - 60 && pos.y < innerHeight - 80) { Object.assign(el.style, { left: pos.x + "px", top: pos.y + "px", right: "auto" }); el.dataset.placed = "1"; }
    let moved = false;
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button, a, .dk-click")) return;
      e.preventDefault();
      moved = false;
      const r = el.getBoundingClientRect(), pr = desktop.getBoundingClientRect();
      const ox = e.clientX - r.left, oy = e.clientY - r.top;
      const move = (ev) => {
        moved = true;
        const x = Math.max(0, Math.min(pr.width - r.width, ev.clientX - pr.left - ox));
        const y = Math.max(0, Math.min(pr.height - 40, ev.clientY - pr.top - oy));
        Object.assign(el.style, { left: x + "px", top: y + "px", right: "auto" });
      };
      const up = () => {
        removeEventListener("pointermove", move); removeEventListener("pointerup", up);
        if (moved) { el.dataset.placed = "1"; set("dk." + id + ".pos", JSON.stringify({ x: el.offsetLeft, y: el.offsetTop })); }
      };
      addEventListener("pointermove", move); addEventListener("pointerup", up);
    });
    desktop.insertBefore(el, windows);
    return el;
  }

  // Desklets without a saved position stack down the right edge.
  function stack() {
    let y = 14;
    for (const id of Object.keys(DESKLETS)) {
      const el = live[id];
      if (!el) continue;
      if (!el.dataset.placed) Object.assign(el.style, { top: y + "px", right: "16px", left: "auto" });
      if (!el.dataset.placed || el.offsetLeft > innerWidth - el.offsetWidth - 40) y = Math.max(y, el.offsetTop + el.offsetHeight + 12);
    }
  }

  function bigView(v) {
    os.wm.open({ title: `Contributions: ${v.title}`, icon: "github", app: "viewer", size: { w: 840, h: 460 },
      body: h("div", { class: "dk-big" }, h("h2", {}, v.title), h("p", {}, v.sub), h("div", { class: "dk-chart", html: v.big }),
        h("p", { class: "dk-note" }, "Hover for details. Public and private contributions (counts only), as on ",
          h("a", { href: `https://github.com/${USER}`, target: "_blank", rel: "noopener" }, "the GitHub profile"), ".")) });
  }

  const make = {
    contrib() {
      const body = h("div", { class: "dk-body" }, h("p", { class: "dk-dim" }, "Loading contributions…"));
      const el = frame("contrib", "GitHub contributions", body, { width: 380, link: `https://github.com/${USER}` });
      cachedJSON(CONTRIB, "gh.contrib", 30 * 60e3).then((d) => {
        const v = contribViews(d);
        const tile = (key) => h("button", { class: "dk-click dk-tile", title: `${v[key].title}: click to enlarge`, onclick: () => bigView(v[key]) },
          h("span", { class: "dk-cap" }, v[key].title), h("span", { html: v[key].small }));
        body.replaceChildren(
          h("div", { class: "dk-head" }, h("b", {}, fmt(d.ytd_total)), h("span", {}, `contributions in ${d.year}`)),
          h("div", { class: "dk-row" }, tile("last30"), tile("months")),
          h("button", { class: "dk-click dk-cal", title: "Calendar: click to enlarge", onclick: () => bigView(v.calendar), html: v.calendar.small }));
        stack();
      }).catch(() => body.replaceChildren(h("p", { class: "dk-dim" }, "Couldn't load the contributions right now.")));
      return el;
    },
    activity() {
      const list = h("ul", { class: "dk-list" }, h("li", { class: "dk-dim" }, "Loading activity…"));
      const el = frame("activity", "Recent activity", list, { width: 380, link: `https://github.com/${USER}?tab=overview` });
      cachedJSON(EVENTS, "gh.events", 10 * 60e3).then((evs) => {
        const items = [];
        for (const e of evs) {
          const it = describe(e);
          if (!it) continue;
          const prev = items[items.length - 1];
          if (prev && prev.text === it.text) { prev.count = (prev.count || 1) + 1; continue; }
          items.push(it);
          if (items.length >= 6) break;
        }
        list.replaceChildren(...(items.length ? items.map((it) => h("li", {},
          h("a", { class: "dk-click", href: it.url, target: "_blank", rel: "noopener" },
            h("span", { class: "dk-ic", html: icon(it.icon, 14) }),
            h("span", { class: "dk-txt", html: it.html + (it.count > 1 ? ` <i>×${it.count}</i>` : "") }),
            h("time", { datetime: e8601(it.at), title: new Date(it.at).toLocaleString() }, ago(it.at))))) : [h("li", { class: "dk-dim" }, "No recent public activity.")]));
        stack();
      }).catch(() => list.replaceChildren(h("li", { class: "dk-dim" }, "GitHub's activity feed is unavailable right now (rate limit?).")));
      return el;
    },
    bench() {
      const img = h("img", { src: BENCH, alt: "Cartoon: a router board on a probe station with five probes on its debug header; its green LED blinks once a second", draggable: "false", width: 300, height: 198 });
      return frame("bench", "On the bench", h("div", { class: "dk-benchimg" }, img), { width: 300 });
    },
  };

  const api = {
    on,
    toggle(id, want) {
      set("dk." + id, want ? "on" : "off");
      if (want && !live[id]) live[id] = make[id]();
      else if (!want && live[id]) { live[id].remove(); delete live[id]; }
      stack();
    },
  };
  for (const id of Object.keys(DESKLETS)) if (on(id)) live[id] = make[id]();
  stack();
  addEventListener("resize", stack);
  return api;
}

const e8601 = (t) => new Date(t).toISOString();
function ago(t) {
  const s = (Date.now() - new Date(t)) / 1000;
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m` : s < 86400 ? `${Math.round(s / 3600)}h` : s < 86400 * 30 ? `${Math.round(s / 86400)}d` : new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** One public event → { text, html, url, icon, at } */
function describe(e) {
  const repo = e.repo?.name || "";
  const short = repo.replace(new RegExp("^" + USER + "/"), "");
  const R = `<b>${esc(short)}</b>`;
  const url = `https://github.com/${repo}`;
  const p = e.payload || {};
  const base = { url, at: e.created_at, icon: "github" };
  switch (e.type) {
    case "PushEvent": {
      const n = p.size ?? p.distinct_size ?? p.commits?.length ?? 1;
      const branch = (p.ref || "").replace("refs/heads/", "");
      return { ...base, icon: "up", text: `push ${repo} ${branch}`, html: `pushed ${n > 1 ? n + " commits" : "a commit"} to ${R}${branch && !/^(main|master)$/.test(branch) ? ` (${esc(branch)})` : ""}`,
        url: p.head ? `${url}/commit/${p.head}` : url };
    }
    case "CreateEvent":
      return p.ref_type === "repository" ? { ...base, icon: "folder", text: `create ${repo}`, html: `created ${R}` }
        : { ...base, icon: "code", text: `create ${p.ref_type} ${p.ref} ${repo}`, html: `created ${esc(p.ref_type)} <i>${esc(p.ref || "")}</i> in ${R}` };
    case "WatchEvent": return { ...base, icon: "spark", text: `star ${repo}`, html: `starred ${R}` };
    case "ForkEvent": return { ...base, icon: "code", text: `fork ${repo}`, html: `forked ${R}` };
    case "PublicEvent": return { ...base, icon: "globe", text: `public ${repo}`, html: `made ${R} public` };
    case "ReleaseEvent": return { ...base, icon: "book", text: `release ${repo}`, html: `released <i>${esc(p.release?.tag_name || "")}</i> of ${R}`, url: p.release?.html_url || url };
    case "IssuesEvent": return { ...base, icon: "info", text: `issue ${repo} ${p.issue?.number}`, html: `${esc(p.action)} issue #${p.issue?.number} in ${R}`, url: p.issue?.html_url || url };
    case "PullRequestEvent": return { ...base, icon: "code", text: `pr ${repo} ${p.pull_request?.number}`, html: `${esc(p.action === "closed" && p.pull_request?.merged ? "merged" : p.action)} PR #${p.pull_request?.number} in ${R}`, url: p.pull_request?.html_url || url };
    case "IssueCommentEvent": return { ...base, icon: "text", text: `comment ${repo} ${p.issue?.number}`, html: `commented on #${p.issue?.number} in ${R}`, url: p.comment?.html_url || url };
    case "DeleteEvent": return null;
    default: return { ...base, text: `${e.type} ${repo}`, html: `${esc(e.type.replace(/Event$/, "").toLowerCase())} in ${R}` };
  }
}
