// KiCad viewer (KiCanvas, MIT). Loads the clicked board/schematic plus its
// sibling KiCad files so multi-sheet schematics and the board switch in one view.
import { h, icon } from "../util.js";
import { rawUrl, blobUrl, nodeAt, walk } from "../vfs.js";

let loaded = null;
const loadKiCanvas = () => (loaded ||= import(new URL("../../vendor/kicanvas/kicanvas.js", import.meta.url).href));

export async function openKicad(os, node, parts) {
  const dir = nodeAt(os.fs, parts.slice(0, -1));
  const siblings = [...dir.children.values()].filter((n) => n !== node && /\.(kicad_pcb|kicad_sch|kicad_pro)$/i.test(n.name));
  const files = [node, ...siblings];
  const embed = document.createElement("kicanvas-embed");
  embed.setAttribute("controls", "full");
  embed.setAttribute("controlslist", "nooverlay");
  embed.setAttribute("theme", "witchhazel");
  for (const f of files) {
    const s = document.createElement("kicanvas-source");
    s.setAttribute("src", rawUrl(f.meta));
    embed.append(s);
  }
  const kindLabel = /pcb$/i.test(node.name) ? "PCB" : "Schematic";
  const pcb = /\.kicad_pcb$/i.test(node.name) ? node : siblings.find((n) => /\.kicad_pcb$/i.test(n.name));
  const pcbParts = pcb ? [...parts.slice(0, -1), pcb.name] : null;
  const open3d = async () => {
    if (!pcb) return os.notify("No board here", "There's no .kicad_pcb next to this schematic.");
    (await import("./pcb3d.js")).openPcb3d(os, pcb, { step: findStep(os, pcbParts) });
  };
  const body = h("div", { class: "kicad" },
    h("div", { class: "vw-bar" },
      h("span", { class: "vw-path" }, `${node.meta.repo.split("/")[1]}/${node.meta.path}`),
      h("span", { class: "vw-size" }, `${kindLabel} · ${files.length} KiCad file${files.length > 1 ? "s" : ""}`),
      pcb ? h("button", { class: "vw-btn", title: "3D viewer (Alt+3)", onclick: open3d, html: icon("cube", 14) + "<span>3D view</span> <kbd>Alt+3</kbd>" }) : null,
      h("a", { class: "vw-btn", href: blobUrl(node.meta), target: "_blank", rel: "noopener", html: icon("github", 14) + "<span>GitHub</span>" })),
    h("div", { class: "kicad-stage" }, h("div", { class: "vw-loading" }, "Loading KiCanvas…")));
  const win = os.wm.open({ title: `${node.name} — KiCanvas`, icon: "chip", app: "kicad", body });
  if (pcb) win.open3d = open3d;
  try {
    await loadKiCanvas();
    body.querySelector(".kicad-stage").replaceChildren(embed);
  } catch (e) {
    body.querySelector(".kicad-stage").replaceChildren(h("div", { class: "vw-error" }, "Could not load the KiCad viewer: " + e.message));
  }
  return win;
}

/** A board-level STEP export in the same project folder (not a part model or a case). */
function findStep(os, pcbParts) {
  let i = pcbParts.length - 1, proj = null;
  for (; i > 0; i--) { const n = nodeAt(os.fs, pcbParts.slice(0, i)); if (n?.meta?.project) { proj = pcbParts.slice(0, i); break; } }
  if (!proj) return null;
  const top = pcbParts[proj.length]; // first folder inside the repo, e.g. "plc" or "dock"
  const base = pcbParts[pcbParts.length - 1].replace(/\.kicad_pcb$/i, "").toLowerCase();
  const cands = [...walk(nodeAt(os.fs, proj), proj)].filter(({ node: n, parts: p }) =>
    n.type === "file" && /\.(step|stp)$/i.test(n.name) && (n.meta.size || 0) > 1e6 &&
    !/3dshapes|librar|\/libs?\//i.test(p.join("/")) && !/case|enclosure|housing|lid/i.test(n.name) && p[proj.length] === top);
  cands.sort((a, b) => (b.node.name.toLowerCase().startsWith(base) - a.node.name.toLowerCase().startsWith(base)) || (b.node.meta.size - a.node.meta.size));
  return cands[0] || null;
}
