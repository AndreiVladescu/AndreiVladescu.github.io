// DOOM (shareware) in a window. The game runs in an iframe so its SDL keyboard
// handling and globals stay out of the desktop; closing the window stops the sound.
import { h } from "../util.js";

const SRC = new URL("../../doom/index.html", import.meta.url).href;
let running = null;

export function launchDoom(os) {
  if (running) { os.wm.focus(running); return running; }
  const frame = h("iframe", { src: SRC, title: "DOOM", allow: "autoplay; fullscreen", style: "border:0;width:100%;height:100%;display:block;background:#000" });
  const body = h("div", { class: "doom", style: "flex:1;display:flex;background:#000" }, frame);
  running = os.wm.open({ title: "DOOM — shareware", icon: "game", app: "doom", body, size: { w: 820, h: 660 },
    onClose: () => { running = null; frame.src = "about:blank"; } });
  running.focusInput = () => frame.contentWindow?.focus();
  setTimeout(() => frame.contentWindow?.focus(), 100);
  return running;
}
