// Terminal: a small zsh-like shell over the virtual filesystem.
// `boot` starts a real Linux kernel (see linux.js).
import { h, esc, fmtSize } from "../util.js";
import { HOME, CONFIDENTIAL, resolve, pathStr, kind, nodeAt } from "../vfs.js";
import { fetchText } from "./viewers.js";
import { webgpuHelp } from "../webgpu-help.js";

const T0 = performance.now();
const HOST = "workbench";
const LOGO = [
  ["c1", "        .--."],
  ["c1", "       |o_o |"],
  ["c1", "       |:_/ |"],
  ["c1", "      //   \\ \\"],
  ["c1", "     (|     | )"],
  ["c3", "    /'\\_   _/`\\"],
  ["c3", "    \\___)=(___/"],
];

export function launchTerminal(os, { cwd = HOME, run, focus = true, size, pos } = {}) {
  let cwdParts = [...cwd];
  const history = JSON.parse(sessionStorage.getItem("term.history") || "[]");
  let hIdx = history.length;
  let busy = false, failed = false;

  const out = h("div", { class: "t-out", role: "log", "aria-live": "polite" });
  const promptEl = h("span", { class: "t-prompt" });
  const input = h("input", { class: "t-in", spellcheck: "false", autocomplete: "off", autocapitalize: "off", "aria-label": "Command" });
  const line = h("div", { class: "t-line" }, promptEl, input);
  const term = h("div", { class: "term", onclick: (e) => { if (!getSelection().toString() && !e.target.closest("a,button")) input.focus(); } }, out, line);
  const win = os.wm.open({ title: `guest@${HOST}: ~`, icon: "terminal", app: "terminal", body: term, size, pos });

  const print = (htmlOrNode, cls = "") => {
    const el = typeof htmlOrNode === "string" ? h("div", { class: "t-row " + cls, html: htmlOrNode }) : htmlOrNode;
    out.append(el);
    term.scrollTop = term.scrollHeight;
    return el;
  };
  const text = (s, cls = "") => print(esc(s), cls);
  const err = (s) => { failed = true; return print(esc(s), "t-err"); };

  function prompt() {
    const p = pathStr(cwdParts);
    const node = nodeAt(os.fs, cwdParts);
    promptEl.innerHTML = `<span class="pc-path">${esc(p.split("/").pop() || "/")}</span> <span class="${failed ? "pc-bad" : "pc-ok"}">%</span>&nbsp;`;
    if (node) os.wm.setTitle(win, `guest@${HOST}: ${p}`);
  }
  const findProject = (parts) => {
    for (let i = parts.length; i > 0; i--) { const n = nodeAt(os.fs, parts.slice(0, i)); if (n?.meta?.project) return n.meta.project; }
    return null;
  };

  function echoCommand(cmd) {
    print(promptEl.innerHTML + `<span class="t-cmd">${esc(cmd)}</span>`, "t-echo");
  }

  // ── commands ──
  const C = {};
  const help = {
    help: "list commands", ls: "list files (-l long, -a all)", cd: "change directory", pwd: "print directory",
    cat: "print a file", tree: "show a folder tree", open: "open a file or folder in its app", fastfetch: "system info",
    projects: "list Andrei's projects", about: "about Andrei", contact: "how to reach Andrei",
    "git log": "latest commits of the project you're in", ask: "ask the AI assistant, e.g. ask what is LibrePLC32?",
    boot: "boot Debian 12 in your browser (real kernel, apt, nmap)", webgpu: "how to turn on WebGPU (for the AI) in this browser", doom: "play DOOM (shareware, with sound)", clear: "clear the screen", history: "command history",
    whoami: "", uname: "", date: "", uptime: "", echo: "", exit: "close this terminal",
  };
  C.help = () => {
    text("Commands:");
    for (const [k, v] of Object.entries(help)) if (v) print(`  <span class="t-k">${esc(k.padEnd(10))}</span> ${esc(v)}`);
    text("Keys: Tab completes, ↑/↓ history, Ctrl+L clears. Ctrl+Alt+T opens another terminal.", "t-dim");
  };
  C.clear = () => out.replaceChildren();
  C.pwd = () => text(pathStr(cwdParts, false));
  C.whoami = () => text("guest");
  C.hostname = () => text(HOST);
  C.uname = (a) => text(a.includes("-a") ? `Linux ${HOST} 6.8.12-web #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux (simulated; type boot for a real kernel)` : "Linux");
  C.date = () => text(new Date().toString());
  C.uptime = () => text(`up ${fmtDur(performance.now() - T0)}, 1 user, load average: 0.0${(Math.random() * 9) | 0}, 0.04, 0.01`);
  C.echo = (a) => text(a.join(" "));
  C.history = () => history.forEach((c, i) => text(`${String(i + 1).padStart(4)}  ${c}`));
  C.exit = () => os.wm.close(win);
  C.about = () => C.cat(["~/about-me.md"]);
  C.contact = () => os.profile.contact.forEach((c) =>
    print(`  <span class="t-k">${esc(c.label.padEnd(9))}</span> <a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.value)}</a>`));
  C.projects = () => {
    for (const p of os.data.projects) {
      print(`  <span class="t-dir">${esc(p.name)}</span>  <span class="t-dim">${esc(p.desc)}</span>`);
    }
    text("Open one with: cd ~/Desktop/<name>  or  open ~/Desktop/<name>", "t-dim");
  };
  C.sudo = async (a) => {
    text(`[sudo] password for guest: `);
    await new Promise((r) => setTimeout(r, 700));
    err("guest is not in the sudoers file. This incident will be reported.");
  };
  C.rm = (a) => (a.some((x) => x.startsWith("-") && x.includes("r")) && a.some((x) => x === "/" || x === "/*" || x === "~")
    ? err("rm: nice try. The filesystem is read-only (and in your browser).") : err("rm: read-only file system"));
  C.mkdir = C.touch = C.mv = C.cp = () => err("read-only file system");
  C.vim = C.nano = C.nvim = C.less = C.more = (a) => (a[0] ? C.open(a) : err("usage: vim <file>"));

  C.cd = (a) => {
    const target = a[0] ?? "~";
    const r = resolve(os.fs, target, cwdParts);
    const base = target.replace(/\/+$/, "").split("/").pop();
    if (!r) {
      const parent = resolve(os.fs, target.replace(/[^/]*\/?$/, "") || ".", cwdParts);
      if (base === CONFIDENTIAL || parent?.node?.children?.get(base)?.meta?.locked || target.includes(CONFIDENTIAL)) {
        return err(`cd: permission denied: ${target}`);
      }
      return err(`cd: no such file or directory: ${target}`);
    }
    if (r.node.meta.locked) return err(`cd: permission denied: ${target}`);
    if (r.node.type !== "dir") return err(`cd: not a directory: ${target}`);
    cwdParts = r.parts;
  };

  C.ls = (a) => {
    const flags = a.filter((x) => x.startsWith("-")).join("");
    const targets = a.filter((x) => !x.startsWith("-"));
    const long = flags.includes("l"), all = flags.includes("a");
    for (const t of targets.length ? targets : ["."]) {
      const r = resolve(os.fs, t, cwdParts);
      if (!r) {
        if (t.includes(CONFIDENTIAL)) { err(`ls: cannot open directory '${t}': Permission denied`); continue; }
        err(`ls: cannot access '${t}': No such file or directory`); continue;
      }
      if (r.node.meta.locked) { err(`ls: cannot open directory '${t}': Permission denied`); continue; }
      if (targets.length > 1) text(`${t}:`);
      const entries = r.node.type === "dir" ? [...r.node.children.values()] : [r.node];
      const base = r.node.type === "dir" ? r.parts : r.parts.slice(0, -1);
      entries.sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: "base" }));
      const shown = all ? entries : entries.filter((e) => !e.name.startsWith("."));
      if (long) {
        print(shown.map((e) => {
          const k = kind(e);
          const perm = k === "locked" ? "d---------" : e.type === "dir" ? "drwxr-xr-x" : "-rw-r--r--";
          const owner = k === "locked" ? "root   root  " : "andrei andrei";
          const size = e.type === "dir" ? "4.0K" : fmtSize(e.size);
          return `<span class="t-dim">${perm} ${owner} ${size.padStart(6)}</span>  ${colorName(e, base)}`;
        }).join("<br>"));
      } else {
        print(`<div class="t-ls">${shown.map((e) => `<span>${colorName(e, base)}</span>`).join("")}</div>`);
      }
    }
  };
  // data-open holds the absolute path, so a click opens the right thing whatever the cwd is by then
  const colorName = (e, base) => {
    const k = kind(e);
    const cls = k === "locked" ? "t-locked" : e.type === "dir" ? "t-dir" : k === "url" ? "t-link" : ["image", "model", "kicad"].includes(k) ? "t-media" : "";
    return `<span class="${cls}" data-open="${esc("/" + [...base, e.name].join("/"))}">${esc(e.name)}${e.type === "dir" ? "/" : ""}</span>`;
  };
  out.addEventListener("click", (e) => {
    const n = e.target.closest("[data-open]")?.dataset.open;
    const r = n && resolve(os.fs, n, cwdParts);
    if (r) os.openPath(r.parts);
  });

  C.tree = (a) => {
    const r = resolve(os.fs, a[0] || ".", cwdParts);
    if (r?.node.meta.locked) return err(`tree: ${a[0]}: Permission denied`);
    if (!r || r.node.type !== "dir") return err("tree: not a directory");
    const lines = [esc(a[0] || ".")];
    let dirs = 0, files = 0;
    const walk = (node, prefix, depth, parts) => {
      const kids = [...node.children.values()].sort((x, y) => (y.type === "dir") - (x.type === "dir") || x.name.localeCompare(y.name));
      kids.forEach((k, i) => {
        if (lines.length > 400) return;
        const last = i === kids.length - 1;
        lines.push(`${prefix}${last ? "└── " : "├── "}${colorName(k, parts)}`);
        if (k.type === "dir") { dirs++; if (!k.meta.locked && depth < 3) walk(k, prefix + (last ? "    " : "│   "), depth + 1, [...parts, k.name]); } else files++;
      });
    };
    walk(r.node, "", 1, r.parts);
    lines.push("", `${dirs} directories, ${files} files${lines.length > 400 ? " (truncated)" : ""}`);
    print(`<pre class="t-pre">${lines.join("\n")}</pre>`);
  };

  C.cat = async (a) => {
    if (!a.length) return err("usage: cat <file>");
    for (const t of a) {
      const r = resolve(os.fs, t, cwdParts);
      if (!r) { err(`cat: ${t}: ${t.includes(CONFIDENTIAL) ? "Permission denied" : "No such file or directory"}`); continue; }
      if (r.node.type === "dir") { err(`cat: ${t}: Is a directory`); continue; }
      const k = kind(r.node);
      if (["image", "model", "pdf", "binary"].includes(k) && r.node.meta.content == null) {
        err(`cat: ${t}: binary file. Try: open ${t}`); continue;
      }
      try {
        const body = await fetchText(r.node);
        print(`<pre class="t-pre">${esc(body.length > 60000 ? body.slice(0, 60000) + "\n… (truncated, use open)" : body)}</pre>`);
      } catch (e) { err(`cat: ${t}: ${e.message}`); }
    }
  };

  C.open = C["xdg-open"] = (a) => {
    const r = resolve(os.fs, a[0] || ".", cwdParts);
    if (!r) {
      if ((a[0] || "").includes(CONFIDENTIAL)) return os.openPath([...HOME, "Desktop", CONFIDENTIAL]);
      return err(`open: ${a[0]}: No such file or directory`);
    }
    os.openPath(r.parts);
  };

  C.git = async (a) => {
    const p = findProject(cwdParts);
    if (!p?.repo) return err("fatal: not a git repository (or any of the parent directories): .git");
    if (a[0] === "remote") return text(`origin  https://github.com/${p.repo}.git (fetch)`);
    if (a[0] === "status") return text(`On branch ${p.branch}\nYour branch is up to date with 'origin/${p.branch}'.\n\nnothing to commit, working tree clean`);
    if (a[0] !== "log") return err(`git: '${a[0] || ""}' is not supported here. Try: git log, git status, git remote`);
    const row = print('<span class="t-dim">fetching from github.com…</span>');
    try {
      const r = await fetch(`https://api.github.com/repos/${p.repo}/commits?per_page=12&sha=${encodeURIComponent(p.branch)}`);
      if (r.status === 403) throw new Error("GitHub API rate limit reached for your IP. Try again later.");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const commits = await r.json();
      row.innerHTML = commits.map((c) =>
        `<span class="t-sha"><a href="${esc(c.html_url)}" target="_blank" rel="noopener">${c.sha.slice(0, 7)}</a></span> ` +
        `${esc(c.commit.message.split("\n")[0])} <span class="t-dim">(${esc(c.commit.author?.date?.slice(0, 10) || "")})</span>`).join("<br>");
    } catch (e) { row.className = "t-row t-err"; row.textContent = "git log: " + e.message; }
  };

  C.ask = (a) => {
    if (!a.length) return err('usage: ask <question>   e.g. ask "what did Andrei do with the Kindle?"');
    os.openApp("assistant", { question: a.join(" ").replace(/^["']|["']$/g, "") });
  };
  C.webgpu = async () => {
    const g = webgpuHelp();
    const ok = !!(await navigator.gpu?.requestAdapter().catch(() => null));
    print(`<span class="t-k">${esc(g.title)}</span>` + (ok ? `  <span class="pc-ok">(already on: ${esc(await gpuName())})</span>` : ""));
    g.steps.forEach((st, i) => print(`  ${i + 1}. ${st.replace(/<(?!\/?(b|code)>)[^>]*>/g, "")}`));
    text(g.note, "t-dim");
  };
  C.doom = () => { text("Rip and tear. Opening DOOM in a new window…", "t-dim"); os.openApp("doom"); };
  C.boot = C.qemu = C.v86 = C.linux = () => { text("Booting Debian 12 in a new window (real kernel, real apt)…", "t-dim"); os.openApp("linux"); };
  C.apt = C["apt-get"] = () => { text("This shell is simulated. For real apt (nmap, gdb, tcpdump…), type boot to start Debian.", "t-dim"); };
  C.neofetch = C.fastfetch = async () => {
    const gpu = await gpuName();
    const user = `guest@${HOST}`;
    const info = [
      ["", `<span class="ff-k">guest</span>@<span class="ff-k">${HOST}</span>`],
      ["", "-".repeat(user.length)],
      ["OS", "Linux (in your browser) x86_64"],
      ["Host", esc(location.host || "localhost")],
      ["Kernel", "6.8.12-web (a real one: <span class=\"ff-k\">boot</span>)"],
      ["Uptime", fmtDur(performance.now() - T0)],
      ["Packages", `${os.data.projects.length} (projects), ${os.data.stats.public_repos_own} (public repos)`],
      ["Shell", "zsh-ish 1.0"],
      ["Resolution", `${screen.width}x${screen.height}`],
      ["DE", "Cinnamon-style (web)"],
      ["WM", "Muffin-style"],
      ["Terminal", "web-terminal"],
      ["CPU", `${navigator.hardwareConcurrency || "?"} threads`],
      ["GPU", esc(gpu)],
      ["Memory", navigator.deviceMemory ? `≥ ${navigator.deviceMemory} GiB` : "hidden by your browser"],
    ];
    const pal = ["#000000", "#aa0000", "#00aa00", "#aa5500", "#0000aa", "#aa00aa", "#00aaaa", "#aaaaaa",
      "#555555", "#ff5555", "#55ff55", "#ffff55", "#5555ff", "#ff55ff", "#55ffff", "#ffffff"];
    const row = (cs) => `<div>${cs.map((c) => `<span style="background:${c}">   </span>`).join("")}</div>`;
    const logo = LOGO.map(([c, l]) => `<span class="ff-${c}">${esc(l)}</span>`).join("\n");
    print(`<div class="ff"><pre class="ff-logo">${logo}</pre><div class="ff-info">${info
      .map(([k, v]) => (k ? `<div><span class="ff-k">${k}</span>: ${v}</div>` : `<div>${v}</div>`)).join("")}<div class="ff-colors">${row(pal.slice(0, 8))}${row(pal.slice(8))}</div></div></div>`);
  };

  // ── input handling ──
  async function exec(cmdline) {
    const cmd = cmdline.trim();
    echoCommand(cmdline);
    if (!cmd) return;
    history.push(cmd);
    sessionStorage.setItem("term.history", JSON.stringify(history.slice(-200)));
    hIdx = history.length;
    for (const part of cmd.split(/\s*(?:&&|;)\s*/)) {
      const args = (part.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((x) => x.replace(/^(["'])(.*)\1$/, "$2"));
      const [name, ...rest] = args;
      if (!name) continue;
      const fn = C[name];
      failed = false;
      if (!fn) { failed = true; err(`zsh: command not found: ${name}`); if (name.length > 2) text("Type help for the list of commands, or ask the assistant.", "t-dim"); continue; }
      busy = true;
      try { await fn(rest); } catch (e) { failed = true; err(String(e.message || e)); }
      busy = false;
    }
    prompt();
  }

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { const v = input.value; input.value = ""; if (!busy) exec(v); }
    else if (e.key === "ArrowUp") { e.preventDefault(); if (hIdx > 0) input.value = history[--hIdx]; }
    else if (e.key === "ArrowDown") { e.preventDefault(); hIdx = Math.min(history.length, hIdx + 1); input.value = history[hIdx] || ""; }
    else if (e.key === "Tab") { e.preventDefault(); complete(); }
    else if (e.key === "l" && e.ctrlKey) { e.preventDefault(); C.clear(); }
    else if (e.key === "c" && e.ctrlKey && !getSelection().toString()) { echoCommand(input.value + "^C"); input.value = ""; }
  });

  function complete() {
    const v = input.value;
    const words = v.split(/\s+/);
    const last = words[words.length - 1];
    let options;
    if (words.length === 1) {
      options = Object.keys(C).filter((c) => c.startsWith(last));
    } else {
      const slash = last.lastIndexOf("/");
      const dirPart = slash >= 0 ? last.slice(0, slash + 1) : "";
      const base = slash >= 0 ? last.slice(slash + 1) : last;
      const r = resolve(os.fs, dirPart || ".", cwdParts);
      if (!r || r.node.type !== "dir") return;
      options = [...r.node.children.values()].filter((n) => n.name.toLowerCase().startsWith(base.toLowerCase()))
        .map((n) => dirPart + n.name + (n.type === "dir" && !n.meta.locked ? "/" : ""));
    }
    if (options.length === 1) { words[words.length - 1] = options[0] + (words.length === 1 ? " " : ""); input.value = words.join(" "); }
    else if (options.length > 1) {
      const common = options.reduce((a, b) => { let i = 0; while (i < a.length && a[i].toLowerCase() === b[i]?.toLowerCase()) i++; return a.slice(0, i); });
      if (common.length > last.length) { words[words.length - 1] = common; input.value = words.join(" "); }
      else { echoCommand(v); print(`<div class="t-ls">${options.map((o) => `<span>${esc(o.split("/").filter(Boolean).pop() || o)}</span>`).join("")}</div>`); }
    }
  }

  prompt();
  if (focus) setTimeout(() => input.focus(), 30);
  (async () => {
    if (run) for (const c of [].concat(run)) await exec(c);
    else text("Type help to see what's here.", "t-dim");
  })();
  win.focusInput = () => input.focus();
  return win;
}

function fmtDur(ms) {
  const s = Math.floor(ms / 1000), m = Math.floor(s / 60);
  return m ? `${m} min${m > 1 ? "s" : ""}, ${s % 60} secs` : `${s} secs`;
}

let gpuCache;
async function gpuName() {
  if (gpuCache) return gpuCache;
  try {
    const ad = await navigator.gpu?.requestAdapter();
    const i = ad?.info || (await ad?.requestAdapterInfo?.());
    gpuCache = i ? [i.vendor, i.architecture, i.description].filter(Boolean).join(" ") || "WebGPU adapter" : "no WebGPU";
  } catch { gpuCache = "no WebGPU"; }
  return gpuCache;
}
