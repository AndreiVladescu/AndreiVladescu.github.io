// Real Linux: Buildroot 2024.05 / Linux 6.8.12 on an emulated x86 PC (v86),
// wired to xterm.js through the serial console. Downloads ~12 MB on first boot.
import { h, loadCss } from "../util.js";

const V = new URL("../../vendor/", import.meta.url).href;
let running = null;

export async function launchLinux(os) {
  if (running) { os.wm.focus(running); return running; }
  loadCss(V + "xterm/xterm.css");
  const box = h("div", { class: "lx-term" });
  const bar = h("div", { class: "lx-bar" }, h("span", { class: "lx-dot" }), h("span", { class: "lx-status" }, "starting…"));
  const body = h("div", { class: "linux" }, bar, box);
  let emulator = null, term = null, fit = null;
  const win = os.wm.open({
    title: "Linux 6.8.12 — v86 (x86 emulated in your browser)", icon: "linux", app: "linux", body,
    onClose: () => { running = null; try { emulator?.destroy(); } catch {} term?.dispose(); },
    onResize: () => { try { fit?.fit(); } catch {} },
  });
  running = win;
  const status = (t, cls = "") => { bar.querySelector(".lx-status").textContent = t; bar.className = "lx-bar " + cls; };

  try {
    const [{ Terminal }, { FitAddon }, { V86 }] = await Promise.all([
      import(V + "xterm/xterm.mjs"), import(V + "xterm/addon-fit.mjs"), import(V + "v86/libv86.mjs"),
    ]);
    term = new Terminal({
      fontFamily: "'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 13.5,
      cursorBlink: true, convertEol: false, allowProposedApi: false, scrollback: 3000,
      theme: { background: "#11111b00", foreground: "#cdd6f4", cursor: "#f5e0dc", selectionBackground: "#585b7066",
        black: "#45475a", red: "#f38ba8", green: "#a6e3a1", yellow: "#f9e2af", blue: "#89b4fa", magenta: "#cba6f7",
        cyan: "#94e2d5", white: "#bac2de", brightBlack: "#585b70", brightBlue: "#b4befe", brightMagenta: "#f5c2e7" },
      allowTransparency: true,
    });
    fit = new FitAddon();
    term.loadAddon(fit);
    term.open(box);
    fit.fit();
    term.writeln("\x1b[38;2;203;166;247m▌\x1b[0m Booting a \x1b[1mreal\x1b[0m Linux kernel inside your browser.");
    term.writeln("\x1b[38;2;203;166;247m▌\x1b[0m v86 emulates an x86 PC in WebAssembly; the guest is Buildroot with Linux 6.8.12.");
    term.writeln("\x1b[38;2;203;166;247m▌\x1b[0m Files from the desktop are in \x1b[1m/mnt\x1b[0m. No network. Close the window to power off.\r\n");

    emulator = new V86({
      wasm_path: V + "v86/v86.wasm",
      bios: { url: V + "v86/seabios.bin" },
      vga_bios: { url: V + "v86/vgabios.bin" },
      bzimage: { url: V + "v86/buildroot-bzimage68.bin", size: 10068480 },
      cmdline: "tsc=reliable mitigations=off random.trust_cpu=on",
      filesystem: {},
      memory_size: 128 * 1024 * 1024,
      vga_memory_size: 2 * 1024 * 1024,
      autostart: true,
      disable_keyboard: true,
      disable_mouse: true,
      disable_speaker: true,
    });

    emulator.add_listener("download-progress", (e) => {
      if (e.file_name?.includes("bzimage") && e.lengthComputable) status(`downloading kernel ${(e.loaded / 1048576).toFixed(1)} / ${(e.total / 1048576).toFixed(1)} MB`);
    });
    emulator.add_listener("emulator-ready", async () => {
      status("booting…", "boot");
      const enc = new TextEncoder();
      const files = {
        "README.txt": `Hi! This is a real Linux ${"6.8.12"} kernel running in your browser.\n\n` +
          `Try: uname -a, cat /proc/cpuinfo, ls /bin, top, vi /mnt/README.txt\n` +
          `The rest of the site (projects, AI assistant) lives on the desktop behind this window.\n`,
        "about-andrei.md": os.fs.children.get("home").children.get("andrei").children.get("about-me.md").meta.content,
        "projects.txt": os.data.projects.map((p) => `${p.name}\n    ${p.desc}\n    ${p.repo ? "https://github.com/" + p.repo : ""}`).join("\n\n") + "\n",
      };
      for (const [name, text] of Object.entries(files)) {
        try { await emulator.create_file("/" + name, enc.encode(text)); } catch (e) { console.warn(e); }
      }
    });

    const dec = new TextDecoder();
    let pending = [], scheduled = false, booted = false;
    emulator.add_listener("serial0-output-byte", (b) => {
      pending.push(b);
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(() => {
          scheduled = false;
          const chunk = dec.decode(new Uint8Array(pending), { stream: true });
          pending = [];
          term.write(chunk);
          if (!booted && /~% $/.test(chunk)) {
            booted = true;
            status("running · Buildroot 2024.05.2 · i686 · 128 MB RAM", "on");
            emulator.serial0_send("clear; cat /mnt/README.txt\n");
          }
        });
      }
    });
    term.onData((d) => emulator.serial0_send(d));
    win.focusInput = () => term.focus();
    setTimeout(() => term.focus(), 50);
  } catch (e) {
    console.error(e);
    status("failed: " + e.message, "err");
  }
  return win;
}
