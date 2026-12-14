// KiCad viewer (KiCanvas, MIT). Loads the clicked board/schematic plus its
// sibling KiCad files so multi-sheet schematics and the board switch in one view.
import { h, icon } from "../util.js";
import { rawUrl, blobUrl, nodeAt } from "../vfs.js";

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
  const body = h("div", { class: "kicad" },
    h("div", { class: "vw-bar" },
      h("span", { class: "vw-path" }, `${node.meta.repo.split("/")[1]}/${node.meta.path}`),
      h("span", { class: "vw-size" }, `${kindLabel} · ${files.length} KiCad file${files.length > 1 ? "s" : ""}`),
      h("a", { class: "vw-btn", href: blobUrl(node.meta), target: "_blank", rel: "noopener", html: icon("github", 14) + "<span>GitHub</span>" })),
    h("div", { class: "kicad-stage" }, h("div", { class: "vw-loading" }, "Loading KiCanvas…")));
  const win = os.wm.open({ title: `${node.name} — KiCanvas`, icon: "chip", app: "kicad", body });
  try {
    await loadKiCanvas();
    body.querySelector(".kicad-stage").replaceChildren(embed);
  } catch (e) {
    body.querySelector(".kicad-stage").replaceChildren(h("div", { class: "vw-error" }, "Could not load the KiCad viewer: " + e.message));
  }
  return win;
}
