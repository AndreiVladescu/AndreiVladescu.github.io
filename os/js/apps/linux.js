// Real Linux: Debian 12 (i386, kernel 6.1) on an emulated x86 PC (v86), wired to
// xterm.js through the serial console. The root filesystem is 9p: each file is
// fetched (zstd-compressed) only when the guest first reads it, so booting
// downloads ~25 MB and `apt install gdb` a few MB more. apt uses a local
// repository inside the image. The VM has no network unless the visitor runs
// webvm-relay (tools/webvm-relay) on their computer: then an emulated NE2000 card
// sends Ethernet frames over a WebSocket to it, and it NATs them through the host.
import { h, loadCss } from "../util.js";

const V = new URL("../../vendor/", import.meta.url).href;
const VM = new URL("../../vm/debian/", import.meta.url).href;
let running = null;
const RELAY_KEY = "vm.relay";
const REL = "https://github.com/AndreiVladescu/AndreiVladescu.github.io/releases/latest/download/";
const SRC = "https://github.com/AndreiVladescu/AndreiVladescu.github.io/tree/main/tools/webvm-relay";
export const setRelay = (url) => (url ? localStorage.setItem(RELAY_KEY, url) : localStorage.removeItem(RELAY_KEY));
const DEFAULT_RELAY = "ws://127.0.0.1:8086/webvm";
// (relays before v2 used a random token as the path)
const MEM_KEY = "vm.mem", MEM_SIZES = [256, 512, 1024, 2048];
const memMB = () => { const m = +localStorage.getItem(MEM_KEY); return MEM_SIZES.includes(m) ? m : 512; };
const getRelay = () => (localStorage.getItem(RELAY_KEY) || "").replace(/\/[0-9a-f]{24}$/, "/webvm");

/** Is a relay listening at this URL? (a quick WebSocket open/close) */
function probe(url, ms = 2500) {
  return new Promise((res) => {
    let ws;
    try { ws = new WebSocket(url + (url.includes("?") ? "&" : "?") + "probe"); } catch { return res(false); }
    const done = (ok) => { clearTimeout(t); ws.onopen = ws.onerror = null; try { ws.close(); } catch {} res(ok); };
    const t = setTimeout(() => done(false), ms);
    ws.onopen = () => done(true);
    ws.onerror = () => done(false);
  });
}

function networkDialog(os, restart) {
  const input = h("input", { class: "vmn-url", value: getRelay() || DEFAULT_RELAY, placeholder: DEFAULT_RELAY, spellcheck: "false", "aria-label": "Relay URL" });
  const msg = h("p", { class: "vmn-msg", role: "status" });
  const dl = (label, file) => h("a", { class: "btn", href: REL + file, rel: "noopener" }, label);
  const body = h("div", { class: "vmn md" },
    h("h2", {}, "Network for the VM"),
    h("p", {}, "A web page can't open raw network connections, so the VM is offline by default. ",
      h("b", {}, "webvm-relay"), " gives it a network through this computer: a single program, no install, no admin rights. " +
      "The VM's network card sends its Ethernet frames to the relay over a WebSocket; the relay runs a user-space TCP/IP stack " +
      "and opens the real connections from this computer (NAT). The VM sees whatever this computer can reach: your LAN, the internet."),
    h("ol", {},
      h("li", {}, "Download it for this computer:", h("div", { class: "vmn-dl" },
        dl("Windows", "webvm-relay-windows-amd64.exe"), dl("macOS (Apple silicon)", "webvm-relay-darwin-arm64"), dl("macOS (Intel)", "webvm-relay-darwin-amd64"),
        dl("Linux x64", "webvm-relay-linux-amd64"), dl("Linux ARM64", "webvm-relay-linux-arm64"))),
      h("li", {}, "Run it (on macOS/Linux: ", h("code", {}, "chmod +x"), " first). It opens this page already connected, or press Connect below."),
      h("li", {}, "Then, in the VM: ", h("code", {}, "ping 9.9.9.9"), ", ", h("code", {}, "curl https://example.com"), ", ", h("code", {}, "apt update && apt install w3m"),
        ". Or scan your network: ", h("code", {}, "nmap -Pn -sS 192.168.1.0/24"), ".")),
    h("div", { class: "vmn-row" }, input),
    h("div", { class: "vmn-row" },
      h("button", { class: "btn primary", onclick: async () => {
        const url = input.value.trim();
        if (!/^wss?:\/\//.test(url)) { msg.textContent = "That doesn't look like a relay URL (ws://…)."; return; }
        msg.textContent = "Checking the relay…";
        if (!(await probe(url))) { msg.textContent = "No relay answers there. Is webvm-relay running? (Your browser may also ask to allow access to devices on your local network: allow it.)"; return; }
        setRelay(url); os.wm.close(dlg); restart();
      } }, "Connect (restarts the VM)"),
      getRelay() ? h("button", { class: "btn", onclick: () => { setRelay(""); os.wm.close(dlg); restart(); } }, "Turn the network off") : null),
    msg,
    h("p", { class: "vmn-note" }, "The relay listens on this computer only (localhost) and refuses connections from other websites. Windows may warn that the program isn't signed. ",
      h("a", { href: SRC, target: "_blank", rel: "noopener" }, "Source code"), ". Only scan networks you own or are allowed to test."));
  const dlg = os.wm.open({ title: "VM network", icon: "wifi", app: "info", dialog: true, body, size: { w: 600, h: 560 } });
  setTimeout(() => input.focus(), 50);
  return dlg;
}

/**
 * Links the VM's second serial port (/dev/ttyS1) to a USB serial adapter (CH340, CP210x,
 * FTDI, CDC) through Web Serial (Chrome, Edge). Bytes go both ways; when Linux changes
 * the port's speed (minicom -b 9600, stty), the adapter is reopened at that speed.
 */
function serialBridge(os, getEmulator, btn) {
  let port = null, reader = null, writer = null, reading = null, baud = 0, out = [], flushT = 0, poll = 0, busy = false, stopping = false, dead = false;
  // opening, closing and reopening at a new speed run one at a time
  let chain = Promise.resolve();
  const queue = (fn) => (chain = chain.then(fn, fn));
  const ac = new AbortController();
  const label = () => { btn.textContent = port ? `ttyS1 ⇄ USB ${baud} ✕` : "Serial…"; btn.classList.toggle("on", !!port); };
  const guestBaud = () => {
    const d = getEmulator()?.v86?.cpu?.devices?.uart1?.baud_rate;
    return d > 0 ? Math.round(115200 / d) : 0;
  };
  async function open(p, b) {
    await p.open({ baudRate: b, bufferSize: 65536 });
    if (port !== p) { try { await p.close(); } catch {} return; } // unlinked while opening
    baud = b;
    writer = p.writable.getWriter();
    label();
    reading = (async () => {
      // a break, framing, parity or overrun error ends one reader; the port then offers a new one
      while (!stopping && port === p && p.readable) {
        reader = p.readable.getReader();
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value?.length) getEmulator()?.serial_send_bytes(1, value);
          }
        } catch {} finally { try { reader.releaseLock(); } catch {} reader = null; }
      }
    })();
  }
  async function shut(p) {
    stopping = true;
    try { await reader?.cancel(); } catch {}
    await reading;
    try { writer?.releaseLock(); } catch {}
    writer = null; reading = null;
    try { await p.close(); } catch {}
    stopping = false;
  }
  async function connect() {
    if (!("serial" in navigator)) {
      os.notify("Serial needs Chrome or Edge", "This browser has no Web Serial, so the VM can't reach a USB serial adapter.", "info", 7000);
      return;
    }
    let p;
    try { p = await navigator.serial.requestPort(); } catch { return; } // cancelled
    if (dead || port) return; // the window closed while the chooser was open
    port = p;
    await queue(async () => {
      try { await open(p, guestBaud() || 115200); } catch (e) {
        if (port === p) { port = null; label(); os.notify("Couldn't open the port", e.message + " (is another program using it?)", "info", 7000); }
      }
    });
    if (port !== p) return;
    os.notify("USB serial linked", `/dev/ttyS1 in the VM is now this adapter. Try:  minicom  or  picocom -b ${baud} /dev/ttyS1`, "terminal", 7000);
    poll = setInterval(() => { // follow speed changes made inside Linux
      const g = guestBaud();
      if (!port || busy || !g || g === baud) return;
      busy = true;
      queue(async () => {
        const q = port;
        if (q) { await shut(q); if (port === q) { try { await open(q, g); } catch { disconnect(); } } }
        busy = false;
      });
    }, 500);
  }
  function disconnect() {
    clearInterval(poll); poll = 0;
    const p = port;
    port = null;
    label();
    return queue(() => (p ? shut(p) : undefined));
  }
  function fromGuest(b) {
    if (!writer || busy) return;
    out.push(b);
    if (!flushT) flushT = setTimeout(() => {
      const chunk = Uint8Array.from(out);
      out = []; flushT = 0;
      writer?.write(chunk).catch(() => {});
    }, 3);
  }
  navigator.serial?.addEventListener("disconnect", (e) => {
    if (e.target === port) { disconnect(); os.notify("USB serial unplugged", "/dev/ttyS1 is no longer linked.", "info"); }
  }, { signal: ac.signal });
  btn.onclick = () => (port ? disconnect() : connect());
  label();
  // the window closed: let go of the port and of everything that refers to the emulator
  const dispose = () => { dead = true; ac.abort(); clearTimeout(flushT); return disconnect(); };
  return { fromGuest, disconnect, dispose };
}

export async function launchLinux(os) {
  if (running) { os.wm.focus(running); return running; }
  loadCss(V + "xterm/xterm.css");
  const box = h("div", { class: "lx-term" });
  const restart = () => { if (running) os.wm.close(running); setTimeout(() => launchLinux(os), 300); };
  const bar = h("div", { class: "lx-bar" }, h("span", { class: "lx-dot" }), h("span", { class: "lx-status" }, "starting…"),
    h("button", { class: "lx-net", title: "Give the VM a network through this computer", onclick: () => networkDialog(os, restart) }, "Network…"),
    h("select", { class: "lx-net lx-mem", title: "Memory for the VM (restarts it). v86 emulates one CPU core.", "aria-label": "VM memory",
      onchange: (e) => { localStorage.setItem(MEM_KEY, e.target.value); restart(); } },
      ...MEM_SIZES.map((m) => h("option", { value: m, selected: m === memMB() || null }, m >= 1024 ? `${m / 1024} GB RAM` : `${m} MB RAM`))),
    h("button", { class: "lx-net lx-ser", title: "Link /dev/ttyS1 in the VM to a USB serial adapter (Web Serial: Chrome, Edge)" }, "Serial…"));
  const body = h("div", { class: "linux" }, bar, box);
  let emulator = null, term = null, fit = null, booted = false, closed = false;
  // The guest's shell re-reads its size from /etc/webvm-size at each prompt (webvm-size.sh
  // below). The file is rewritten in place: create_file would add a second file of that
  // name, and the guest would keep reading the one it had already looked up.
  const tellSize = async () => {
    const fs9p = emulator?.fs9p;
    if (!fs9p || !term) return;
    const data = new TextEncoder().encode(`${term.rows} ${term.cols}\n`);
    try {
      const id = fs9p.SearchPath("/etc/webvm-size").id;
      if (id === -1) await emulator.create_file("/etc/webvm-size", data);
      else { await fs9p.ChangeSize(id, data.length); await fs9p.Write(id, 0, data.length, data); }
    } catch (e) { console.warn(e); }
  };
  const serial = serialBridge(os, () => emulator, bar.querySelector(".lx-ser"));
  const win = os.wm.open({
    title: "root@workbench: ~ (Debian 12 on v86)", icon: "linux", app: "linux", body,
    onClose: () => { closed = true; running = null; serial.dispose(); try { emulator?.destroy(); } catch {} term?.dispose(); },
    onResize: () => { try { fit?.fit(); } catch {} tellSize(); },
  });
  running = win;
  const status = (t, cls = "") => { bar.querySelector(".lx-status").textContent = t; bar.className = "lx-bar " + cls; };
  let relay = getRelay();
  if (relay) {
    status("looking for the relay…", "boot");
    if (!(await probe(relay))) {
      os.notify("Relay not reachable", `Nothing answered at ${relay}, so the VM starts offline. Run webvm-relay (v2 or newer), then Network… → Connect.`, "wifi", 9000);
      relay = "";
    }
  }
  if (closed) return win; // closed while looking for the relay
  const netLabel = relay ? "network via webvm-relay" : "no network";

  try {
    const [{ Terminal }, { FitAddon }, { V86 }] = await Promise.all([
      import(V + "xterm/xterm.mjs"), import(V + "xterm/addon-fit.mjs"), import(V + "v86/libv86.mjs"),
    ]);
    if (closed) return win; // closed while the emulator was loading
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
    emulator = new V86({
      wasm_path: V + "v86/v86.wasm",
      bios: { url: V + "v86/seabios.bin" },
      vga_bios: { url: V + "v86/vgabios.bin" },
      bzimage_initrd_from_filesystem: true,
      cmdline: "rw root=host9p init=/usr/sbin/webvm-init console=ttyS0 loglevel=6 tsc=reliable mitigations=off random.trust_cpu=on" + (relay ? " webvm.net=relay" : ""),
      filesystem: { basefs: { url: VM + "debian-fs.json" }, baseurl: VM + "flat/" },
      memory_size: memMB() * 1024 * 1024,
      net_device: relay ? { type: "ne2k", relay_url: relay } : undefined,
      vga_memory_size: 2 * 1024 * 1024,
      autostart: true,
      disable_keyboard: true,
      disable_mouse: true,
      disable_speaker: true,
      uart1: true, // /dev/ttyS1: the USB serial adapter, when linked
    });
    emulator.add_listener("serial1-output-byte", serial.fromGuest);

    emulator.add_listener("download-progress", (e) => {
      if (!booted) status(`loading ${e.file_name?.includes("fs.json") ? "file list" : "files"}…`, "boot");
    });
    emulator.add_listener("emulator-ready", async () => {
      status("booting…", "boot");
      // v86 gives new symlinks size 0, but lstat must report the target's length:
      // dpkg's update-alternatives checks it (and fails with EINVAL otherwise)
      const fs9p = emulator.fs9p;
      if (fs9p?.CreateSymlink && !fs9p.CreateSymlink.sized) {
        const orig = fs9p.CreateSymlink;
        fs9p.CreateSymlink = function (name, parent, target) {
          const id = orig.call(this, name, parent, target);
          const ino = this.inodes[id];
          if (ino && ino.symlink === target) ino.size = new TextEncoder().encode(target).length;
          return id;
        };
        fs9p.CreateSymlink.sized = true;
      }
      const enc = new TextEncoder();
      const files = {
        "README.txt": `Hi! This is Debian 12 running in your browser (v86 emulates the PC).\n\n` +
          `Try:  uname -a   xxd /bin/ls | head   file /usr/bin/*sh   nmap target.lab   apt install gdb\n` +
          `The rest of the site (projects, AI assistant) lives on the desktop behind this window.\n`,
        "about-andrei.md": os.fs.children.get("home").children.get("andrei").children.get("about-me.md").meta.content,
        "projects.txt": os.data.projects.map((p) => `${p.name}\n    ${p.desc}\n    ${p.repo ? "https://github.com/" + p.repo : ""}`).join("\n\n") + "\n",
      };
      // the window's size, for the shell: stty at each prompt when it changed (nano, htop, vim then fit)
      try {
        await emulator.create_file("/etc/profile.d/webvm-size.sh", enc.encode(
          // iflag=direct: the root is mounted with loose caching, which would keep the first size
          'webvm_size() { local r c; read -r r c < <(dd if=/etc/webvm-size iflag=direct bs=64 count=1 2>/dev/null) || return 0; [ -n "$c" ] && [ "$r $c" != "$WEBVM_RC" ] || return 0; stty rows "$r" cols "$c" 2>/dev/null; WEBVM_RC="$r $c"; }\n' +
          'case "$PROMPT_COMMAND" in *webvm_size*) ;; *) PROMPT_COMMAND="webvm_size${PROMPT_COMMAND:+; $PROMPT_COMMAND}" ;; esac\n'));
      } catch (e) { console.warn(e); }
      await tellSize(); // before the shell first looks for it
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
            status(`running · Debian 12 · i686, 1 core · ${netLabel}`, "on");
            const { cols, rows } = term;
            // fit the guest's terminal to the window, then erase the echoed command line
            emulator.serial0_send(`stty cols ${cols} rows ${rows}; printf '\\033[1A\\033[2K'\n`);
            tellSize();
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
