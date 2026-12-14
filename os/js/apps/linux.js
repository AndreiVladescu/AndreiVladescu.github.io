// Real Linux: Debian 12 (i386, kernel 6.1) on an emulated x86 PC (v86), wired to
// xterm.js through the serial console. The root filesystem is 9p: each file is
// fetched (zstd-compressed) only when the guest first reads it, so booting
// downloads ~25 MB and `apt install nmap` a few MB more. apt uses a local
// repository inside the image (the VM has no internet).
import { h, loadCss } from "../util.js";

const V = new URL("../../vendor/", import.meta.url).href;
const VM = new URL("../../vm/debian/", import.meta.url).href;
let running = null;

export async function launchLinux(os) {
  if (running) { os.wm.focus(running); return running; }
  loadCss(V + "xterm/xterm.css");
  const box = h("div", { class: "lx-term" });
  const bar = h("div", { class: "lx-bar" }, h("span", { class: "lx-dot" }), h("span", { class: "lx-status" }, "starting…"));
  const body = h("div", { class: "linux" }, bar, box);
  let emulator = null, term = null, fit = null, booted = false;
  const win = os.wm.open({
    title: "root@workbench: ~ (Debian 12 on v86)", icon: "linux", app: "linux", body,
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
      fontFamily: "'DejaVu Sans Mono', 'Ubuntu Mono', 'Liberation Mono', Menlo, Consolas, monospace", fontSize: 14,
      cursorBlink: true, convertEol: false, allowProposedApi: false, scrollback: 3000, allowTransparency: true,
      theme: { background: "#00000000", foreground: "#d0cfcc", cursor: "#d0cfcc", selectionBackground: "#5a5a5a88",
        black: "#000000", red: "#aa0000", green: "#00aa00", yellow: "#aa5500", blue: "#0000aa", magenta: "#aa00aa", cyan: "#00aaaa", white: "#aaaaaa",
        brightBlack: "#555555", brightRed: "#ff5555", brightGreen: "#55ff55", brightYellow: "#ffff55", brightBlue: "#5555ff",
        brightMagenta: "#ff55ff", brightCyan: "#55ffff", brightWhite: "#ffffff" },
    });
    fit = new FitAddon();
    term.loadAddon(fit);
    term.open(box);
    fit.fit();
    term.writeln("\x1b[1;32m▌\x1b[0m Booting a \x1b[1mreal\x1b[0m Linux kernel inside your browser.");
    term.writeln("\x1b[1;32m▌\x1b[0m v86 emulates an x86 PC in WebAssembly; the guest is Debian 12 (bookworm), kernel 6.1.");
    term.writeln("\x1b[1;32m▌\x1b[0m Files stream in as they're used (~25 MB to boot). First boot takes ~30-60 s.\r\n");

    emulator = new V86({
      wasm_path: V + "v86/v86.wasm",
      bios: { url: V + "v86/seabios.bin" },
      vga_bios: { url: V + "v86/vgabios.bin" },
      bzimage_initrd_from_filesystem: true,
      cmdline: "rw root=host9p init=/usr/sbin/webvm-init console=ttyS0 quiet loglevel=3 tsc=reliable mitigations=off random.trust_cpu=on",
      filesystem: { basefs: { url: VM + "debian-fs.json" }, baseurl: VM + "flat/" },
      memory_size: 512 * 1024 * 1024,
      vga_memory_size: 2 * 1024 * 1024,
      autostart: true,
      disable_keyboard: true,
      disable_mouse: true,
      disable_speaker: true,
    });

    emulator.add_listener("download-progress", (e) => {
      if (!booted) status(`loading ${e.file_name?.includes("fs.json") ? "file list" : "files"}…`, "boot");
    });
    emulator.add_listener("emulator-ready", async () => {
      status("booting…", "boot");
      const enc = new TextEncoder();
      const files = {
        "README.txt": `Hi! This is Debian 12 running in your browser (v86 emulates the PC).\n\n` +
          `Try:  uname -a   xxd /bin/ls | head   file /usr/bin/*sh   apt install nmap   nmap -sV target.lab\n` +
          `The rest of the site (projects, AI assistant) lives on the desktop behind this window.\n`,
        "about-andrei.md": os.fs.children.get("home").children.get("andrei").children.get("about-me.md").meta.content,
        "projects.txt": os.data.projects.map((p) => `${p.name}\n    ${p.desc}\n    ${p.repo ? "https://github.com/" + p.repo : ""}`).join("\n\n") + "\n",
      };
      // Docker owns /etc/hosts while building the image, so the lab's names are written here
      try { await emulator.create_file("/etc/hosts", enc.encode("127.0.0.1 localhost\n127.0.1.1 workbench\n10.13.37.1 workbench.lab\n10.13.37.20 target.lab target\n")); } catch (e) { console.warn(e); }
      for (const [name, text] of Object.entries(files)) {
        try { await emulator.create_file("/root/desktop/" + name, enc.encode(text)); } catch (e) { console.warn(e); }
      }
    });

    const dec = new TextDecoder();
    let pending = [], scheduled = false;
    emulator.add_listener("serial0-output-byte", (b) => {
      pending.push(b);
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(() => {
          scheduled = false;
          const chunk = dec.decode(new Uint8Array(pending), { stream: true });
          pending = [];
          term.write(chunk);
          if (!booted && /% \S*$/.test(chunk.replace(/\x1b\[[0-9;]*m/g, ""))) {
            booted = true;
            status("running · Debian 12 · i686 · 512 MB RAM · no internet", "on");
            const { cols, rows } = term;
            emulator.serial0_send(`stty cols ${cols} rows ${rows}\n`);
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
