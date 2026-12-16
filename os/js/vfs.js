// Virtual filesystem built from os/data/projects.json (public data only).

export class Node {
  constructor(name, type, meta = {}) {
    this.name = name;
    this.type = type; // "dir" | "file"
    this.meta = meta;
    if (type === "dir") this.children = new Map();
  }
  add(node) { this.children.set(node.name, node); return node; }
  get size() { return this.meta.size ?? (this.meta.content ? new Blob([this.meta.content]).size : 0); }
}

export const HOME = ["home", "andrei"];
export const DESKTOP = [...HOME, "Desktop"];
export const CONFIDENTIAL = "non-released-stuff";

const SECTION_DIR = { security: "Security-and-RE", hardware: "Hardware-Design", robotics: "Robotics" };
export const SECTION_LABEL = { security: "Security & RE", hardware: "Hardware design", robotics: "Robotics" };

export function buildFS(data, profile) {
  const root = new Node("", "dir");
  const mk = (parent, name, meta) => parent.children.get(name) || parent.add(new Node(name, "dir", meta));
  const home = mk(mk(root, "home"), "andrei");
  const desktop = mk(home, "Desktop");
  const projectsDir = mk(home, "Projects");
  const docs = mk(home, "Documents");
  const pubs = mk(docs, "Publications");
  const links = mk(home, "Links");
  for (const d of ["etc", "usr", "tmp", "var"]) mk(root, d);
  root.children.get("etc").add(new Node("os-release", "file", {
    content: 'NAME="Linux"\nPRETTY_NAME="Linux (web desktop)"\nID=web\nHOME_URL="https://andreivladescu.github.io/"\nVARIANT="Cinnamon-style web desktop"\n',
  }));

  for (const p of data.projects) {
    const dir = new Node(p.name, "dir", { project: p });
    if (p.repo) {
      for (const e of p.tree) {
        const parts = e.p.split("/");
        let cur = dir;
        for (let i = 0; i < parts.length - 1; i++) cur = mk(cur, parts[i]);
        const leaf = parts[parts.length - 1];
        if (e.t === "d") mk(cur, leaf);
        else cur.add(new Node(leaf, "file", { repo: p.repo, branch: p.branch, path: e.p, size: e.s }));
      }
      dir.add(new Node("GitHub.url", "file", { url: `https://github.com/${p.repo}`, content: `[InternetShortcut]\nURL=https://github.com/${p.repo}\n` }));
    } else {
      dir.add(new Node("README.md", "file", { content: `# ${p.title}\n\n${p.desc}\n` }));
    }
    if (p.site) dir.add(new Node("Website.url", "file", { url: p.site, content: `[InternetShortcut]\nURL=${p.site}\n` }));
    // the DOOM project gets the game itself (shareware, playable in a window)
    if (/doom/i.test(p.name)) dir.add(new Node("DOOM.EXE", "file", { launch: "doom", size: 6755000, icon: "doom" }));
    desktop.add(dir);
    mk(projectsDir, SECTION_DIR[p.section] || p.section).add(dir);
  }

  for (const pub of data.publications) {
    const paper = pub.links.find((l) => l.label === "[paper]") || pub.links[0];
    const md = [`# ${pub.title}`, "", `**${pub.venue}**, ${pub.year}`, "",
      ...pub.links.map((l) => `- ${l.label.replace(/[[\]]/g, "")}: ${l.href}`)].join("\n");
    pubs.add(new Node(`${pub.year} - ${pub.title.replace(/[/:]/g, " ")}.md`, "file", { content: md, url: paper?.href }));
  }
  desktop.add(pubs);

  for (const s of data.sites) links.add(new Node(`${s.title}.url`, "file", { url: s.url, content: `[InternetShortcut]\nURL=${s.url}\n` }));
  for (const c of profile.contact) if (c.url.startsWith("http")) links.add(new Node(`${c.label}.url`, "file", { url: c.url, content: `[InternetShortcut]\nURL=${c.url}\n` }));

  const about = [
    `# ${profile.name}`, "", `*${profile.tagline}*`, "", ...(profile.about_me || profile.about).flatMap((a) => [a, ""]),
    "## Contact", "", ...profile.contact.map((c) => `- **${c.label}:** [${c.value}](${c.url})`), "",
    "## Elsewhere", "", ...data.sites.map((s) => `- [${s.title}](${s.url}): ${s.desc}`), "",
  ].join("\n");
  const aboutNode = new Node("about-me.md", "file", { content: about });
  home.add(aboutNode);
  desktop.add(aboutNode);

  // games that run in a window here
  const games = mk(home, "Games", { games: true });
  games.add(new Node("DOOM.EXE", "file", { launch: "doom", size: 6755000, icon: "doom" }));
  games.add(new Node("BOUNTY.EXE", "file", { launch: "bugbounty", size: 78000, icon: "bounty" }));
  // Heroes III plays on dos.zone (that site can't be framed, so it opens in a new tab); the other
  // shortcuts have no working target yet and say so when opened
  const homm3 = "https://dos.zone/homm3";
  games.add(new Node("Heroes of Might and Magic III.url", "file", { url: homm3, icon: "heroes", content: `[InternetShortcut]\nURL=${homm3}\n` }));
  for (const [name, icon] of [["Age of Empires II", "aoe2"], ["Counter-Strike 1.6", "cs"], ["Red Alert 2", "ra2"], ["Worms Armageddon", "worms"]])
    games.add(new Node(`${name}.url`, "file", { missing: true, icon, content: "[InternetShortcut]\nURL=\n" }));
  desktop.add(games);

  desktop.add(new Node(CONFIDENTIAL, "dir", { locked: true }));
  return root;
}

/** Resolve a path string against cwd (array of names). Returns { node, parts } or null. */
export function resolve(root, path, cwd = HOME) {
  let parts = path.startsWith("/") ? [] : path === "~" || path.startsWith("~/") ? [...HOME] : [...cwd];
  const rest = path.replace(/^~\/?/, "").split("/").filter(Boolean);
  for (const seg of rest) {
    if (seg === ".") continue;
    if (seg === "..") { parts.pop(); continue; }
    parts.push(seg);
  }
  let node = root;
  for (const name of parts) {
    if (node.type !== "dir" || node.meta.locked) return null;
    node = node.children.get(name);
    if (!node) return null;
  }
  return { node, parts };
}

export function nodeAt(root, parts) {
  let node = root;
  for (const n of parts) { node = node?.children?.get(n); if (!node) return null; }
  return node;
}

export function pathStr(parts, tilde = true) {
  const p = "/" + parts.join("/");
  const home = "/" + HOME.join("/");
  if (tilde && (p === home || p.startsWith(home + "/"))) return "~" + p.slice(home.length);
  return p;
}

export function rawUrl(meta) {
  return `https://raw.githubusercontent.com/${meta.repo}/${encodeURIComponent(meta.branch)}/${meta.path.split("/").map(encodeURIComponent).join("/")}`;
}
export function blobUrl(meta) {
  return `https://github.com/${meta.repo}/blob/${encodeURIComponent(meta.branch)}/${meta.path.split("/").map(encodeURIComponent).join("/")}`;
}

const EXT = {
  md: "md", markdown: "md",
  txt: "text", c: "code", h: "code", cpp: "code", hpp: "code", cc: "code", ino: "code", py: "code", js: "code",
  ts: "code", rs: "code", go: "code", java: "code", sh: "code", bash: "code", s: "code", asm: "code", dts: "code",
  dtsi: "code", json: "code", yml: "code", yaml: "code", toml: "code", ini: "code", cfg: "code", conf: "code",
  xml: "code", html: "code", css: "code", csv: "text", log: "text", patch: "code", diff: "code", mk: "code",
  cmake: "code", v: "code", sv: "code", vhd: "code", vhdl: "code", ld: "code", kicad_pro: "code", kicad_sym: "code",
  kicad_mod: "code", kicad_dru: "code", kicad_prl: "code", net: "text", lua: "code", rb: "code", php: "code",
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", svg: "image", bmp: "image",
  stl: "model", step: "model", stp: "model",
  kicad_pcb: "kicad", kicad_sch: "kicad",
  pdf: "pdf", url: "url",
};
const NAMES = { makefile: "code", dockerfile: "code", license: "text", readme: "text", kconfig: "code", ".gitignore": "code", ".gitmodules": "code" };

export function kind(node) {
  if (node.type === "dir") return node.meta.locked ? "locked" : "dir";
  if (node.meta.launch) return "app";
  const n = node.name.toLowerCase();
  if (NAMES[n]) return NAMES[n];
  const ext = n.includes(".") ? n.split(".").pop() : "";
  return EXT[ext] || "binary";
}

export const KIND_ICON = { app: "game", dir: "folder", locked: "lock", md: "text", text: "text", code: "code", image: "image", model: "cube", kicad: "chip", pdf: "pdf", url: "link", binary: "file" };

/** Walk every node (for the launcher's search). */
export function* walk(node, parts = []) {
  if (node.type !== "dir" || node.meta.locked) return;
  for (const [name, child] of node.children) {
    yield { node: child, parts: [...parts, name] };
    yield* walk(child, [...parts, name]);
  }
}
