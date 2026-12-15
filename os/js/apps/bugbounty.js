// BUG BOUNTY: an original arcade shoot-'em-up. A soldering-iron probe flies over a circuit
// board and clears out swarms of software bugs, glitches and malware with five switchable
// weapons; every fourth wave is a boss (firmware worm, botnet hive, corrupted-memory blob,
// stack-overflow tower). Everything is drawn on one canvas
// and every sound is synthesised with WebAudio: no images, samples, libraries or requests.
import { h } from "../util.js";

const ID = "bugbounty";
const HI_KEY = `game.${ID}.hi`, MUTE_KEY = `game.${ID}.mute`, DEBUG_KEY = `game.${ID}.debug`;
const TAU = Math.PI * 2, BASE_H = 640, MIN_W = 420, MAX_W = 1000;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return Math.abs(d); }
function turnToward(a, want, max) {
  let d = (want - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return a + clamp(d, -max, max);
}

const TYPES = {
  bug: { hp: 1, r: 13, pts: 50, col: "#7bd88f" },
  glitch: { hp: 2, r: 13, pts: 80, col: "#e07be0" },
  virus: { hp: 3, r: 14, pts: 120, col: "#ff7a66" },
  ransom: { hp: 7, r: 16, pts: 250, col: "#e5c07b" },
  spark: { hp: 1, r: 9, pts: 70, col: "#ffe066" },      // kamikaze: homes in and accelerates
  fork: { hp: 3, r: 17, pts: 100, col: "#b8e04a" },      // fork bomb: splits in two, twice
  firewall: { hp: 4, r: 15, pts: 180, col: "#ff9048" },  // a rotating plate deflects shots
  rootkit: { hp: 3, r: 14, pts: 150, col: "#9aa6c8" },   // cloaked unless close, hit or firing
  trojan: { hp: 4, r: 15, pts: 200, col: "#5fd0c0" },    // sweeps across laying mines
  drone: { hp: 1, r: 9, pts: 30, col: "#ffb347" },       // launched by the botnet hive
};
// Who may sit in the top, middle and bottom of a formation: [type, first wave, weight].
const BANDS = {
  top: [["virus", 3, 3], ["ransom", 6, 1.2], ["firewall", 6, 1.6], ["rootkit", 7, 1.6], ["trojan", 9, 1]],
  mid: [["bug", 1, 2], ["glitch", 2, 3], ["spark", 3, 1.2], ["fork", 5, 1], ["rootkit", 7, 0.8], ["virus", 7, 1]],
  low: [["bug", 1, 3], ["spark", 3, 1.3], ["glitch", 5, 1], ["fork", 8, 0.6]],
};
const CAPS = { ransom: 3, firewall: 4, trojan: 2, fork: 4, rootkit: 5 };
const WEAPONS = [
  { name: "IRON", col: "#ffd9a0" },   // solder shots
  { name: "LASER", col: "#7fe8ff" },  // continuous beam
  { name: "PROBE", col: "#9be7a0" },  // homing darts
  { name: "ARC", col: "#c9a6ff" },    // chain lightning, short range
  { name: "PULSE", col: "#ff9ad0" },  // wide wave that passes through
];
const BOSSES = ["worm", "hive", "blob", "tower"];
const BOSS_INFO = { worm: ["WORM.BIN  firmware worm", 230, 24], hive: ["BOTNET  drone hive", 250, 46],
  blob: ["KERNEL PANIC  corrupted memory", 270, 50], tower: ["STACK OVERFLOW  buffer tower", 300, 26] };
const FH = 24, FW = 108; // a stack frame of the tower boss
const FRAMES = ["main()", "ret 0x4141", "buf[64]", "saved fp", "canary", "argv[1]", "strcpy()", "gets()", "0xdeadbeef", "nop nop nop", "%n%n%n", "alloca()"];
const PICKUPS = {
  chip: { label: "WEAPON UP", hint: "chip: weapon +1", col: "#9be7c4", w: 30 },
  coil: { label: "SPREAD SHOT", hint: "coil: spread", col: "#e0a070", w: 20 },
  xtal: { label: "OVERCLOCK", hint: "crystal: rapid", col: "#c9d4e0", w: 20 },
  cap: { label: "SHIELD", hint: "capacitor: shield", col: "#6fb8ec", w: 22 },
  fuse: { label: "EXTRA LIFE", hint: "fuse: 1-up", col: "#f0e68c", w: 4 },
  mod: { label: "", hint: "module: new weapon", col: "#7fe8ff", w: 0 },
};
const FLAVOUR = ["null pointers", "off-by-one errors", "race conditions", "stack smashers", "bit flips", "heap sprays",
  "dangling pointers", "integer overflows", "fault injectors", "side channels", "use-after-frees", "format strings"];
const HEX = "DEADBEEFC0FFEE0BADF00D8BADCAFE";

let running = null;

export function launchBugBounty(os) {
  if (running) { os.wm.focus(running); return running; }

  const canvas = h("canvas", { tabindex: "0", "aria-label": "Bug Bounty game. Arrows or WASD move, Space fires, P pauses.",
    style: "position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none;cursor:crosshair" });
  const muteBtn = h("button", { type: "button", tabindex: "-1",
    style: "position:absolute;top:6px;right:6px;z-index:1;padding:2px 7px;border:1px solid rgba(255,255,255,.22);border-radius:4px;" +
      "background:rgba(10,18,16,.7);color:var(--fg,#e4e4e4);font:11px var(--mono,monospace);cursor:pointer;opacity:.85" });
  const wpnBtn = h("button", { type: "button", tabindex: "-1", "aria-label": "Next weapon", title: "Next weapon",
    style: "position:absolute;right:8px;bottom:64px;z-index:1;width:54px;height:54px;border:1px solid rgba(255,255,255,.3);border-radius:50%;display:none;" +
      "background:rgba(10,18,16,.72);color:var(--fg,#e4e4e4);font:bold 10px var(--mono,monospace);touch-action:none" }, "IRON");
  const body = h("div", { class: "bugbounty", style: "flex:1;position:relative;min-height:0;background:#08110f;overflow:hidden;user-select:none" }, canvas, muteBtn, wpnBtn);
  const ctx = canvas.getContext("2d");

  let closed = false, raf = 0, last = 0;
  let W = 480, H = BASE_H, scale = 1, dpr = 1, ox = 0;
  let accent = "#c5a07c", mono = "monospace";
  let hi = +(localStorage.getItem(HI_KEY) || 0) || 0;
  let muted = localStorage.getItem(MUTE_KEY) === "1";
  let debug = {};
  try { debug = JSON.parse(sessionStorage.getItem(DEBUG_KEY) || "{}") || {}; } catch { debug = {}; }

  // ─────────────────────────── audio ───────────────────────────
  let ac = null, master = null, sfxBus = null, musBus = null, noiseBuf = null, musNext = 0, musStep = 0, lastShot = 0, lastHit = 0, hum = null, humOn = false;
  function audio() {
    if (ac || closed) return ac;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = muted ? 0 : 0.55; master.connect(ac.destination);
      sfxBus = ac.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
      musBus = ac.createGain(); musBus.gain.value = 0.55; musBus.connect(master);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch { ac = null; }
    return ac;
  }
  function tone(type, f0, f1, dur, vol, at = 0, bus = sfxBus, abs = false) {
    if (!ac || muted) return;
    const t = abs ? at : ac.currentTime + at;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.03);
  }
  function noise(dur, vol, f0, f1, at = 0, bus = sfxBus, abs = false, kind = "lowpass") {
    if (!ac || muted) return;
    const t = abs ? at : ac.currentTime + at;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = kind;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(bus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
  }
  const sfx = {
    shoot() { if (!ac || ac.currentTime - lastShot < 0.07) return; lastShot = ac.currentTime; tone("square", 880, 330, 0.07, 0.035); },
    hit() { if (!ac || ac.currentTime - lastHit < 0.045) return; lastHit = ac.currentTime; tone("square", 240, 120, 0.05, 0.05); },
    block() { if (!ac || ac.currentTime - lastHit < 0.06) return; lastHit = ac.currentTime; tone("triangle", 1900, 1500, 0.05, 0.06); },
    probe() { noise(0.22, 0.09, 900, 5000, 0, sfxBus, false, "bandpass"); tone("triangle", 300, 760, 0.16, 0.05); },
    arc() { noise(0.07, 0.11, 7000, 3000, 0, sfxBus, false, "highpass"); tone("square", 1300, 240, 0.06, 0.035); },
    pulse() { tone("sine", 330, 62, 0.3, 0.2); noise(0.18, 0.07, 700, 120); },
    swap() { tone("square", 660, 660, 0.04, 0.06); tone("square", 990, 990, 0.05, 0.06, 0.05); },
    unlock() { [0, 7, 12, 19].forEach((s, i) => tone("square", mtof(64 + s), mtof(64 + s), 0.12, 0.07, i * 0.07)); },
    mine() { tone("square", 1040, 1040, 0.05, 0.05); },
    boom(big) { noise(big ? 0.7 : 0.28, big ? 0.4 : 0.2, big ? 1800 : 2600, 90); tone("sine", big ? 140 : 200, 40, big ? 0.5 : 0.2, big ? 0.3 : 0.12); },
    pickup() { [0, 4, 7, 12].forEach((s, i) => tone("triangle", mtof(72 + s), mtof(72 + s), 0.1, 0.11, i * 0.055)); },
    hurt() { noise(0.6, 0.4, 3000, 60); tone("sawtooth", 320, 50, 0.55, 0.18); },
    shield() { tone("sine", 900, 200, 0.25, 0.16); noise(0.15, 0.12, 5000, 800); },
    dive() { tone("sawtooth", 520, 260, 0.16, 0.03); },
    warn() { for (let i = 0; i < 4; i++) { tone("square", 330, 330, 0.16, 0.09, i * 0.36); tone("square", 247, 247, 0.16, 0.09, i * 0.36 + 0.18); } },
    phase() { tone("sawtooth", 110, 440, 0.4, 0.14); noise(0.4, 0.15, 400, 4000); },
    wave() { [0, 7, 12].forEach((s, i) => tone("triangle", mtof(64 + s), mtof(64 + s), 0.16, 0.09, i * 0.09)); },
    over() { [12, 8, 5, 0].forEach((s, i) => tone("triangle", mtof(57 + s), mtof(57 + s), 0.3, 0.13, i * 0.22)); },
    start() { [0, 5, 7, 12].forEach((s, i) => tone("square", mtof(69 + s), mtof(69 + s), 0.09, 0.06, i * 0.07)); },
  };
  // The laser's hum: two oscillators that stay running, with the gain opened while the beam is on.
  function setHum(on) {
    if (!ac || on === humOn) return;
    humOn = on;
    if (on && !hum) {
      const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.type = "sawtooth"; o.frequency.value = 196; o2.type = "square"; o2.frequency.value = 591; f.type = "lowpass"; f.frequency.value = 2400; g.gain.value = 0;
      o.connect(f); o2.connect(f); f.connect(g).connect(sfxBus); o.start(); o2.start(); hum = g;
    }
    hum?.gain.setTargetAtTime(on ? 0.05 : 0, ac.currentTime, 0.02);
  }
  // Music: a 4-bar loop of bass, arpeggio, kick and hat, scheduled a little ahead of the clock.
  const PROG = [[45, [0, 3, 7]], [45, [0, 3, 7]], [41, [0, 4, 7]], [43, [0, 4, 7]]];
  const PROG_BOSS = [[45, [0, 3, 7]], [46, [0, 4, 7]], [45, [0, 3, 7]], [48, [0, 3, 6]]];
  const ARP = [0, 1, 2, 3, 2, 1, 0, -1, 0, 2, 4, 2, 3, 1, 2, -1];
  function music() {
    if (!ac || state !== "play" || ac.state !== "running") return;
    const boss = !!G.boss, stepDur = 60 / (boss ? 140 : 124) / 4;
    if (musNext < ac.currentTime) musNext = ac.currentTime + 0.05;
    while (musNext < ac.currentTime + 0.2) {
      const s = musStep % 16, [root, chord] = (boss ? PROG_BOSS : PROG)[Math.floor(musStep / 16) % 4], t = musNext;
      if (s % 2 === 0) tone("sawtooth", mtof(root - 12 + (s % 8 === 6 ? 12 : 0)), mtof(root - 12 + (s % 8 === 6 ? 12 : 0)), stepDur * 1.7, 0.13, t, musBus, true);
      const a = ARP[s];
      if (a >= 0) { const f = mtof(root + 24 + chord[a % 3] + 12 * Math.floor(a / 3)); tone("square", f, f, stepDur * 0.9, 0.04, t, musBus, true); }
      if (s % 4 === 0) tone("sine", 130, 40, 0.14, 0.3, t, musBus, true);
      if (s % 4 === 2 || (boss && s % 2 === 1)) noise(0.04, 0.07, 9000, 6000, t, musBus, true, "highpass");
      musNext += stepDur; musStep++;
    }
  }
  function setMuted(m) {
    muted = m;
    try { localStorage.setItem(MUTE_KEY, m ? "1" : "0"); } catch { /* private mode */ }
    if (master) master.gain.value = m ? 0 : 0.55;
    muteBtn.textContent = m ? "sound: off" : "sound: on";
    muteBtn.title = m ? "Turn sound on (M)" : "Mute (M)";
    muteBtn.setAttribute("aria-pressed", String(m));
  }

  // ─────────────────────────── state ───────────────────────────
  let state = "title"; // title | play | pause | over
  let T = 0;           // animation clock, also runs on the title screen
  const keys = new Set();
  const ptr = { mode: "keys", tx: null, ty: null, fire: false, id: null, sx: 0, sy: 0, px: 0, py: 0 };
  let G = newGame();
  let nextId = 1;

  function newGame() {
    return {
      score: 0, lives: 3, wave: 0, wst: "intro", wt: 0, time: 0, shake: 0, flash: 0, newHi: false, overT: 0,
      chain: 0, chainT: 0, diveCd: 3, fireCd: 2, fcy: 78, fw: 300, dropPity: 0, sinceMod: 2, boss: null, bp: [], banner: null, beam: null,
      // w: the weapon in hand; wl: each weapon's level, 0 = not found yet
      P: { x: W / 2, y: H - 70, w: 0, wl: [1, 0, 0, 0, 0], spread: 0, rapid: 0, shield: false, inv: 2, dead: 0, cd: 0, tilt: 0 },
      shots: [], ebul: [], foes: [], picks: [], parts: [], texts: [], mines: [], bolts: [],
    };
  }
  const mult = () => 1 + Math.min(4, Math.floor(G.chain / 8));

  function startGame() {
    audio(); ac?.resume?.();
    G = newGame();
    if (debug.wlvl) G.P.wl[0] = clamp(debug.wlvl | 0, 1, 5);
    if (debug.all) G.P.wl = G.P.wl.map(() => clamp(debug.wlvl | 0 || 1, 1, 5));
    if (debug.weapon && G.P.wl[debug.weapon]) G.P.w = debug.weapon | 0;
    wpnBtn.textContent = WEAPONS[G.P.w].name;
    state = "play"; keys.clear(); ptr.fire = false;
    sfx.start();
    startWave(debug.wave > 1 ? debug.wave | 0 : 1);
    kick();
  }
  function setPause(p) {
    if (p && state === "play") { state = "pause"; setHum(false); keys.clear(); ptr.fire = false; ac?.suspend?.(); draw(); }
    else if (!p && state === "pause") { state = "play"; ac?.resume?.(); kick(); }
  }
  function gameOver() {
    state = "over"; G.overT = 0; G.beam = null; setHum(false);
    if (G.score > hi) { hi = G.score; G.newHi = true; }
    saveHi(); sfx.over();
  }
  function saveHi() { try { if (hi > 0 && !Object.keys(debug).length) localStorage.setItem(HI_KEY, String(Math.round(hi))); } catch { /* private mode */ } }

  // ─────────────────────────── waves ───────────────────────────
  function startWave(n) {
    G.wave = n; G.wst = "intro"; G.wt = 0; G.boss = null;
    const isBoss = n % 4 === 0;
    G.banner = isBoss ? { big: "WARNING", small: "large anomaly on the bus", t: 0, warn: true }
      : { big: `WAVE ${n}`, small: FLAVOUR[(n - 1) % FLAVOUR.length], t: 0 };
    if (isBoss) sfx.warn(); else sfx.wave();
  }
  function beginFight() {
    const n = G.wave;
    G.wst = "fight"; G.wt = 0; G.diveCd = 2.6; G.fireCd = 1.8;
    if (n % 4 === 0) G.boss = makeBoss(n); else spawnFormation(n);
  }
  function pickType(n, rank, counts) {
    let pool = BANDS[rank < 0.25 ? "top" : rank < 0.67 ? "mid" : "low"].filter(([t, min]) => n >= min && (counts[t] || 0) < (CAPS[t] ?? 99));
    if (!pool.length) pool = [["bug", 1, 1]];
    let r = rnd(pool.reduce((a, q) => a + q[2], 0));
    for (const q of pool) { r -= q[2]; if (r <= 0) { counts[q[0]] = (counts[q[0]] || 0) + 1; return q[0]; } }
    return "bug";
  }
  function makeFoe(type, n) {
    const d = TYPES[type], tier = Math.floor((n - 1) / 4);
    return { id: nextId++, type, hp: d.hp + (type === "bug" ? Math.floor(tier / 2) : tier), r: d.r, x: -99, y: -99, st: "wait", t: rnd(10), flash: 0,
      delay: 0, et: 0, edur: 1.5, p0: [0, 0], p1: [0, 0], fx: 0, fy: 0, ra: null, rr: 0, rs: 0, rcx: 0,
      dv: "", dt: 0, ang: 0, dir: 1, spd: 230 + Math.min(tier, 4) * 22, shot: false, ph: rnd(TAU), dived: false,
      sa: rnd(TAU), reveal: 0, vis: 1, pend: 0, gen: 0, mines: 0, mt: 0, ly: 0, sweep: false, oa: 0, launch: 0, oneway: false, gone: false };
  }
  function spawnFormation(n) {
    const idx = n - Math.floor(n / 4) - 1, pat = idx % 5, tier = Math.floor((n - 1) / 4);
    const slots = [];
    const add = (fx, fy, rank, extra) => slots.push({ fx, fy, rank, ...extra });
    if (pat === 0) { // grid
      const cols = Math.min(8, 6 + Math.floor(idx / 4)), rows = Math.min(5, 3 + Math.floor(idx / 3)), sp = Math.min(48, (W - 70) / cols);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) add((c - (cols - 1) / 2) * sp, r * 38, r / rows);
    } else if (pat === 1) { // two nested chevrons
      const k = Math.min(5, 3 + tier), sp = Math.min(40, (W - 80) / (2 * k));
      for (let layer = 0; layer < 2 + (tier > 0 ? 1 : 0); layer++)
        for (let i = -k; i <= k; i++) add(i * sp, Math.abs(i) * 24 + layer * 42, layer / 3 + 0.01);
    } else if (pat === 2) { // rotating rings
      const two = W >= 600, cxs = two ? [-W * 0.22, W * 0.22] : [0];
      cxs.forEach((rcx, j) => {
        const outer = two ? 8 : 10 + Math.min(tier, 2) * 2, R = two ? 62 : 78;
        for (let i = 0; i < outer; i++) add(0, 0, 0.5 + (i % 2) * 0.3, { ra: (i / outer) * TAU, rr: R, rs: j ? -0.55 : 0.55, rcx });
        for (let i = 0; i < 4 + Math.min(tier, 2); i++) add(0, 0, 0.1, { ra: (i / (4 + Math.min(tier, 2))) * TAU, rr: R * 0.45, rs: j ? 0.9 : -0.9, rcx });
      });
    } else if (pat === 3) { // diamond
      const sizes = tier > 0 ? [1, 3, 5, 7, 5, 3, 1] : [1, 3, 5, 5, 3, 1], sp = Math.min(46, (W - 80) / 7);
      sizes.forEach((c, r) => { for (let i = 0; i < c; i++) add((i - (c - 1) / 2) * sp, r * 34, r / sizes.length); });
    } else { // two wings and a spine
      const sp = 40, off = Math.min(W * 0.3, 190), rows = 3 + Math.min(tier, 1);
      for (const side of [-1, 1]) for (let r = 0; r < rows; r++) for (let c = 0; c < 3; c++) add(side * off + (c - 1) * sp, r * 38, 0.4 + r / (rows * 2));
      for (let r = 0; r < rows + 1; r++) add(0, r * 38 - 6, 0.05);
    }
    const ring = pat === 2;
    G.fcy = ring ? 150 : 78;
    G.fw = ring ? 0 : Math.max(...slots.map((s) => Math.abs(s.fx))) * 2 + 30;
    if (ring) G.fw = (W >= 600 ? W * 0.44 : 0) + 180;
    const style = idx % 3, counts = {};
    slots.forEach((s, i) => {
      const e = makeFoe(pickType(n, s.rank, counts), n);
      Object.assign(e, { fx: s.fx, fy: s.fy, ra: s.ra ?? null, rr: s.rr || 0, rs: s.rs || 0, rcx: s.rcx || 0 });
      const sx = W / 2 + (s.rcx || 0) + s.fx, side = (sx < W / 2 ? -1 : 1) * (i % 2 || style !== 1 ? 1 : -1);
      if (style === 0) { e.p0 = [W / 2 + side * (W / 2 + 50), 110]; e.p1 = [W / 2 - side * W * 0.32, H * 0.66]; e.delay = i * 0.07; }
      else if (style === 1) { e.p0 = [sx, -50]; e.p1 = [sx + side * 130, H * 0.52]; e.delay = s.rank * 1.2 + (i % 8) * 0.06; }
      else { e.p0 = [W / 2, -50]; e.p1 = [W / 2 + side * W * 0.62, H * 0.48]; e.delay = i * 0.06; }
      G.foes.push(e);
    });
  }
  function slotPos(e) {
    const amp = clamp((W - G.fw) / 2 - 24, 0, 70), sway = Math.sin(G.time * 0.7) * amp, cx = W / 2 + sway;
    if (e.ra !== null) { const a = e.ra + G.time * e.rs; return [cx + e.rcx + Math.cos(a) * e.rr, G.fcy + Math.sin(a) * e.rr * 0.72]; }
    return [cx + e.fx * (1 + Math.sin(G.time * 1.1) * 0.04), G.fcy + e.fy + Math.sin(G.time * 1.6 + e.fx * 0.02) * 3];
  }
  function startDive(e) {
    e.st = "dive"; e.dt = 0; e.shot = false; e.dived = true; e.ang = -Math.PI / 2; e.dir = Math.sign(G.P.x - e.x) || 1;
    e.dv = { virus: "charge", glitch: "zig", fork: "zig", spark: "seek", drone: "seek", trojan: "lay" }[e.type] || "swoop";
    if (e.dv === "lay") { e.ly = H * rnd(0.4, 0.55); e.sweep = false; e.mines = 0; e.dir = e.x < W / 2 ? 1 : -1; }
    sfx.dive();
  }
  function ebullet(x, y, ang, spd, col = "#ff8a5c", r = 4) {
    if (G.ebul.length > 260) return;
    G.ebul.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, col, r, t: 0 });
  }
  const aim = (x, y) => Math.atan2(G.P.y - y, G.P.x - x);
  const bspd = () => 150 + Math.min(G.wave, 14) * 5;

  function updFoe(e, dt) {
    e.t += dt; if (e.flash > 0) e.flash -= dt;
    if (e.st === "wait") { e.delay -= dt; if (e.delay <= 0) { e.st = "enter"; [e.x, e.y] = e.p0; } return; }
    const [sx, sy] = slotPos(e), P = G.P;
    if (e.reveal > 0) e.reveal -= dt;
    if (e.type === "firewall") e.sa += 1.6 * dt;
    else if (e.type === "rootkit") {
      const seen = e.reveal > 0 || Math.hypot(e.x - P.x, e.y - P.y) < 170;
      e.vis += ((seen ? 1 : 0.07) - e.vis) * Math.min(1, dt * 6);
      if (e.pend > 0) { e.pend -= dt; if (e.pend <= 0) for (const o of [-0.1, 0.1]) ebullet(e.x, e.y, aim(e.x, e.y) + o, bspd() + 20, "#b8c4ff"); }
    }
    if (e.st === "orbit") { // a hive drone circling its mothership until told to launch
      const b = G.boss;
      if (!b || b.gone || b.dying > 0) return startDive(e);
      e.oa += 1.7 * dt; e.x = b.x + Math.cos(e.oa) * 84; e.y = b.y + Math.sin(e.oa) * 66;
      if (e.launch > 0) { e.launch -= dt; if (e.launch <= 0) startDive(e); }
      return;
    }
    if (e.st === "enter") {
      e.et = Math.min(1, e.et + dt / e.edur);
      const u = 1 - (1 - e.et) ** 2, v = 1 - u;
      e.x = v * v * e.p0[0] + 2 * v * u * e.p1[0] + u * u * sx;
      e.y = v * v * e.p0[1] + 2 * v * u * e.p1[1] + u * u * sy;
      if (e.et >= 1) e.st = "form";
    } else if (e.st === "form") { e.x = sx; e.y = sy; }
    else if (e.st === "return") {
      const dx = sx - e.x, dy = sy - e.y, d = Math.hypot(dx, dy), step = 300 * dt;
      if (d <= step + 2) { e.st = "form"; e.x = sx; e.y = sy; } else { e.x += (dx / d) * step; e.y += (dy / d) * step; }
    } else { // dive
      e.dt += dt;
      let spd = e.spd;
      if (e.dv === "swoop") {
        if (e.dt < 0.5) e.ang += e.dir * Math.PI * 2 * dt;
        else if (e.y < P.y - 120) e.ang = turnToward(e.ang, aim(e.x, e.y), 2.3 * dt);
        if (!e.shot && e.dt > 0.95 && G.wave >= 2) { e.shot = true; ebullet(e.x, e.y + 8, Math.PI / 2, bspd() + 40); }
      } else if (e.dv === "zig") {
        e.ang = Math.PI / 2 + Math.sin(e.dt * 5.2 + e.ph) * 1.0; spd *= 0.95;
        if (!e.shot && e.dt > 0.7 && G.wave >= 5) { e.shot = true; ebullet(e.x, e.y, aim(e.x, e.y), bspd()); }
      } else if (e.dv === "seek") { // a blink of warning, then home in while accelerating
        if (e.dt < 0.25) { e.flash = 0.03; e.ang = aim(e.x, e.y); return; }
        if (e.dt < 1.5) e.ang = turnToward(e.ang, aim(e.x, e.y), 3 * dt);
        spd = Math.min(470, 140 + (e.dt - 0.25) * 420);
      } else if (e.dv === "lay") { // come down, then cross the board dropping mines
        if (!e.sweep && e.y < e.ly) { e.ang = Math.PI / 2; spd = 210; }
        else {
          if (!e.sweep) { e.sweep = true; e.mt = 0.15; }
          e.ang = e.dir > 0 ? 0 : Math.PI; spd = 170; e.mt -= dt;
          if (e.mt <= 0 && e.mines < 3 && G.mines.length < 7 && e.x > 30 && e.x < W - 30) {
            e.mt = 0.65; e.mines++; G.mines.push({ x: e.x, y: e.y + 12, t: 0, hp: 2, flash: 0, dead: false }); sfx.mine();
          }
        }
      } else { // charge: shiver in place, then go straight for where the player was
        if (e.dt < 0.6) { e.x = sx + rnd(-2.5, 2.5); e.y = sy + rnd(-2.5, 2.5); e.ang = aim(e.x, e.y); e.flash = e.dt % 0.2 < 0.1 ? 0.03 : 0; return; }
        spd = 400 + Math.min(G.wave, 12) * 6;
      }
      e.x += Math.cos(e.ang) * spd * dt; e.y += Math.sin(e.ang) * spd * dt;
      if (e.y > H + 40 || e.x < -70 || e.x > W + 70 || e.y < -120) { if (e.oneway) e.gone = true; else { e.x = sx; e.y = -40; e.st = "return"; } }
    }
  }

  function director(dt) {
    const n = G.wave;
    if (G.wst === "intro") {
      G.wt += dt; if (G.banner) G.banner.t = G.wt;
      if (G.wt > (n % 4 === 0 ? 2.4 : 1.6)) { G.banner = null; beginFight(); }
      return;
    }
    if (G.wst === "clear") {
      G.wt += dt; if (G.banner) G.banner.t = G.wt;
      if (G.wt > 2 && !G.picks.length || G.wt > 4.5) startWave(n + 1);
      return;
    }
    G.wt += dt;
    if (G.boss) { updBoss(G.boss, dt); if (G.boss.gone) waveCleared(true); return; }
    if (!G.foes.length) return waveCleared(false);
    const formed = G.foes.filter((e) => e.st === "form");
    G.diveCd -= dt;
    if (G.diveCd <= 0 && formed.length) {
      const few = G.foes.length <= 4;
      G.diveCd = Math.max(0.6, 2.5 - n * 0.11) * (few ? 0.45 : 1) * rnd(0.7, 1.3);
      const divers = formed.filter((e) => e.type !== "ransom" && e.type !== "firewall" && (e.type !== "trojan" || G.mines.length < 5));
      const cnt = 1 + (n >= 5 && rnd() < 0.45 ? 1 : 0) + (n >= 9 && rnd() < 0.45 ? 1 : 0);
      for (let i = 0; i < cnt && divers.length; i++) startDive(divers.splice(Math.floor(rnd(divers.length)), 1)[0]);
    }
    G.fireCd -= dt;
    if (G.fireCd <= 0 && formed.length) {
      G.fireCd = Math.max(0.4, 1.7 - n * 0.07) * rnd(0.6, 1.4);
      const e = formed[Math.floor(rnd(formed.length))], s = bspd();
      if (e.type === "virus") ebullet(e.x, e.y, aim(e.x, e.y), s + 20, "#ff6b8b");
      else if (e.type === "rootkit") { e.reveal = 1.1; e.pend = 0.5; } // uncloaks, then fires
      else if (e.type === "firewall") ebullet(e.x, e.y + 10, Math.PI / 2, s - 30, "#ff9048", 6);
      else if (e.type === "trojan" || e.type === "spark") G.fireCd *= 0.4;
      else if (e.type === "ransom") for (const a of [-0.3, 0, 0.3]) ebullet(e.x, e.y + 10, Math.PI / 2 + a, s, "#ffd166");
      else ebullet(e.x, e.y + 8, Math.PI / 2, s);
    }
  }
  function waveCleared(boss) {
    G.wst = "clear"; G.wt = 0;
    const bonus = (boss ? 1000 : 200) * G.wave;
    G.score += bonus;
    G.banner = { big: boss ? "PATCHED!" : "WAVE CLEARED", small: `bonus ${money(bonus)}`, t: 0 };
    G.ebul.forEach((b) => spark(b.x, b.y, b.col, 2));
    G.ebul.length = 0;
    G.mines.forEach((m) => spark(m.x, m.y, "#5fd0c0", 6));
    G.mines.length = 0;
    sfx.wave();
  }

  // ─────────────────────────── bosses ───────────────────────────
  function makeBoss(n) {
    const idx = Math.floor(n / 4) - 1, kind = BOSSES.includes(debug.boss) ? debug.boss : BOSSES[idx % 4], [name, hp, r] = BOSS_INFO[kind], max = hp + idx * 70;
    const b = { kind, name, x: W / 2, y: -90, r, hp: max, max, t: 0, intro: 2, phase: 1, flash: 0, dying: 0, gone: false, loop: idx,
      a1: 1.2, a2: 2, a3: 3, hist: [], segs: Array.from({ length: 14 }, (_, i) => ({ x: W / 2, y: -90 - i * 16, r: 19 - i * 0.6 })),
      tx: W / 2, ty: 120, fade: 1, spin: 0, frames: [], fc: 0, oc: 0 };
    if (kind === "tower") for (let i = 0; i < 3; i++) pushFrame(b);
    return b;
  }
  // Where a boss can be hit: circles {x, y, r} and, for the tower's frames, boxes {x, y, w, h}.
  function bossParts(b) {
    if (b.kind === "worm") return [{ x: b.x, y: b.y, r: b.r, mul: 1.5 }, ...b.segs];
    if (b.kind === "tower") return [...b.frames.map((f, i) => ({ x: b.x, y: b.y + 36 + i * FH, w: FW, h: FH - 2, frame: f })).reverse(), { x: b.x, y: b.y, r: 26 }];
    return [b];
  }
  const live = (q) => !q.frame || q.frame.hp > 0;
  const inPart = (q, x, y, rad) => live(q) && (q.w ? Math.abs(x - q.x) < q.w / 2 + rad && Math.abs(y - q.y) < q.h / 2 + rad : Math.hypot(x - q.x, y - q.y) < q.r + rad);
  function fan(x, y, n, gap, spd, col, r) { const a = aim(x, y); for (let i = 0; i < n; i++) ebullet(x, y, a + (i - (n - 1) / 2) * gap, spd, col, r); }
  function ring(x, y, n, spd, col, r) { const o = rnd(TAU); for (let i = 0; i < n; i++) ebullet(x, y, o + (i / n) * TAU, spd, col, r); }
  function pushFrame(b) { const hp = 9 + Math.floor(b.loop / 4) * 4; b.frames.push({ hp, max: hp, label: FRAMES[b.fc++ % FRAMES.length], age: 0, flash: 0 }); }
  function overflow(b) { // the stack ran past its limit: the bottom frames burst
    const n = b.frames.length;
    for (let i = Math.max(0, n - 5); i < n; i++) {
      const y = b.y + 36 + i * FH;
      burst(b.x + rnd(-40, 40), y, "#ff6b6b", 8);
      for (let k = 0; k < 5; k++) ebullet(b.x + rnd(-40, 40), y, Math.PI / 2 + (k - 2) * 0.42 + rnd(-0.1, 0.1), rnd(140, 200), "#ff6b6b", 4);
    }
    b.frames.length = Math.max(0, n - 5);
    popup(b.x, b.y + 36 + n * FH, "SEGFAULT", "#ff6b6b", 16); G.shake = Math.max(G.shake, 10); sfx.boom(true);
  }
  function launchDrone(b, dx, orbit) {
    const e = makeFoe("drone", G.wave);
    e.hp = 1; e.oneway = true; e.x = b.x + dx; e.y = b.y + 22; e.fx = 0; e.fy = 0;
    G.foes.push(e);
    if (orbit) { e.st = "orbit"; e.oa = b.t * 1.7 + (b.oc++ * TAU) / 8; spark(b.x + Math.cos(e.oa) * 84, b.y + Math.sin(e.oa) * 66, "#ffb347", 5); }
    else startDive(e);
  }
  function spawnMinion(type, x, y) {
    if (G.foes.length >= 6) return;
    const e = makeFoe(type, G.wave);
    e.fx = rnd(-W * 0.35, W * 0.35); e.fy = rnd(150, 230) - G.fcy; e.x = x; e.y = y; e.hp = TYPES[type].hp;
    G.foes.push(e); startDive(e); e.dt = e.dv === "swoop" ? 0.5 : 0; e.ang = Math.PI / 2;
  }
  function updBoss(b, dt) {
    const P = G.P;
    if (b.flash > 0) b.flash -= dt;
    if (b.dying > 0) {
      b.dying -= dt;
      if (Math.random() < dt * 22) { const ps = bossParts(b), s = ps[Math.floor(rnd(ps.length))]; burst(s.x + rnd(-30, 30), s.y + rnd(-30, 30), rnd() < 0.5 ? "#ffd166" : "#c79bff", 10); sfx.boom(false); G.shake = Math.max(G.shake, 6); }
      if (b.dying <= 0) {
        burst(b.x, b.y, "#ffffff", 60, 320); burst(b.x, b.y, "#c79bff", 40, 220); sfx.boom(true); G.shake = 16; G.flash = 0.5;
        const pts = 5000 * (b.loop + 1); G.score += pts; popup(b.x, b.y, money(pts), "#ffd166", 20);
        drop(b.x - 30, b.y, "chip"); drop(b.x + 30, b.y, "cap");
        if (G.P.wl.includes(0)) drop(b.x, b.y - 20, "mod"); else drop(b.x, b.y - 20, G.lives < 4 ? "fuse" : "coil");
        G.foes.forEach((e) => burst(e.x, e.y, TYPES[e.type].col, 10)); G.foes.length = 0;
        b.gone = true;
      }
      return;
    }
    b.t += dt;
    if (b.intro > 0) b.intro -= dt;
    const frac = b.hp / b.max, ph = frac > 0.62 ? 1 : frac > 0.3 ? 2 : 3;
    if (ph !== b.phase) {
      b.phase = ph; sfx.phase(); G.shake = Math.max(G.shake, 9); burst(b.x, b.y, "#ffffff", 26, 260);
      popup(b.x, b.y + 50, ph === 3 ? "ENRAGED" : "PHASE 2", "#ff6b8b", 16);
      b.a1 = 0.8; b.a2 = 1.2; b.a3 = 2;
    }
    const s = bspd();
    if (b.kind === "worm") {
      const k = ph === 1 ? 1 : ph === 2 ? 1.3 : 1.55;
      b.spin += dt * k;
      b.tx = W / 2 + Math.sin(b.spin * 0.9) * (W / 2 - 60);
      b.ty = ph === 3 ? 90 + (0.5 + 0.5 * Math.sin(b.spin * 1.25)) * H * 0.5 : 120 + Math.sin(b.spin * 2.1) * 55;
      b.x += (b.tx - b.x) * Math.min(1, dt * 4); b.y += (b.ty - b.y) * Math.min(1, dt * 4);
      const h0 = b.hist[0];
      if (!h0 || Math.hypot(b.x - h0[0], b.y - h0[1]) > 4) { b.hist.unshift([b.x, b.y]); if (b.hist.length > 80) b.hist.pop(); }
      b.segs.forEach((sg, i) => { const p = b.hist[Math.min(b.hist.length - 1, (i + 1) * 4)]; if (p) { sg.x = p[0]; sg.y = p[1]; } });
      if (b.intro > 0) return;
      b.a1 -= dt; b.a2 -= dt; b.a3 -= dt;
      if (b.a1 <= 0) { // a body segment spits at the player
        b.a1 = ph === 1 ? 1.0 : ph === 2 ? 0.65 : 0.8;
        const sg = b.segs[Math.floor(rnd(b.segs.length))];
        if (sg.y < P.y - 120) ebullet(sg.x, sg.y, aim(sg.x, sg.y), s, "#c79bff");
      }
      if (b.a2 <= 0 && b.y < P.y - 140) {
        if (ph === 2) { b.a2 = 2.3; const o = rnd(TAU); for (let i = 0; i < 12; i++) ebullet(b.x, b.y, o + (i / 12) * TAU, s - 10, "#ff8a5c"); }
        else { b.a2 = ph === 1 ? 2.0 : 1.3; const a = aim(b.x, b.y), nn = ph === 1 ? 3 : 5; for (let i = 0; i < nn; i++) ebullet(b.x, b.y + 10, a + (i - (nn - 1) / 2) * 0.2, s + 30, "#ff8a5c"); }
        tone("square", 180, 90, 0.12, 0.06);
      }
      if (ph === 3 && b.a3 <= 0) { b.a3 = 3.6; const sg = b.segs[8]; spawnMinion("bug", sg.x, sg.y); spawnMinion("bug", b.segs[12].x, b.segs[12].y); }
    } else if (b.kind === "hive") {
      b.spin += dt * (ph === 3 ? 1.3 : 1);
      b.tx = W / 2 + Math.sin(b.spin * 0.55) * (W / 2 - 96); b.ty = 128 + Math.sin(b.spin * 1.3) * 16;
      b.x += (b.tx - b.x) * Math.min(1, dt * 3); b.y += (b.ty - b.y) * Math.min(1, dt * 3);
      if (b.intro > 0) return;
      b.a1 -= dt; b.a2 -= dt; b.a3 -= dt;
      const drones = G.foes.filter((e) => e.type === "drone"), orb = drones.filter((e) => e.st === "orbit");
      if (ph === 1) { // pairs of drones and aimed bursts
        if (b.a1 <= 0) { b.a1 = 2.3; for (const sd of [-1, 1]) if (drones.length < 6) launchDrone(b, sd * 40, false); }
        if (b.a2 <= 0) { b.a2 = 1.9; fan(b.x, b.y + 30, 3, 0.22, s + 20, "#ffb347"); }
      } else if (ph === 2) { // a ring of drones shields it, then the whole ring attacks
        const leaving = orb.some((e) => e.launch > 0);
        if (b.a1 <= 0) { b.a1 = 0.4; if (orb.length < 8 && !leaving) launchDrone(b, 0, true); }
        if (b.a3 <= 0 && orb.length >= 8) { b.a3 = 3.2; orb.forEach((e, i) => (e.launch = 0.05 + i * 0.13)); }
        if (b.a2 <= 0) { b.a2 = 1.7; fan(b.x, b.y + 30, 5, 0.2, s + 10, "#ffb347"); }
      } else { // denial of service: a sweeping flood of packets
        if (b.a1 <= 0) { b.a1 = 0.1; ebullet(b.x + rnd(-30, 30), b.y + 30, Math.PI / 2 + Math.sin(b.t * 1.6) * 0.95 + rnd(-0.06, 0.06), s + 10, "#ffb347", 4); }
        if (b.a2 <= 0) { b.a2 = 2; for (const sd of [-1, 1]) if (drones.length < 7) launchDrone(b, sd * 40, false); }
        if (b.a3 <= 0) { b.a3 = 3.2; ring(b.x, b.y, 12, s - 10, "#ff6b8b"); }
      }
    } else if (b.kind === "tower") {
      b.spin += dt;
      b.tx = ph === 1 ? W / 2 : W / 2 + Math.sin(b.spin * (ph === 3 ? 0.75 : 0.5)) * (W / 2 - 80); b.ty = 94;
      b.x += (b.tx - b.x) * Math.min(1, dt * 3); b.y += (b.ty - b.y) * Math.min(1, dt * 3);
      for (const f of b.frames) { f.age += dt; if (f.flash > 0) f.flash -= dt; }
      if (b.intro > 0) return;
      b.a1 -= dt; b.a2 -= dt; b.a3 -= dt;
      const maxF = Math.floor((H * 0.6 - b.y - 36) / FH), n = b.frames.length, by = b.y + 36 + Math.max(0, n - 1) * FH + 14;
      if (b.a1 <= 0) { b.a1 = ph === 1 ? 1.5 : ph === 2 ? 1.15 : 0.8; pushFrame(b); if (b.frames.length > maxF) overflow(b); }
      if (b.a2 <= 0) { b.a2 = ph === 1 ? 1.7 : 1.4; fan(b.x, by, ph === 1 ? 3 : 2, 0.2, s + 25, "#ff8a5c"); }
      if (ph >= 2 && b.a3 <= 0) {
        b.a3 = ph === 2 ? 0.9 : 0.4;
        if (n && (ph === 2 || Math.random() < 0.4)) { // a frame leaks sideways
          const y = b.y + 36 + Math.floor(rnd(n)) * FH;
          for (const sd of [-1, 1]) ebullet(b.x + (sd * FW) / 2, y, Math.PI / 2 + sd * 0.85, s - 10, "#6fe0e0", 4);
        }
        if (ph === 3) ebullet(rnd(14, W - 14), 44, Math.PI / 2, 165, "#c79bff", 4); // garbage bytes rain down
      }
    } else {
      if (ph < 3) {
        b.spin += dt;
        b.tx = W / 2 + Math.sin(b.spin * 0.6) * (W / 2 - 100); b.ty = 125 + Math.sin(b.spin * 0.9) * 22;
      }
      b.x += (b.tx - b.x) * Math.min(1, dt * 3); b.y += (b.ty - b.y) * Math.min(1, dt * 3);
      b.fade = Math.min(1, b.fade + dt * 3);
      if (b.intro > 0) return;
      b.a1 -= dt; b.a2 -= dt; b.a3 -= dt;
      if (ph === 1) {
        if (b.a1 <= 0) { b.a1 = 0.13; const a = b.t * 1.9; for (const o of [0, Math.PI]) ebullet(b.x, b.y, a + o, s - 15, "#6fe0e0", 4); }
        if (b.a2 <= 0) { b.a2 = 2.2; ebullet(b.x, b.y + 20, aim(b.x, b.y), s + 40, "#ff6b8b", 5); }
      } else if (ph === 2) {
        if (b.a1 <= 0) { // a curtain of bits with one gap to slip through
          b.a1 = 1.7; const gap = rnd(50, W - 50), gw = 64;
          for (let x = 14; x < W; x += 26) if (Math.abs(x - gap) > gw) ebullet(x, 60, Math.PI / 2, 125, "#6fe0e0", 4);
          tone("square", 140, 70, 0.15, 0.06);
        }
        if (b.a2 <= 0) { b.a2 = 1.25; const a = aim(b.x, b.y); for (const o of [-0.12, 0.12]) ebullet(b.x, b.y + 20, a + o, s + 30, "#ff6b8b", 5); }
      } else {
        if (b.a1 <= 0) { // glitch somewhere else, then burst
          b.a1 = 2.6; glitchFx(b.x, b.y);
          let nx; do nx = rnd(90, W - 90); while (Math.abs(nx - b.x) < 110 && W > 400);
          b.x = b.tx = nx; b.y = b.ty = rnd(100, 210); b.fade = 0; b.a2 = 0.45;
          tone("sawtooth", 900, 90, 0.2, 0.08);
        }
        if (b.a2 <= 0) {
          b.a2 = 99; const o = rnd(TAU), a = aim(b.x, b.y);
          for (let i = 0; i < 14; i++) ebullet(b.x, b.y, o + (i / 14) * TAU, s - 10, "#6fe0e0", 4);
          for (let i = -1; i <= 1; i++) ebullet(b.x, b.y, a + i * 0.16, s + 50, "#ff6b8b", 5);
        }
        if (b.a3 <= 0) { b.a3 = 4.2; spawnMinion("glitch", b.x - 30, b.y + 20); spawnMinion("glitch", b.x + 30, b.y + 20); }
      }
    }
  }
  function hitBoss(b, dmg, x, y, part, quiet = false) {
    if (b.intro > 0 || b.dying > 0 || b.gone) return;
    b.hp -= dmg; G.score += 5 * dmg * mult();
    if (!quiet) { b.flash = 0.06; spark(x, y, "#ffffff", 3); }
    const f = part?.frame;
    if (f) {
      f.hp -= dmg; f.flash = 0.06;
      const i = b.frames.indexOf(f);
      if (f.hp <= 0 && i >= 0) { b.frames.splice(i, 1); burst(part.x, part.y, "#6fb8ec", 10); sfx.boom(false); }
    }
    if (b.hp <= 0) { b.hp = 0; b.dying = 1.7; G.ebul.forEach((q) => spark(q.x, q.y, q.col, 2)); G.ebul.length = 0; }
    else if (!quiet) sfx.hit();
  }
  // from: the angle from the enemy towards what hit it. False when a firewall's plate deflects the hit.
  function hitFoe(e, dmg, x, y, from = Math.PI / 2, quiet = false) {
    if (e.type === "firewall" && angDiff(from, e.sa) < 1.05) {
      if (!quiet || Math.random() < 0.2) { spark(x, y, "#7fe8ff", 2); sfx.block(); }
      return false;
    }
    e.hp -= dmg; e.reveal = Math.max(e.reveal, 0.7);
    if (!quiet) { e.flash = 0.07; spark(x, y, "#fff3c0", 3); }
    if (e.hp <= 0) killFoe(e); else if (!quiet) sfx.hit();
    return true;
  }
  function hitMine(m, dmg) {
    m.hp -= dmg; m.flash = 0.06;
    if (m.hp <= 0 && !m.dead) { m.dead = true; G.score += 20 * mult(); burst(m.x, m.y, "#5fd0c0", 8); sfx.boom(false); }
  }
  function blowMine(m) {
    m.dead = true; burst(m.x, m.y, "#ff6b6b", 14); sfx.boom(false); G.shake = Math.max(G.shake, 5);
    for (let i = 0; i < 8; i++) ebullet(m.x, m.y, (i / 8) * TAU + 0.39, 135, "#ff6b6b", 4);
  }
  // A point-like shot at (x, y): hits the first enemy, mine or boss part it touches.
  function tryHit(x, y, rad, dmg) {
    for (const e of G.foes) {
      if (e.st === "wait" || e.hp <= 0) continue;
      if (Math.abs(x - e.x) < e.r + rad && Math.abs(y - e.y) < e.r + rad + 4) { hitFoe(e, dmg, x, y, Math.atan2(y - e.y, x - e.x)); return true; }
    }
    for (const m of G.mines) if (!m.dead && Math.hypot(x - m.x, y - m.y) < 11 + rad) { hitMine(m, dmg); return true; }
    for (const q of G.bp) if (inPart(q, x, y, rad)) { hitBoss(G.boss, dmg * (q.mul || 1), x, y, q); return true; }
    return false;
  }

  // ─────────────────────────── effects ───────────────────────────
  function spark(x, y, col, n = 4, spd = 160) {
    for (let i = 0; i < n && G.parts.length < 500; i++) {
      const a = rnd(TAU), v = rnd(spd * 0.3, spd);
      G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.2, 0.45), max: 0.45, col, sz: rnd(1.5, 3), sq: false });
    }
  }
  function burst(x, y, col, n = 14, spd = 220) {
    for (let i = 0; i < n && G.parts.length < 500; i++) {
      const a = rnd(TAU), v = rnd(spd * 0.2, spd), life = rnd(0.35, 0.9);
      G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, col: i % 3 ? col : "#ffffff", sz: rnd(2, 4.5), sq: i % 2 === 0 });
    }
    G.parts.push({ x, y, vx: 0, vy: 0, life: 0.3, max: 0.3, col, sz: 6, ring: true });
  }
  function glitchFx(x, y) {
    for (let i = 0; i < 26 && G.parts.length < 500; i++)
      G.parts.push({ x: x + rnd(-50, 50), y: y + rnd(-50, 50), vx: rnd(-200, 200), vy: 0, life: rnd(0.15, 0.4), max: 0.4, col: i % 2 ? "#6fe0e0" : "#e07be0", sz: rnd(4, 12), sq: true });
  }
  function popup(x, y, s, col = "#fff", size = 12) { G.texts.push({ x, y, s, col, size, life: 1 }); }
  function drop(x, y, kind) {
    if (!kind) {
      // every fourth drop is a weapon module while some weapon is still missing
      G.sinceMod++;
      if (G.wave >= 2 && G.sinceMod >= 3 && G.P.wl.includes(0)) kind = "mod";
      else {
        const pool = Object.entries(PICKUPS).filter(([k, v]) => v.w > 0 && !(k === "fuse" && G.lives >= 5) && !(k === "cap" && G.P.shield));
        let r = rnd(pool.reduce((a, [, v]) => a + v.w, 0));
        for (const [k, v] of pool) { r -= v.w; if (r <= 0) { kind = k; break; } }
      }
    }
    let w = 0;
    if (kind === "mod") { // a weapon not owned yet, and not already falling
      const missing = G.P.wl.map((l, i) => (l ? -1 : i)).filter((i) => i > 0 && !G.picks.some((q) => q.kind === "mod" && q.w === i));
      if (missing.length) { w = missing[Math.floor(rnd(missing.length))]; G.sinceMod = 0; } else kind = "chip";
    }
    G.picks.push({ x: clamp(x, 20, W - 20), y, kind: kind || "chip", w, t: rnd(TAU), vy: -70 });
  }
  function killFoe(e) {
    const d = TYPES[e.type], pts = Math.round(d.pts * [1, 0.6, 0.3][e.gen]) * (e.st === "dive" ? 2 : 1) * mult();
    if (e.type === "fork" && e.gen < 2) for (const sd of [-1, 1]) { // fork(): two smaller copies
      const c = makeFoe("fork", G.wave), far = e.gen === 0;
      Object.assign(c, { gen: e.gen + 1, r: far ? 12 : 8, hp: far ? 2 : 1, fx: e.fx + sd * (far ? 20 : 11), fy: e.fy + (far ? 0 : 12),
        ra: e.ra === null ? null : e.ra + sd * (far ? 0.3 : 0.16), rr: e.rr, rs: e.rs, rcx: e.rcx, x: e.x + sd * 8, y: e.y, st: "return" });
      G.foes.push(c);
    }
    G.score += pts; G.chain++; G.chainT = 3;
    popup(e.x, e.y, String(pts), e.st === "dive" ? "#ffd166" : "#dfe8e4");
    burst(e.x, e.y, d.col, e.type === "ransom" ? 24 : 12);
    G.shake = Math.max(G.shake, e.type === "ransom" ? 7 : 3.5);
    sfx.boom(e.type === "ransom");
    G.dropPity++;
    if (!G.boss && (e.type === "ransom" || rnd() < 0.065 + G.dropPity * 0.006)) { G.dropPity = 0; drop(e.x, e.y); }
  }
  function hurtPlayer() {
    const P = G.P;
    if (P.inv > 0 || P.dead > 0 || debug.god) return;
    if (P.shield) { P.shield = false; P.inv = 1; sfx.shield(); burst(P.x, P.y, "#6fb8ec", 18); G.shake = Math.max(G.shake, 6); return; }
    G.lives--; G.chain = 0; G.shake = 14; G.flash = 0.35;
    burst(P.x, P.y, "#ffb060", 34, 300); burst(P.x, P.y, "#6fa8dc", 16); sfx.hurt();
    G.ebul.forEach((b) => spark(b.x, b.y, b.col, 2)); G.ebul.length = 0;
    P.wl[P.w] = Math.max(1, P.wl[P.w] - 1); P.spread = 0; P.rapid = 0; P.dead = 1.1; G.beam = null;
    if (G.lives <= 0) { P.dead = 99; gameOver(); }
  }
  function collect(p) {
    const P = G.P, d = PICKUPS[p.kind];
    let label = d.label;
    let col = d.col;
    if (p.kind === "chip") { // levels the weapon in hand, or the weakest other one once that is maxed
      let i = P.w;
      if (P.wl[i] >= 5) i = P.wl.reduce((best, l, k) => (l > 0 && l < 5 && (best < 0 || l < P.wl[best]) ? k : best), -1);
      if (i >= 0) { P.wl[i]++; label = `${WEAPONS[i].name} LV ${P.wl[i]}`; } else { G.score += 500; label = "MAX  +$500"; }
    } else if (p.kind === "mod") {
      col = WEAPONS[p.w].col;
      if (P.wl[p.w]) { P.wl[p.w] = Math.min(5, P.wl[p.w] + 1); label = `${WEAPONS[p.w].name} LV ${P.wl[p.w]}`; }
      else { P.wl[p.w] = 1; label = `${WEAPONS[p.w].name} ONLINE  [${p.w + 1}]`; setWeapon(p.w, true); sfx.unlock(); }
    }
    else if (p.kind === "coil") P.spread = 12;
    else if (p.kind === "xtal") P.rapid = 12;
    else if (p.kind === "cap") P.shield = true;
    else if (p.kind === "fuse") G.lives = Math.min(6, G.lives + 1);
    G.score += 25; popup(p.x, p.y - 14, label, col, 13); spark(p.x, p.y, col, 12, 200); sfx.pickup();
  }

  // ─────────────────────────── update ───────────────────────────
  function setWeapon(i, silent = false) {
    const P = G.P;
    if (!P.wl[i] || i === P.w) return;
    P.w = i; P.cd = Math.max(P.cd, 0.12); G.beam = null;
    wpnBtn.textContent = WEAPONS[i].name;
    if (!silent) { sfx.swap(); popup(P.x, P.y - 34, WEAPONS[i].name, WEAPONS[i].col, 11); }
  }
  function cycleWeapon(dir) {
    const P = G.P;
    for (let k = 1; k < WEAPONS.length; k++) { const i = (P.w + dir * k + WEAPONS.length * 2) % WEAPONS.length; if (P.wl[i]) return setWeapon(i); }
  }
  function fire() {
    const P = G.P, lv = P.wl[P.w], rapid = P.rapid > 0, wide = P.spread > 0;
    if (P.w === 0) { // solder shots: more streams with each level
      const S = 640, out = [];
      const add = (dx, ang, dmg = 1) => out.push({ x: P.x + dx, y: P.y - 20, vx: Math.sin(ang) * S, vy: -Math.cos(ang) * S, dmg, t: 0 });
      if (lv === 1) add(0, 0);
      else if (lv === 2) { add(-6, 0); add(6, 0); }
      else if (lv === 3) { add(0, 0); add(-8, -0.07); add(8, 0.07); }
      else if (lv === 4) { add(-6, 0); add(6, 0); add(-10, -0.15); add(10, 0.15); }
      else { add(0, 0, 2); add(-8, -0.04); add(8, 0.04); add(-12, -0.17); add(12, 0.17); }
      if (wide) for (const a of [-0.52, -0.33, 0.33, 0.52]) add(Math.sign(a) * 10, a);
      if (G.shots.length < 220) G.shots.push(...out);
      P.cd = rapid ? 0.085 : 0.165;
      sfx.shoot();
    } else if (P.w === 2) { // homing probes: slow to fire, never miss
      const n = [1, 2, 2, 3, 4][lv - 1] + (wide ? 2 : 0), dmg = [3, 2.6, 3.6, 3.2, 3.2][lv - 1];
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.55;
        G.shots.push({ x: P.x, y: P.y - 14, vx: Math.cos(a) * 250, vy: Math.sin(a) * 250, dmg, hom: true, spd: 250, t: 0 });
      }
      P.cd = rapid ? 0.36 : 0.62;
      sfx.probe();
    } else if (P.w === 3) { // arc: jumps to the nearest target in reach, then chains on
      const chains = lv + (wide ? 2 : 0), dmg = [1.3, 1.4, 1.6, 1.8, 2][lv - 1], c = [];
      for (const e of G.foes) if (e.st !== "wait" && e.hp > 0) c.push({ x: e.x, y: e.y, rad: e.r, e });
      for (const m of G.mines) c.push({ x: m.x, y: m.y, rad: 9, m });
      for (const q of G.bp) if (live(q)) c.push({ x: q.w ? clamp(P.x, q.x - q.w / 2, q.x + q.w / 2) : q.x, y: q.y, rad: q.w ? q.h / 2 : q.r, q });
      let fx = P.x, fy = P.y - 22, reach = 250 + lv * 22, bossHits = 0;
      const pts = [[fx, fy]];
      for (let k = 0; k < chains; k++) {
        let best = null, bd = reach;
        for (const t of c) {
          if (t.used || (k === 0 && t.y > P.y)) continue;
          const d = Math.hypot(t.x - fx, t.y - fy) - t.rad;
          if (d < bd) { bd = d; best = t; }
        }
        if (!best) break;
        best.used = true; pts.push([best.x, best.y]);
        if (best.e) hitFoe(best.e, dmg, best.x, best.y, Math.atan2(fy - best.y, fx - best.x));
        else if (best.m) hitMine(best.m, dmg);
        else hitBoss(G.boss, dmg * (bossHits++ ? 0.5 : 1.6), best.x, best.y, best.q);
        fx = best.x; fy = best.y; reach = 125;
      }
      if (pts.length === 1) pts.push([P.x + rnd(-16, 16), P.y - 74]); // nothing in reach: it fizzles
      G.bolts.push({ pts, life: 0.11 });
      P.cd = rapid ? 0.13 : 0.23;
      sfx.arc();
    } else if (P.w === 4) { // pulse: a wide wave that passes through everything once
      G.shots.push({ x: P.x, y: P.y - 24, vx: 0, vy: -430, dmg: [1.5, 2, 2.5, 3, 3.6][lv - 1], wave: true, w: 18 + lv * 9 + (wide ? 18 : 0), hit: new Set(), boss: false, t: 0 });
      P.cd = rapid ? 0.3 : 0.5;
      sfx.pulse();
    }
  }
  // The laser is not a projectile: while held it burns whatever is straight ahead.
  function laser(dt) {
    const P = G.P, lv = P.wl[1], wide = P.spread > 0, hw = 3 + lv * 0.8 + (wide ? 5 : 0), pierce = lv >= 4;
    const dmg = [6, 8.5, 11, 13, 16][lv - 1] * (P.rapid > 0 ? 1.4 : 1) * (wide ? 1.15 : 1) * dt, c = [];
    for (const e of G.foes) if (e.st !== "wait" && e.hp > 0 && e.y < P.y - 10 && Math.abs(e.x - P.x) < e.r + hw) c.push({ y: e.y + e.r * 0.6, e });
    for (const m of G.mines) if (m.y < P.y && Math.abs(m.x - P.x) < 10 + hw) c.push({ y: m.y, m });
    for (const q of G.bp) if (live(q) && q.y < P.y && Math.abs(q.x - P.x) < (q.w ? q.w / 2 : q.r) + hw) c.push({ y: q.y + (q.w ? q.h / 2 : q.r * 0.8), q });
    c.sort((a, b) => b.y - a.y);
    let top = -20;
    for (const t of c) {
      if (t.e) { if (!hitFoe(t.e, dmg, P.x, t.y, Math.PI / 2, true) || !pierce) { top = t.y; break; } }
      else if (t.m) { hitMine(t.m, dmg); if (!pierce) { top = t.y; break; } }
      else { hitBoss(G.boss, dmg * (t.q.mul || 1), P.x, t.y, t.q, true); top = t.y; break; }
    }
    G.beam = { x: P.x, y0: P.y - 22, y1: top, hw };
    if (Math.random() < dt * 40) for (const t of c) { if (t.y < top) break; spark(P.x + rnd(-hw, hw), t.y, "#bff4ff", 1, 150); }
  }
  function update(dt) {
    const P = G.P;
    G.time += dt;
    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 30);
    if (G.flash > 0) G.flash -= dt;
    if (G.chainT > 0) { G.chainT -= dt; if (G.chainT <= 0) G.chain = 0; }

    // player
    if (P.dead > 0) {
      P.dead -= dt;
      if (P.dead <= 0) { P.x = W / 2; P.y = H - 70; P.inv = 2.6; ptr.tx = null; }
    } else {
      let dx = 0, dy = 0;
      if (keys.has("left")) dx--; if (keys.has("right")) dx++;
      if (keys.has("up")) dy--; if (keys.has("down")) dy++;
      const ox0 = P.x;
      if (dx || dy) { const l = Math.hypot(dx, dy), v = 340; P.x += (dx / l) * v * dt; P.y += (dy / l) * v * dt; ptr.tx = null; }
      else if (ptr.tx !== null) {
        const mx = ptr.tx - P.x, my = ptr.ty - P.y, d = Math.hypot(mx, my), step = Math.min(d, Math.max(900 * dt, d * Math.min(1, dt * 18)));
        if (d > 0.5) { P.x += (mx / d) * step; P.y += (my / d) * step; }
      }
      P.x = clamp(P.x, 16, W - 16); P.y = clamp(P.y, H * 0.3, H - 26);
      P.tilt += (clamp((P.x - ox0) / Math.max(dt, 0.001) / 340, -1, 1) - P.tilt) * Math.min(1, dt * 10);
      if (P.inv > 0) P.inv -= dt;
      if (P.spread > 0) P.spread -= dt;
      if (P.rapid > 0) P.rapid -= dt;
      P.cd -= dt;
    }

    director(dt);
    G.bp = G.boss && !G.boss.gone ? bossParts(G.boss) : [];
    G.beam = null;
    if (P.dead <= 0 && (keys.has("fire") || ptr.fire || ptr.mode === "touch") && G.wst !== "clear") {
      if (P.w === 1) laser(dt); else if (P.cd <= 0) fire();
    }
    setHum(!!G.beam);

    // enemies
    for (const e of G.foes) updFoe(e, dt);

    // player shots
    for (const s of G.shots) {
      s.t += dt;
      if (s.hom) { // steer towards the nearest enemy, boss part or mine
        let best = null, bd = 1e9;
        for (const e of G.foes) { if (e.st === "wait" || e.hp <= 0) continue; const d = Math.hypot(e.x - s.x, e.y - s.y); if (d < bd) { bd = d; best = e; } }
        if (!best) for (const q of G.bp) { if (!live(q)) continue; const d = Math.hypot(q.x - s.x, q.y - s.y); if (d < bd) { bd = d; best = q; } }
        if (!best) for (const m of G.mines) { const d = Math.hypot(m.x - s.x, m.y - s.y); if (d < bd) { bd = d; best = m; } }
        s.spd = Math.min(560, s.spd + 520 * dt);
        let a = Math.atan2(s.vy, s.vx);
        if (best) a = turnToward(a, Math.atan2(best.y - s.y, best.x - s.x), 6.5 * dt);
        s.vx = Math.cos(a) * s.spd; s.vy = Math.sin(a) * s.spd;
        if (Math.random() < dt * 45 && G.parts.length < 500) G.parts.push({ x: s.x, y: s.y, vx: 0, vy: 30, life: 0.3, max: 0.3, col: "#9be7a0", sz: 2.2, sq: false });
        if (s.t > 2.8) { s.dead = true; spark(s.x, s.y, "#9be7a0", 4); continue; }
      }
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.y < -20 || s.x < -20 || s.x > W + 20 || s.y > H + 20) { s.dead = true; continue; }
      if (s.wave) {
        s.w += 16 * dt;
        for (const e of G.foes) if (e.st !== "wait" && e.hp > 0 && !s.hit.has(e) && Math.abs(e.x - s.x) < s.w + e.r && Math.abs(e.y - s.y) < e.r + 8) { s.hit.add(e); hitFoe(e, s.dmg, e.x, s.y); }
        for (const m of G.mines) if (!m.dead && !s.hit.has(m) && Math.abs(m.x - s.x) < s.w + 9 && Math.abs(m.y - s.y) < 16) { s.hit.add(m); hitMine(m, s.dmg); }
        if (!s.boss) for (const q of G.bp) {
          const hw = q.w ? q.w / 2 : q.r, hh = q.w ? q.h / 2 : q.r;
          if (live(q) && Math.abs(q.x - s.x) < s.w + hw && Math.abs(q.y - s.y) < hh + 8) { s.boss = true; hitBoss(G.boss, s.dmg * 2.2 * (q.mul || 1), clamp(s.x, q.x - hw, q.x + hw), s.y, q); break; }
        }
      } else if (tryHit(s.x, s.y, 4, s.dmg)) s.dead = true;
    }
    G.shots = G.shots.filter((s) => !s.dead);
    G.foes = G.foes.filter((e) => e.hp > 0 && !e.gone);
    for (const b of G.bolts) b.life -= dt;
    G.bolts = G.bolts.filter((b) => b.life > 0);

    // things that hurt
    const alive = P.dead <= 0;
    for (const b of G.ebul) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.t += dt;
      if (b.y > H + 20 || b.y < -30 || b.x < -30 || b.x > W + 30) { b.dead = true; continue; }
      if (alive && Math.hypot(b.x - P.x, b.y - P.y) < b.r + (P.shield ? 18 : 6)) { b.dead = true; hurtPlayer(); }
    }
    G.ebul = G.ebul.filter((b) => !b.dead);
    if (alive) {
      for (const e of G.foes) if (e.st !== "wait" && Math.hypot(e.x - P.x, e.y - P.y) < e.r + 9) { if (P.inv <= 0 && !debug.god) { e.hp = 0; killFoe(e); } hurtPlayer(); break; }
      G.foes = G.foes.filter((e) => e.hp > 0);
      const b = G.boss;
      if (b && !b.gone && b.dying <= 0) for (const q of G.bp) if (inPart(q, P.x, P.y, 7)) { hurtPlayer(); break; }
    }
    for (const m of G.mines) { // mines blink faster and faster, then burst into a ring of shots
      m.t += dt; if (m.flash > 0) m.flash -= dt;
      if (m.dead) continue;
      if (alive && P.dead <= 0 && Math.hypot(m.x - P.x, m.y - P.y) < 18) { blowMine(m); hurtPlayer(); }
      else if (m.t > 4.5) blowMine(m);
    }
    G.mines = G.mines.filter((m) => !m.dead);

    // pickups
    for (const p of G.picks) {
      p.t += dt; p.vy = Math.min(95, p.vy + 260 * dt); p.y += p.vy * dt; p.x += Math.sin(p.t * 2.4) * 16 * dt;
      if (alive) {
        const d = Math.hypot(p.x - P.x, p.y - P.y);
        if (d < 80 && d > 1) { p.x += ((P.x - p.x) / d) * 240 * dt; p.y += ((P.y - p.y) / d) * 240 * dt; }
        if (d < 24) { p.dead = true; collect(p); }
      }
      if (p.y > H + 30) p.dead = true;
    }
    G.picks = G.picks.filter((p) => !p.dead);
    updFx(dt);
    if (G.score > hi) { hi = G.score; G.newHi = true; }
  }
  function updFx(dt) {
    for (const p of G.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2.2 * dt; p.vy *= 1 - 2.2 * dt; }
    G.parts = G.parts.filter((p) => p.life > 0);
    for (const t of G.texts) { t.life -= dt; t.y -= 32 * dt; }
    G.texts = G.texts.filter((t) => t.life > 0);
  }

  // ─────────────────────────── drawing ───────────────────────────
  let tile = null;
  function makeTile() {
    const S = 512, c = document.createElement("canvas"); c.width = c.height = S;
    const g = c.getContext("2d");
    g.fillStyle = "#0a1512"; g.fillRect(0, 0, S, S);
    let seed = 7; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const wrap = (fn) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { g.save(); g.translate(dx, dy); fn(); g.restore(); } };
    g.lineCap = "round"; g.lineJoin = "round";
    for (let i = 0; i < 46; i++) { // traces: runs on a 16px grid with 45-degree bends
      let x = Math.floor(R() * 32) * 16, y = Math.floor(R() * 32) * 16, dir = Math.floor(R() * 8);
      const pts = [[x, y]];
      for (let s = 0, m = 2 + Math.floor(R() * 4); s < m; s++) {
        const len = (2 + Math.floor(R() * 7)) * 16, a = (dir * Math.PI) / 4;
        x += Math.round(Math.cos(a)) * len; y += Math.round(Math.sin(a)) * len; pts.push([x, y]);
        dir = (dir + (R() < 0.5 ? 1 : 7)) % 8;
      }
      const bright = R() < 0.25;
      wrap(() => {
        g.strokeStyle = bright ? "#1d4539" : "#14302a"; g.lineWidth = bright ? 2.5 : 2;
        g.beginPath(); pts.forEach((p, j) => (j ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
        for (const p of [pts[0], pts[pts.length - 1]]) {
          g.fillStyle = "#2a5a4a"; g.beginPath(); g.arc(p[0], p[1], 4.5, 0, TAU); g.fill();
          g.fillStyle = "#0a1512"; g.beginPath(); g.arc(p[0], p[1], 1.8, 0, TAU); g.fill();
        }
      });
    }
    g.font = "9px monospace"; g.textBaseline = "top";
    for (let i = 0; i < 9; i++) { // footprints with pads and a silkscreen label
      const x = Math.floor(R() * 28) * 16 + 8, y = Math.floor(R() * 28) * 16 + 8, big = R() < 0.4, w = big ? 56 : 24, hh = big ? 56 : 12;
      wrap(() => {
        g.fillStyle = "#0d1b17"; g.fillRect(x, y, w, hh);
        g.strokeStyle = "#28483f"; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, hh - 1);
        g.fillStyle = "#4a3f2c";
        if (big) for (let k = 0; k < 6; k++) { g.fillRect(x - 5, y + 5 + k * 8.5, 5, 4); g.fillRect(x + w, y + 5 + k * 8.5, 5, 4); g.fillRect(x + 5 + k * 8.5, y - 5, 4, 5); g.fillRect(x + 5 + k * 8.5, y + hh, 4, 5); }
        else { g.fillRect(x - 5, y + 2, 6, hh - 4); g.fillRect(x + w - 1, y + 2, 6, hh - 4); }
        g.fillStyle = "#2f5a4e"; g.fillText((big ? "U" : R() < 0.5 ? "R" : "C") + (1 + Math.floor(R() * 40)), x + (big ? 4 : 0), y + hh + (big ? 7 : 3));
        if (big) { g.beginPath(); g.arc(x + 8, y + 8, 2.5, 0, TAU); g.fill(); }
      });
    }
    return c;
  }
  function drawBoard() {
    tile ||= makeTile();
    const S = 512, off = (T * 34) % S;
    for (let y = off - S; y < H; y += S) for (let x = 0; x < W; x += S) ctx.drawImage(tile, x, y);
    const v = ctx.createLinearGradient(0, 0, 0, H);
    v.addColorStop(0, "rgba(4,8,7,.72)"); v.addColorStop(0.25, "rgba(4,8,7,.12)"); v.addColorStop(0.8, "rgba(4,8,7,.12)"); v.addColorStop(1, "rgba(4,8,7,.6)");
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }
  function rr(x, y, w, hh, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, hh, r); else ctx.rect(x, y, w, hh); }

  function drawFoe(type, x, y, t, flash, id = 1, ex = {}) {
    const col = flash ? "#ffffff" : TYPES[type].col;
    ctx.save(); ctx.translate(x, y);
    if (type === "bug") { // beetle
      const w = Math.sin(t * 14) * 2.5;
      ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.lineCap = "round";
      ctx.beginPath();
      for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) { ctx.moveTo(s * 7, i * 5); ctx.lineTo(s * 14, i * 7 + (i === 0 ? 0 : w * s * i)); }
      ctx.moveTo(-3, -9); ctx.lineTo(-7, -15 + w * 0.5); ctx.moveTo(3, -9); ctx.lineTo(7, -15 - w * 0.5);
      ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 1, 8.5, 10.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = flash ? "#fff" : "#2e6b46"; ctx.beginPath(); ctx.ellipse(0, -7, 6, 4.5, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = "#0a1512"; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(0, 11); ctx.stroke();
      ctx.fillStyle = "#0a1512"; ctx.beginPath(); ctx.arc(-4, 3, 1.6, 0, TAU); ctx.arc(4, 5, 1.6, 0, TAU); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillRect(-4, -9, 2.2, 2.2); ctx.fillRect(1.8, -9, 2.2, 2.2);
    } else if (type === "glitch") { // a torn block of pixels
      const f = Math.floor(t * 9);
      for (let i = 0; i < 6; i++) {
        const j = (hash(id + i, f) - 0.5) * 9, yy = -12 + i * 4;
        if (!flash) { ctx.fillStyle = "rgba(111,224,224,.75)"; ctx.fillRect(-11 + j + 2.5, yy, 22, 4); }
        ctx.fillStyle = flash ? "#fff" : i % 2 ? "#e07be0" : "#c45fd0"; ctx.fillRect(-11 + j, yy, 22, 3.6);
      }
      ctx.fillStyle = "#0a1512"; ctx.fillRect(-7, -5, 5, 5); ctx.fillRect(3, -5, 5, 5);
      ctx.fillStyle = "#fff"; ctx.fillRect(-6 + (f % 2), -4, 2.5, 2.5); ctx.fillRect(4 + (f % 2), -4, 2.5, 2.5);
    } else if (type === "virus") { // spiked ball
      ctx.rotate(t * 1.4);
      ctx.fillStyle = col; ctx.beginPath();
      for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, r = i % 2 ? 8.5 : 15.5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill();
      ctx.rotate(-t * 1.4);
      ctx.fillStyle = flash ? "#fff" : "#7a241c"; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
      ctx.fillStyle = "#0a1512"; ctx.beginPath(); ctx.arc(0, 1.2, 2, 0, TAU); ctx.fill();
    } else if (type === "spark") { // a crackling short circuit
      const f = Math.floor(t * 16);
      ctx.rotate(hash(id, f) * TAU);
      ctx.fillStyle = col; ctx.beginPath();
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, r = i % 2 ? 3.5 : 7 + hash(id + i, f) * 6; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, TAU); ctx.fill();
    } else if (type === "fork") { // fork bomb: a cell marked with a branch
      const R = ex.r || 17;
      ctx.fillStyle = col; ctx.beginPath();
      for (let i = 0; i <= 16; i++) { const a = (i / 16) * TAU, r = R * (1 + Math.sin(a * 3 + t * 5) * 0.1); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.fill();
      ctx.strokeStyle = flash ? "#fff" : "#3a4f0e"; ctx.lineWidth = Math.max(1.6, R * 0.17); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(0, R * 0.58); ctx.lineTo(0, 0); ctx.lineTo(-R * 0.45, -R * 0.5); ctx.moveTo(0, 0); ctx.lineTo(R * 0.45, -R * 0.5); ctx.stroke();
      ctx.fillStyle = "#fff"; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * R * 0.45, -R * 0.5, Math.max(1.5, R * 0.16), 0, TAU); ctx.fill(); }
    } else if (type === "firewall") { // a brick block behind a turning plate
      ctx.fillStyle = col; rr(-13, -11, 26, 22, 2); ctx.fill();
      ctx.strokeStyle = flash ? "#fff" : "#7a3410"; ctx.lineWidth = 1.3; ctx.beginPath();
      for (const yy of [-4, 3.5]) { ctx.moveTo(-13, yy); ctx.lineTo(13, yy); }
      for (const [xx, y0, y1] of [[-4, -11, -4], [5, -11, -4], [-9, -4, 3.5], [0, -4, 3.5], [9, -4, 3.5], [-4, 3.5, 11], [5, 3.5, 11]]) { ctx.moveTo(xx, y0); ctx.lineTo(xx, y1); }
      ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(-9, -3); ctx.lineTo(-2, -1); ctx.lineTo(-8, 2); ctx.moveTo(9, -3); ctx.lineTo(2, -1); ctx.lineTo(8, 2); ctx.fill();
      const sa = ex.sa ?? Math.PI / 2;
      ctx.lineCap = "round"; ctx.strokeStyle = "rgba(127,232,255,.28)"; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(0, 0, 22, sa - 1.05, sa + 1.05); ctx.stroke();
      ctx.strokeStyle = "#bff4ff"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 22, sa - 1.05, sa + 1.05); ctx.stroke();
    } else if (type === "rootkit") { // a hooded thing that hides in the board
      ctx.fillStyle = flash ? "#fff" : "#2c3552"; ctx.strokeStyle = col; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-12, 12); ctx.lineTo(-12, -2); ctx.arc(0, -2, 12, Math.PI, 0); ctx.lineTo(12, 12);
      for (const [xx, yy] of [[8, 8], [4, 12], [0, 8], [-4, 12], [-8, 8]]) ctx.lineTo(xx, yy);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#7fe8ff"; ctx.fillRect(-7, -5, 14, 3.6);
      ctx.fillStyle = "#0a1512"; ctx.fillRect(Math.sin(t * 2.2) * 4.5 - 1.5, -5, 3, 3.6);
      ctx.fillStyle = col; ctx.font = "bold 8px monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("#", 0, 4);
    } else if (type === "trojan") { // a gift box with something looking out
      ctx.fillStyle = col; rr(-13, -7, 26, 20, 2); ctx.fill();
      ctx.fillStyle = flash ? "#fff" : "#8fe6da"; rr(-15, -12, 30, 6.5, 2); ctx.fill();
      ctx.fillStyle = flash ? "#fff" : "#e5534b"; ctx.fillRect(-2.5, -12, 5, 25);
      ctx.strokeStyle = flash ? "#fff" : "#e5534b"; ctx.lineWidth = 2.2;
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 5, -15, 4.5, 2.6, sd * -0.5, 0, TAU); ctx.stroke(); }
      ctx.fillStyle = "#0a1512"; ctx.fillRect(-10, 0, 20, 5.5);
      if (Math.sin(t * 3) > -0.8) { ctx.fillStyle = "#ff5a4a"; ctx.fillRect(-7 + Math.sin(t * 1.7) * 1.5, 1.5, 3, 2.6); ctx.fillRect(4 + Math.sin(t * 1.7) * 1.5, 1.5, 3, 2.6); }
    } else if (type === "drone") { // a hive cell with wings
      ctx.fillStyle = flash ? "#fff" : "#8a5a1c"; ctx.beginPath(); ctx.moveTo(-5, -2); ctx.lineTo(-13, -6 + Math.sin(t * 30) * 2); ctx.lineTo(-5, 3); ctx.moveTo(5, -2); ctx.lineTo(13, -6 - Math.sin(t * 30) * 2); ctx.lineTo(5, 3); ctx.fill();
      ctx.fillStyle = col; ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.lineTo(Math.cos((i * TAU) / 6 + TAU / 12) * 8, Math.sin((i * TAU) / 6 + TAU / 12) * 8); ctx.fill();
      ctx.fillStyle = "#1c1206"; ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
      ctx.fillStyle = "#ff5a4a"; ctx.beginPath(); ctx.arc(0, 0.5, 1.4, 0, TAU); ctx.fill();
    } else { // ransomware: an armoured padlock on legs
      const w = Math.sin(t * 8) * 1.5;
      ctx.strokeStyle = col; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.arc(0, -6, 7.5, Math.PI, 0); ctx.stroke();
      ctx.lineWidth = 1.6; ctx.beginPath();
      for (const s of [-1, 1]) { ctx.moveTo(s * 12, 2); ctx.lineTo(s * 18, 0 + w * s); ctx.moveTo(s * 12, 9); ctx.lineTo(s * 18, 12 - w * s); }
      ctx.stroke();
      ctx.fillStyle = col; rr(-13, -6, 26, 21, 4); ctx.fill();
      ctx.fillStyle = flash ? "#fff" : "#8a6a2c"; rr(-13, 9, 26, 6, 3); ctx.fill();
      ctx.fillStyle = "#0a1512"; ctx.beginPath(); ctx.arc(0, 2, 3.6, 0, TAU); ctx.fill(); ctx.fillRect(-1.6, 3, 3.2, 7);
    }
    ctx.restore();
  }
  // A weapon's glyph, about 14px, for the HUD slots and the module pickups.
  function drawWIcon(i, x, y, col) {
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 1.6; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    if (i === 0) { ctx.moveTo(-3, 1); ctx.lineTo(0, -7); ctx.lineTo(3, 1); ctx.closePath(); ctx.fill(); ctx.fillRect(-3.5, 2.5, 7, 4); }
    else if (i === 1) { ctx.moveTo(0, 7); ctx.lineTo(0, -3); ctx.moveTo(-4, -3); ctx.lineTo(4, -3); ctx.moveTo(-3, -6); ctx.lineTo(3, 0); ctx.moveTo(3, -6); ctx.lineTo(-3, 0); ctx.stroke(); }
    else if (i === 2) { ctx.moveTo(0, -7); ctx.lineTo(3, -1); ctx.lineTo(-3, -1); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(0, 5); ctx.moveTo(-3.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(3.5, 7); ctx.stroke(); }
    else if (i === 3) { ctx.moveTo(2.5, -7); ctx.lineTo(-3, 0.5); ctx.lineTo(1.5, 0.5); ctx.lineTo(-2.5, 7); ctx.stroke(); }
    else { for (const r of [3, 6.5, 10]) { ctx.beginPath(); ctx.arc(0, 7, r, -Math.PI * 0.8, -Math.PI * 0.2); ctx.stroke(); } }
    ctx.restore();
  }
  function drawPickup(kind, x, y, t, w = 1) {
    const col = kind === "mod" ? WEAPONS[w].col : PICKUPS[kind].col;
    ctx.save(); ctx.translate(x, y);
    ctx.globalAlpha = 0.22 + Math.sin(t * 6) * 0.08; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 17, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.stroke();
    ctx.rotate(Math.sin(t * 2.4) * 0.2);
    if (kind === "chip") {
      ctx.fillStyle = "#c8ccd0"; for (let i = -1; i <= 1; i++) { ctx.fillRect(-11, i * 5 - 1.2, 22, 2.4); ctx.fillRect(i * 5 - 1.2, -11, 2.4, 22); }
      ctx.fillStyle = "#16201d"; rr(-8, -8, 16, 16, 2); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-1, -4.5, 2, 9); ctx.fillRect(-4.5, -1, 9, 2);
    } else if (kind === "mod") { // a plug-in board carrying the weapon's mark
      ctx.fillStyle = "#d9b25a"; for (let i = -1; i <= 1; i++) { ctx.fillRect(-11.5, i * 5.5 - 1.5, 23, 3); }
      ctx.fillStyle = "#12241f"; rr(-9.5, -10, 19, 20, 2.5); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.3; ctx.stroke();
      drawWIcon(w, 0, 0, col);
    } else if (kind === "cap") {
      ctx.strokeStyle = "#c8ccd0"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-3, 6); ctx.lineTo(-3, 12); ctx.moveTo(3, 6); ctx.lineTo(3, 12); ctx.stroke();
      ctx.fillStyle = "#2f6fa8"; rr(-6.5, -11, 13, 18, 3); ctx.fill();
      ctx.fillStyle = "#cfe6f7"; ctx.fillRect(2, -11, 3.2, 18);
      ctx.fillStyle = "#9fb4c4"; rr(-6.5, -11, 13, 3.5, 2); ctx.fill();
    } else if (kind === "xtal") {
      ctx.strokeStyle = "#c8ccd0"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-4, 5); ctx.lineTo(-4, 12); ctx.moveTo(4, 5); ctx.lineTo(4, 12); ctx.stroke();
      ctx.fillStyle = "#d8dee6"; rr(-10, -8, 20, 14, 7); ctx.fill();
      ctx.strokeStyle = "#7f8b97"; ctx.lineWidth = 1; rr(-7.5, -5.5, 15, 9, 4.5); ctx.stroke();
      ctx.fillStyle = "#4a545e"; ctx.font = "bold 6px monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("MHz", 0, -0.8);
    } else if (kind === "coil") {
      ctx.strokeStyle = "#3a3a3a"; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, TAU); ctx.stroke();
      ctx.strokeStyle = "#e0935a"; ctx.lineWidth = 2;
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 3.6, Math.sin(a) * 3.6); ctx.lineTo(Math.cos(a + 0.25) * 11.4, Math.sin(a + 0.25) * 11.4); ctx.stroke(); }
    } else {
      ctx.fillStyle = "#c8ccd0"; rr(-12, -4.5, 6, 9, 1.5); ctx.fill(); rr(6, -4.5, 6, 9, 1.5); ctx.fill();
      ctx.fillStyle = "rgba(240,230,140,.35)"; ctx.fillRect(-6, -3.5, 12, 7); ctx.strokeStyle = "#f0e68c"; ctx.lineWidth = 1; ctx.strokeRect(-6, -3.5, 12, 7);
      ctx.beginPath(); ctx.moveTo(-6, 0); ctx.quadraticCurveTo(-3, -3, 0, 0); ctx.quadraticCurveTo(3, 3, 6, 0); ctx.stroke();
    }
    ctx.restore();
  }
  function drawShip(x, y, tilt = 0, flame = 1, a = 1) {
    ctx.save(); ctx.translate(x, y); ctx.globalAlpha = a; ctx.transform(1 - Math.abs(tilt) * 0.18, 0, 0, 1, 0, 0); ctx.rotate(tilt * 0.12);
    // thruster
    const fl = 9 + Math.sin(T * 40) * 3 * flame;
    ctx.fillStyle = "#6fb8ec"; ctx.beginPath(); ctx.moveTo(-4, 15); ctx.lineTo(0, 15 + fl); ctx.lineTo(4, 15); ctx.fill();
    ctx.fillStyle = "#e9f6ff"; ctx.beginPath(); ctx.moveTo(-2, 15); ctx.lineTo(0, 15 + fl * 0.55); ctx.lineTo(2, 15); ctx.fill();
    // fins
    ctx.fillStyle = "#3d6f9e"; ctx.beginPath(); ctx.moveTo(-6, 2); ctx.lineTo(-17, 15); ctx.lineTo(-6, 12); ctx.moveTo(6, 2); ctx.lineTo(17, 15); ctx.lineTo(6, 12); ctx.fill();
    ctx.fillStyle = accent; ctx.fillRect(-17.5, 9, 2.5, 7); ctx.fillRect(15, 9, 2.5, 7);
    // handle
    ctx.fillStyle = "#6fa8dc"; rr(-7, -2, 14, 18, 4); ctx.fill();
    ctx.fillStyle = "#2c5177"; for (let i = 0; i < 3; i++) ctx.fillRect(-7, 3 + i * 4, 14, 1.6);
    ctx.fillStyle = "#e9f6ff"; ctx.fillRect(-4.5, -1, 2, 15);
    // barrel and tip
    ctx.fillStyle = "#8d98a3"; ctx.fillRect(-4.5, -9, 9, 8);
    ctx.fillStyle = accent; ctx.fillRect(-5.5, -3, 11, 2.4);
    ctx.fillStyle = "#d9dfe5"; ctx.beginPath(); ctx.moveTo(-3.5, -9); ctx.lineTo(0, -23); ctx.lineTo(3.5, -9); ctx.fill();
    ctx.fillStyle = "#ffb060"; ctx.beginPath(); ctx.moveTo(-1.6, -17); ctx.lineTo(0, -23); ctx.lineTo(1.6, -17); ctx.fill();
    ctx.globalAlpha = a * (0.35 + Math.sin(T * 9) * 0.12); ctx.fillStyle = "#ffb060"; ctx.beginPath(); ctx.arc(0, -21, 5, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawBoss(b) {
    const fl = b.flash > 0, rage = b.phase === 3;
    if (b.kind === "worm") {
      for (let i = b.segs.length - 1; i >= 0; i--) {
        const s = b.segs[i], wob = 1 + Math.sin(T * 6 + i) * 0.06;
        ctx.fillStyle = rage ? (i % 2 ? "#d0506a" : "#a93a5a") : i % 2 ? "#9a78d8" : "#7a5cc0";
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r * wob, 0, TAU); ctx.fill();
        ctx.strokeStyle = fl ? "#fff" : rage ? "#ff9aa8" : "#c9b3ff"; ctx.lineWidth = fl ? 2.5 : 1.5; ctx.beginPath(); ctx.arc(s.x, s.y, s.r * wob - 3, 0, TAU); ctx.stroke();
        ctx.fillStyle = "#12091f"; ctx.font = `bold ${Math.round(s.r * 0.8)}px ${mono}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(HEX.substr((i * 2) % (HEX.length - 1), 2), s.x, s.y + 0.5);
      }
      const hd = b.hist[3] || [b.x, b.y - 1], a = Math.atan2(b.y - hd[1], b.x - hd[0]);
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(a);
      const jaw = 0.35 + Math.sin(T * 7) * 0.2;
      ctx.strokeStyle = fl ? "#fff" : "#ffd166"; ctx.lineWidth = 4; ctx.lineCap = "round";
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(22, s * 9, 12, s > 0 ? -Math.PI / 2 - jaw : Math.PI / 2 - 1.3 + jaw, s > 0 ? -Math.PI / 2 + 1.3 - jaw : Math.PI / 2 + jaw); ctx.stroke(); }
      ctx.fillStyle = rage ? "#c0405c" : "#8a68d0"; ctx.beginPath(); ctx.arc(0, 0, b.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = fl ? "#fff" : rage ? "#ff9aa8" : "#c9b3ff"; ctx.lineWidth = fl ? 3.5 : 2; ctx.beginPath(); ctx.arc(0, 0, b.r - 4, 0, TAU); ctx.stroke();
      for (const s of [-1, 1]) {
        ctx.fillStyle = "#fff8d8"; ctx.beginPath(); ctx.arc(9, s * 9, 6, 0, TAU); ctx.fill();
        ctx.fillStyle = rage ? "#e5534b" : "#12091f"; ctx.beginPath(); ctx.arc(11, s * 9, 2.8, 0, TAU); ctx.fill();
      }
      ctx.restore();
    } else if (b.kind === "hive") {
      ctx.save(); ctx.translate(b.x, b.y);
      const hex = (x, y, r) => { ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.lineTo(x + Math.cos((i * TAU) / 6) * r, y + Math.sin((i * TAU) / 6) * r); ctx.closePath(); };
      ctx.fillStyle = "#2c2010"; ctx.fillRect(-72, -5, 144, 10);
      ctx.fillStyle = rage ? "#e5534b" : "#ffb347"; rr(-79, -14, 9, 28, 3); ctx.fill(); rr(70, -14, 9, 28, 3); ctx.fill();
      ctx.strokeStyle = rage ? "#e5534b" : "#ffcf80"; ctx.lineWidth = 2; ctx.beginPath();
      for (const sd of [-1, 1]) { ctx.moveTo(sd * 16, -40); ctx.lineTo(sd * 24, -58 + Math.sin(T * 5 + sd) * 2); }
      ctx.stroke();
      hex(0, 0, 49); ctx.fillStyle = rage ? "#4a1418" : "#3e2a0c"; ctx.fill();
      ctx.strokeStyle = fl ? "#fff" : rage ? "#ff9aa8" : "#ffcf80"; ctx.lineWidth = fl ? 4 : 2.5; ctx.stroke();
      for (let i = 0; i < 7; i++) {
        const a = ((i - 1) * TAU) / 6 + TAU / 12, cx = i ? Math.cos(a) * 26 : 0, cy = i ? Math.sin(a) * 26 : 0, pulse = 0.5 + 0.5 * Math.sin(T * 4 + i * 1.1);
        hex(cx, cy, 12.5);
        ctx.fillStyle = i === 0 ? (rage ? "#ffd0c8" : "#fff2cf") : rage ? `rgba(229,83,75,${0.35 + pulse * 0.65})` : `rgba(255,179,71,${0.35 + pulse * 0.65})`; ctx.fill();
        ctx.strokeStyle = "#1c1206"; ctx.lineWidth = 1.5; ctx.stroke();
      }
      const pa = aim(b.x, b.y);
      ctx.fillStyle = rage ? "#e5534b" : "#1c1206"; ctx.beginPath(); ctx.arc(Math.cos(pa) * 4, Math.sin(pa) * 4, 4.6, 0, TAU); ctx.fill();
      ctx.restore();
    } else if (b.kind === "tower") {
      ctx.font = `bold 10px ${mono}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const n = b.frames.length, limit = b.y + 36 + Math.floor((H * 0.6 - b.y - 36) / FH) * FH + FH / 2;
      if (b.intro <= 0) { // where the stack overflows
        ctx.strokeStyle = `rgba(255,107,107,${0.25 + (n / 11) * 0.5})`; ctx.lineWidth = 1; ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.moveTo(b.x - FW / 2 - 26, limit); ctx.lineTo(b.x + FW / 2 + 26, limit); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = "rgba(255,107,107,.7)"; ctx.font = `8px ${mono}`; ctx.fillText("stack limit", b.x, limit + 8); ctx.font = `bold 10px ${mono}`;
      }
      b.frames.forEach((f, i) => {
        const y = b.y + 36 + i * FH - (1 - Math.min(1, f.age * 8)) * FH * 0.8, last = i === n - 1;
        ctx.globalAlpha = Math.min(1, 0.3 + f.age * 6);
        ctx.fillStyle = rage ? (i % 2 ? "#6a2434" : "#57202c") : i % 2 ? "#2c4d6e" : "#24405c"; rr(b.x - FW / 2, y - FH / 2 + 1, FW, FH - 2, 3); ctx.fill();
        ctx.strokeStyle = f.flash > 0 ? "#fff" : last ? "#ffd166" : rage ? "#ff9aa8" : "#6fb8ec"; ctx.lineWidth = f.flash > 0 ? 2.5 : last ? 1.8 : 1; ctx.stroke();
        ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(b.x - FW / 2 + 3, y + FH / 2 - 5, FW - 6, 2);
        ctx.fillStyle = last ? "#ffd166" : "#6fb8ec"; ctx.fillRect(b.x - FW / 2 + 3, y + FH / 2 - 5, (FW - 6) * clamp(f.hp / f.max, 0, 1), 2);
        ctx.fillStyle = "#e6f2fb"; ctx.fillText(f.label, b.x, y - 1.5);
        if (last) { ctx.fillStyle = "#ffd166"; ctx.textAlign = "right"; ctx.fillText("sp>", b.x - FW / 2 - 5, y); ctx.textAlign = "center"; }
      });
      ctx.globalAlpha = 1;
      ctx.fillStyle = rage ? "#3a1620" : "#16283a"; rr(b.x - 38, b.y - 24, 76, 46, 7); ctx.fill();
      ctx.strokeStyle = fl ? "#fff" : rage ? "#ff9aa8" : "#9fd0f5"; ctx.lineWidth = fl ? 3.5 : 2; ctx.stroke();
      ctx.fillStyle = "#c8ccd0"; for (let i = 0; i < 6; i++) { ctx.fillRect(b.x - 31 + i * 11.5, b.y - 30, 5, 6); }
      ctx.fillStyle = "#e6f2fb"; ctx.fillText("STACK", b.x, b.y - 9);
      const pa = aim(b.x, b.y);
      for (const sd of [-1, 1]) {
        ctx.fillStyle = "#f4fbff"; ctx.beginPath(); ctx.arc(b.x + sd * 13, b.y + 8, 6.5, 0, TAU); ctx.fill();
        ctx.fillStyle = rage ? "#e5534b" : "#12091f"; ctx.beginPath(); ctx.arc(b.x + sd * 13 + Math.cos(pa) * 2.6, b.y + 8 + Math.sin(pa) * 2.6, 2.8, 0, TAU); ctx.fill();
      }
    } else {
      ctx.save(); ctx.translate(b.x, b.y); ctx.globalAlpha = clamp(b.fade, 0.15, 1);
      const f = Math.floor(T * 10), cell = 11;
      ctx.font = `bold 8px ${mono}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (let gy = -5; gy <= 5; gy++) for (let gx = -5; gx <= 5; gx++) {
        const d = Math.hypot(gx, gy) * cell, edge = b.r + Math.sin(T * 3 + gx * 1.3 + gy * 0.7) * 7;
        if (d > edge) continue;
        const hsh = hash(gx * 13 + gy, f + gx);
        if (d > b.r * 0.55 && hsh < 0.12) continue;
        const j = hsh > 0.88 ? (hash(gy, f) - 0.5) * 14 : 0;
        ctx.fillStyle = rage ? (fl ? ["#d86a88", "#f08098", "#a85484"] : ["#b03a5c", "#d0506a", "#7a2c58"])[(gx + gy + 20) % 3] : (fl ? ["#62a8b2", "#8474c4", "#a474ca"] : ["#3d7f88", "#5a4a9a", "#7a4aa0"])[(gx + gy + 20) % 3];
        ctx.fillRect(gx * cell - cell / 2 + j, gy * cell - cell / 2, cell - 1, cell - 1);
        if (hsh > 0.5) { ctx.fillStyle = rage ? "#ffc0cc" : "#9fe8e8"; ctx.fillText("0123456789ABCDEF"[Math.floor(hsh * 997) % 16], gx * cell + j, gy * cell + 0.5); }
      }
      const pa = aim(b.x, b.y);
      ctx.fillStyle = "#f4fbff"; ctx.beginPath(); ctx.ellipse(0, 0, 19, 14 - (Math.sin(T * 0.9) > 0.96 ? 12 : 0), 0, 0, TAU); ctx.fill();
      ctx.fillStyle = rage ? "#e5534b" : "#12091f"; ctx.beginPath(); ctx.arc(Math.cos(pa) * 8, Math.sin(pa) * 5, 6.5, 0, TAU); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillRect(Math.cos(pa) * 8 - 3, Math.sin(pa) * 5 - 3, 2.5, 2.5);
      ctx.restore();
    }
  }
  function text(s, x, y, size, col, align = "left", bold = false) {
    ctx.font = `${bold ? "bold " : ""}${size}px ${mono}`; ctx.textAlign = align; ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillText(s, x + 1, y + 1.5);
    ctx.fillStyle = col; ctx.fillText(s, x, y);
  }
  function drawHud() {
    const P = G.P, pad = 12, rightPad = 12 + 92 / scale; // leave room for the sound button
    text("BOUNTY", pad, 13, 9, "#8fa8a0");
    text(money(G.score), pad, 28, 16, "#ffffff", "left", true);
    if (mult() > 1) text(`x${mult()}`, pad + ctx.measureText(money(G.score)).width + 8, 28, 13, "#ffd166", "left", true);
    text("WAVE " + G.wave, W / 2, 13, 11, accent, "center", true);
    text("HIGH", W - rightPad, 13, 9, "#8fa8a0", "right");
    text(money(Math.max(hi, G.score)), W - rightPad, 28, 12, G.newHi ? "#ffd166" : "#cfdad6", "right");
    // lives and weapon level
    const many = G.lives > 3;
    for (let i = 0; i < (many ? 1 : G.lives); i++) { ctx.save(); ctx.translate(pad + 8 + i * 19, H - 18); ctx.scale(0.5, 0.5); drawShip(0, 0, 0, 0); ctx.restore(); }
    if (many) text("x" + G.lives, pad + 22, H - 16, 12, "#ffffff", "left", true);
    // weapon slots: number, glyph and level pips; the one in hand is outlined in its colour
    const sx0 = pad + 66, sy = H - 30;
    WEAPONS.forEach((w, i) => {
      const x = sx0 + i * 25, own = P.wl[i] > 0, cur = P.w === i;
      ctx.fillStyle = cur ? "rgba(255,255,255,.16)" : "rgba(0,0,0,.5)"; rr(x, sy, 22, 22, 4); ctx.fill();
      ctx.strokeStyle = cur ? w.col : own ? "rgba(255,255,255,.32)" : "rgba(255,255,255,.1)"; ctx.lineWidth = cur ? 1.8 : 1; ctx.stroke();
      if (own) {
        ctx.globalAlpha = cur ? 1 : 0.6; drawWIcon(i, x + 11, sy + 9.5, w.col);
        ctx.fillStyle = w.col; for (let k = 0; k < P.wl[i]; k++) ctx.fillRect(x + 2.6 + k * 3.5, sy + 18.4, 2.5, 2);
        ctx.globalAlpha = 1;
      }
      text(String(i + 1), x + 11, sy - 6, 7.5, cur ? "#ffffff" : own ? "#9fb0aa" : "#52625d", "center");
    });
    text(WEAPONS[P.w].name, sx0 + 129, H - 23, 9, WEAPONS[P.w].col, "left", true);
    text("LV " + P.wl[P.w], sx0 + 129, H - 12, 8, "#9fb0aa");
    // timed power-ups
    let y = H - 16;
    const bar = (label, v, max, col) => {
      text(label, W - pad - 66, y, 9, col, "right");
      ctx.fillStyle = "rgba(255,255,255,.14)"; ctx.fillRect(W - pad - 60, y - 3, 60, 6);
      ctx.fillStyle = col; ctx.fillRect(W - pad - 60, y - 3, 60 * clamp(v / max, 0, 1), 6); y -= 14;
    };
    if (P.shield) bar("SHIELD", 1, 1, PICKUPS.cap.col);
    if (P.rapid > 0) bar("OVERCLOCK", P.rapid, 12, PICKUPS.xtal.col);
    if (P.spread > 0) bar("SPREAD", P.spread, 12, PICKUPS.coil.col);
    // boss bar
    const b = G.boss;
    if (b && !b.gone) {
      const bw = Math.min(W - 60, 380), bx = (W - bw) / 2, by = 50;
      text(b.name, W / 2, by - 9, 10, "#f0d8ff", "center", true);
      ctx.fillStyle = "rgba(0,0,0,.6)"; rr(bx - 2, by - 2, bw + 4, 11, 3); ctx.fill();
      ctx.fillStyle = b.phase === 3 ? "#e5534b" : b.phase === 2 ? "#e5a04b" : "#b48cf2"; ctx.fillRect(bx, by, bw * (b.hp / b.max), 7);
      ctx.fillStyle = "rgba(255,255,255,.5)"; for (const f of [0.3, 0.62]) ctx.fillRect(bx + bw * f, by - 1, 1.5, 9);
    }
  }
  function panel(y, hh) { ctx.fillStyle = "rgba(6,12,10,.78)"; ctx.fillRect(0, y, W, hh); ctx.fillStyle = accent; ctx.globalAlpha = 0.5; ctx.fillRect(0, y, W, 1); ctx.fillRect(0, y + hh - 1, W, 1); ctx.globalAlpha = 1; }
  function fitText(s, x, y, size, col, maxW) {
    ctx.font = `bold ${size}px ${mono}`; const w = ctx.measureText(s).width;
    text(s, x, y, w > maxW ? Math.floor((size * maxW) / w) : size, col, "center", true);
  }
  function drawTitle() {
    const cx = W / 2, top = Math.max(0, (H - BASE_H) / 2);
    ctx.fillStyle = "rgba(4,8,7,.5)"; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 7; i++) { // a patrol passing behind the logo
      const x = ((T * 46 + i * 90) % (W + 120)) - 60;
      drawFoe(["bug", "glitch", "fork", "virus", "firewall", "ransom", "trojan"][i], x, top + 62 + Math.sin(T * 2 + i) * 8, T + i, false, i + 1, { sa: T * 1.6 + i });
    }
    fitText("BUG BOUNTY", cx + 2, top + 132, 58, "rgba(111,224,224,.35)", W - 40);
    fitText("BUG BOUNTY", cx, top + 130, 58, "#ffffff", W - 40);
    ctx.fillStyle = accent; ctx.fillRect(cx - 120, top + 164, 240, 2);
    text("clear the board, collect the bounty", cx, top + 182, 12, accent, "center");
    drawShip(cx, top + 232 + Math.sin(T * 2.2) * 4, Math.sin(T * 1.1) * 0.5);

    panel(top + 272, 96);
    const rows = [["MOVE", "arrows / WASD  ·  mouse  ·  drag"], ["FIRE", "Space  ·  hold button  ·  auto on touch"],
      ["WEAPON", "1-5  ·  Q / E  ·  wheel  ·  touch button"], ["PAUSE", "P or Esc        SOUND  M"]];
    rows.forEach(([k, v], i) => { text(k, cx - 160, top + 292 + i * 19, 11, accent, "left", true); text(v, cx - 100, top + 292 + i * 19, 11, "#dfe8e4"); });

    const kinds = Object.keys(PICKUPS), sp = Math.min(92, (W - 24) / kinds.length), mw = 1 + (Math.floor(T / 1.2) % 4);
    kinds.forEach((k, i) => {
      const x = cx + (i - (kinds.length - 1) / 2) * sp, col = k === "mod" ? WEAPONS[mw].col : PICKUPS[k].col;
      drawPickup(k, x, top + 404, T + i, mw);
      const [a, b] = PICKUPS[k].hint.split(": ");
      text(a, x, top + 430, 9.5, col, "center"); text(b, x, top + 443, 9.5, "#9fb0aa", "center");
    });
    WEAPONS.forEach((w, i) => { // the five weapons
      const x = cx + (i - 2) * Math.min(74, (W - 40) / 5);
      drawWIcon(i, x - 24, top + 477, w.col); text(`${i + 1} ${w.name}`, x - 10, top + 478, 9.5, w.col);
    });
    if (Math.sin(T * 4) > -0.3) fitText("PRESS SPACE, CLICK OR TAP TO START", cx, top + 522, 15, "#ffffff", W - 30);
    text(hi > 0 ? `high score ${money(hi)}` : "a boss shows up every fourth wave", cx, top + 550, 11, "#9fb0aa", "center");
  }
  function draw() {
    if (closed) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#050b09"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const k = scale * dpr;
    ctx.setTransform(k, 0, 0, k, ox * dpr, 0);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    const moving = state === "play" || state === "over";
    if (G.shake > 0 && moving) ctx.translate(rnd(-1, 1) * G.shake * 0.6, rnd(-1, 1) * G.shake * 0.6);
    drawBoard();

    if (state === "title") { drawTitle(); ctx.restore(); return; }

    const P = G.P;
    for (const p of G.picks) drawPickup(p.kind, p.x, p.y, p.t, p.w);
    for (const m of G.mines) { // a mine: its lamp blinks faster as the fuse runs down
      const on = Math.sin(m.t * (3 + m.t * 2.4)) > 0;
      ctx.strokeStyle = "#5fd0c0"; ctx.lineWidth = 1.6; ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + m.t; ctx.moveTo(m.x + Math.cos(a) * 8, m.y + Math.sin(a) * 8); ctx.lineTo(m.x + Math.cos(a) * 13, m.y + Math.sin(a) * 13); }
      ctx.stroke();
      ctx.fillStyle = m.flash > 0 ? "#fff" : "#1c2c28"; ctx.beginPath(); ctx.arc(m.x, m.y, 9, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = on ? "#ff4a4a" : "#5a1a1a"; ctx.beginPath(); ctx.arc(m.x, m.y, 3.6, 0, TAU); ctx.fill();
      if (on) { ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(m.x, m.y, 14 + (m.t > 3.2 ? 6 : 0), 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
    }
    for (const e of G.foes) if (e.st !== "wait") {
      if (e.type === "rootkit") ctx.globalAlpha = clamp(e.vis, 0.07, 1);
      drawFoe(e.type, e.x, e.y, e.t, e.flash > 0, e.id, e);
      ctx.globalAlpha = 1;
    }
    if (G.boss && !G.boss.gone) drawBoss(G.boss);

    // the laser beam
    if (G.beam && state !== "over") {
      const bm = G.beam, f = 0.82 + Math.sin(T * 70) * 0.18, hgt = bm.y0 - bm.y1;
      ctx.fillStyle = "rgba(127,232,255,.2)"; ctx.fillRect(bm.x - bm.hw * 2.4 * f, bm.y1, bm.hw * 4.8 * f, hgt);
      ctx.fillStyle = "rgba(127,232,255,.75)"; ctx.fillRect(bm.x - bm.hw * f, bm.y1, bm.hw * 2 * f, hgt);
      ctx.fillStyle = "#ffffff"; ctx.fillRect(bm.x - bm.hw * 0.4, bm.y1, bm.hw * 0.8, hgt);
      ctx.fillStyle = "rgba(191,244,255,.8)"; ctx.beginPath(); ctx.arc(bm.x, bm.y1, bm.hw * 2 + 2 + Math.sin(T * 50) * 2, 0, TAU); ctx.arc(bm.x, bm.y0, bm.hw + 3, 0, TAU); ctx.fill();
    }
    // arc bolts: redrawn jagged every frame so they flicker
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    for (const bo of G.bolts) {
      ctx.beginPath();
      bo.pts.forEach(([x, y], i) => {
        if (!i) return ctx.moveTo(x, y);
        const [px, py] = bo.pts[i - 1], d = Math.hypot(x - px, y - py), n = Math.max(1, Math.round(d / 16));
        for (let k = 1; k <= n; k++) { const u = k / n, j = k === n ? 0 : 7; ctx.lineTo(px + (x - px) * u + rnd(-j, j), py + (y - py) * u + rnd(-j, j)); }
      });
      ctx.globalAlpha = clamp(bo.life / 0.11, 0, 1);
      ctx.strokeStyle = "rgba(201,166,255,.55)"; ctx.lineWidth = 6; ctx.stroke();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.8; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // solder shots, probes and pulse waves
    ctx.fillStyle = "rgba(255,190,90,.35)";
    for (const s of G.shots) if (!s.hom && !s.wave) { ctx.beginPath(); ctx.ellipse(s.x, s.y, 4.5, 9, Math.atan2(s.vx, -s.vy), 0, TAU); ctx.fill(); }
    ctx.fillStyle = "#fff6d8";
    for (const s of G.shots) if (!s.hom && !s.wave) { ctx.beginPath(); ctx.ellipse(s.x, s.y, 1.8, 6, Math.atan2(s.vx, -s.vy), 0, TAU); ctx.fill(); }
    for (const s of G.shots) {
      if (s.hom) {
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(s.vy, s.vx));
        ctx.fillStyle = "rgba(155,231,160,.3)"; ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.fill();
        ctx.fillStyle = "#9be7a0"; ctx.beginPath(); ctx.moveTo(-7, -4.5); ctx.lineTo(-3, 0); ctx.lineTo(-7, 4.5); ctx.lineTo(-5, 0); ctx.fill(); ctx.fillRect(-5, -1.6, 9, 3.2);
        ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.moveTo(3, -2.6); ctx.lineTo(9, 0); ctx.lineTo(3, 2.6); ctx.fill();
        ctx.restore();
      } else if (s.wave) {
        const a = clamp(1.2 - s.t * 0.7, 0.35, 1);
        for (const [lw, c, off] of [[10, `rgba(255,154,208,${0.3 * a})`, 0], [4.5, `rgba(255,154,208,${a})`, 0], [1.8, `rgba(255,255,255,${a})`, 0], [2.5, `rgba(255,154,208,${0.45 * a})`, 10], [1.5, `rgba(255,154,208,${0.25 * a})`, 19]]) {
          ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath();
          ctx.moveTo(s.x - s.w, s.y + 9 + off); ctx.quadraticCurveTo(s.x, s.y - 11 + off, s.x + s.w, s.y + 9 + off); ctx.stroke();
        }
      }
    }
    // enemy fire: a diamond with a halo
    for (const b of G.ebul) {
      ctx.globalAlpha = 0.3; ctx.fillStyle = b.col; ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 4 + Math.sin(b.t * 16) * 1, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1; ctx.beginPath(); ctx.moveTo(b.x, b.y - b.r - 1.5); ctx.lineTo(b.x + b.r + 1.5, b.y); ctx.lineTo(b.x, b.y + b.r + 1.5); ctx.lineTo(b.x - b.r - 1.5, b.y); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.45, 0, TAU); ctx.fill();
    }
    if (P.dead <= 0) {
      drawShip(P.x, P.y, P.tilt, 1, P.inv > 0 && Math.floor(T * 14) % 2 ? 0.35 : 1);
      if (P.shield) {
        ctx.strokeStyle = PICKUPS.cap.col; ctx.lineWidth = 2; ctx.globalAlpha = 0.6 + Math.sin(T * 6) * 0.25; ctx.beginPath(); ctx.arc(P.x, P.y - 2, 25, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 0.12; ctx.fillStyle = PICKUPS.cap.col; ctx.fill(); ctx.globalAlpha = 1;
      }
    }
    for (const p of G.parts) {
      const a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a; ctx.fillStyle = ctx.strokeStyle = p.col;
      if (p.ring) { ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, p.sz + (1 - a) * 30, 0, TAU); ctx.stroke(); }
      else if (p.sq) ctx.fillRect(p.x - p.sz / 2, p.y - p.sz / 2, p.sz, p.sz);
      else { ctx.beginPath(); ctx.arc(p.x, p.y, p.sz * a, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    for (const t of G.texts) { ctx.globalAlpha = clamp(t.life * 2, 0, 1); text(t.s, clamp(t.x, 40, W - 40), t.y, t.size, t.col, "center", true); }
    ctx.globalAlpha = 1;
    ctx.restore(); // end of shake + clip

    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    if (G.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${clamp(G.flash, 0, 0.5)})`; ctx.fillRect(0, 0, W, H); }
    drawHud();
    if (G.banner && state !== "over") {
      const bn = G.banner, a = clamp(Math.min(bn.t * 4, 1), 0, 1);
      ctx.globalAlpha = a * (bn.warn ? 0.65 + Math.sin(T * 14) * 0.35 : 1);
      fitText(bn.big, W / 2, H * 0.4, 32, bn.warn ? "#ff6b6b" : "#ffffff", W - 40);
      ctx.globalAlpha = a; text(bn.small, W / 2, H * 0.4 + 30, 12, bn.warn ? "#ffc0c0" : accent, "center");
      ctx.globalAlpha = 1;
    }
    if (state === "pause") {
      ctx.fillStyle = "rgba(4,8,7,.62)"; ctx.fillRect(0, 0, W, H);
      panel(H / 2 - 56, 112);
      fitText("PAUSED", W / 2, H / 2 - 20, 30, "#ffffff", W - 40);
      text("P, Esc, Space or click to resume", W / 2, H / 2 + 14, 12, accent, "center");
      text("arrows / WASD or mouse to move  ·  M toggles sound", W / 2, H / 2 + 34, 10, "#9fb0aa", "center");
    } else if (state === "over") {
      ctx.fillStyle = `rgba(4,8,7,${clamp(G.overT, 0, 0.62)})`; ctx.fillRect(0, 0, W, H);
      panel(H / 2 - 86, 172);
      fitText("GAME OVER", W / 2, H / 2 - 50, 34, "#ff7a66", W - 40);
      text(`bounty collected  ${money(G.score)}`, W / 2, H / 2 - 12, 14, "#ffffff", "center", true);
      text(`reached wave ${G.wave}`, W / 2, H / 2 + 10, 11, "#9fb0aa", "center");
      text(G.newHi ? "new high score!" : `high score ${money(hi)}`, W / 2, H / 2 + 30, 12, G.newHi ? "#ffd166" : accent, "center", G.newHi);
      if (G.overT > 0.8 && Math.sin(T * 4) > -0.3) text("Space, click or tap to play again", W / 2, H / 2 + 60, 12, "#ffffff", "center");
    }
    ctx.restore();
  }

  // ─────────────────────────── loop, sizing, input ───────────────────────────
  const win = os.wm.open({ title: "Bug Bounty", icon: "game", app: ID, body, size: { w: 560, h: 720 }, onResize: fit, onClose: close });
  running = win;
  win.focusInput = () => canvas.focus({ preventScroll: true });

  const active = () => os.wm.focused === win && !win.minimized && !document.hidden;
  function frame(ts) {
    raf = 0;
    if (closed) return;
    const dt = clamp((ts - last) / 1000, 0, 1 / 30); last = ts;
    const on = active();
    if (state === "play" && !on) setPause(true);
    T += state === "pause" ? 0 : dt;
    if (state === "play") update(dt);
    else if (state === "over") { G.overT += dt; if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 30); if (G.flash > 0) G.flash -= dt; updFx(dt); }
    draw();
    if (state === "pause" || !on) return; // asleep until kick()
    raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && !closed) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  function fit() {
    if (closed) return;
    const cw = body.clientWidth, ch = body.clientHeight;
    if (!cw || !ch) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    scale = ch / BASE_H; H = BASE_H;
    if (cw / scale < MIN_W) { scale = cw / MIN_W; H = ch / scale; }
    W = clamp(cw / scale, MIN_W, MAX_W);
    ox = (cw - W * scale) / 2;
    const pw = Math.round(cw * dpr), phh = Math.round(ch * dpr);
    if (canvas.width !== pw || canvas.height !== phh) { canvas.width = pw; canvas.height = phh; }
    const cs = getComputedStyle(body);
    accent = cs.getPropertyValue("--accent").trim() || accent;
    mono = cs.getPropertyValue("--mono").trim() || mono;
    G.P.x = clamp(G.P.x, 16, W - 16); G.P.y = clamp(G.P.y, H * 0.3, H - 26);
    if (state === "title") { G.P.x = W / 2; G.P.y = H - 70; }
    draw(); kick();
  }

  const KEYMAP = { arrowleft: "left", a: "left", arrowright: "right", d: "right", arrowup: "up", w: "up", arrowdown: "down", s: "down", " ": "fire", spacebar: "fire" };
  function onKeyDown(e) {
    if (os.wm.focused !== win || win.minimized || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.target?.closest?.("input, textarea, select, [contenteditable]")) return;
    const k = e.key.toLowerCase(), m = KEYMAP[k];
    if (k === "m") { e.preventDefault(); if (!e.repeat) setMuted(!muted); return; }
    if (state === "play" && k.length === 1 && !e.repeat) {
      if (k >= "1" && k <= String(WEAPONS.length)) { e.preventDefault(); setWeapon(+k - 1); return; }
      if (k === "q" || k === "e") { e.preventDefault(); cycleWeapon(k === "q" ? -1 : 1); return; }
    }
    if (k === "p" || k === "escape") {
      if (state === "play" || state === "pause") { e.preventDefault(); if (!e.repeat) setPause(state === "play"); }
      return;
    }
    if (!m && k !== "enter") return;
    e.preventDefault();
    if (e.repeat) return;
    if (state === "title" || (state === "over" && G.overT > 0.8)) { if (m === "fire" || k === "enter") startGame(); return; }
    if (state === "pause") { if (m === "fire" || k === "enter") setPause(false); return; }
    if (m) { keys.add(m); if (m !== "fire") ptr.mode = "keys"; }
    kick();
  }
  function onKeyUp(e) { const m = KEYMAP[e.key.toLowerCase()]; if (m) keys.delete(m); }
  const onBlur = () => { keys.clear(); ptr.fire = false; };
  const onVis = () => { if (document.hidden) setPause(true); else kick(); };
  const toWorld = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left - ox) / scale, (e.clientY - r.top) / scale]; };
  function onDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault(); canvas.focus({ preventScroll: true });
    audio();
    if (state === "title" || (state === "over" && G.overT > 0.8)) { startGame(); if (e.pointerType !== "touch") return; }
    else if (state === "pause") { setPause(false); if (e.pointerType !== "touch") return; }
    else if (state !== "play") return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* gone already */ }
    const [x, y] = toWorld(e);
    if (e.pointerType === "touch") { ptr.mode = "touch"; wpnBtn.style.display = "block"; ptr.id = e.pointerId; ptr.sx = x; ptr.sy = y; ptr.px = G.P.x; ptr.py = G.P.y; ptr.tx = G.P.x; ptr.ty = G.P.y; }
    else { ptr.mode = "mouse"; ptr.fire = true; ptr.tx = x; ptr.ty = y - 6; }
  }
  function onMove(e) {
    if (state !== "play") return;
    const [x, y] = toWorld(e);
    if (e.pointerType === "touch") {
      if (ptr.id !== e.pointerId) return;
      ptr.tx = clamp(ptr.px + (x - ptr.sx) * 1.2, 16, W - 16); ptr.ty = clamp(ptr.py + (y - ptr.sy) * 1.2, H * 0.3, H - 26);
    } else { ptr.mode = "mouse"; ptr.tx = x; ptr.ty = y - 6; }
  }
  function onUp(e) {
    if (e.pointerType === "touch") { if (ptr.id === e.pointerId) ptr.id = null; }
    else ptr.fire = false;
  }
  const onCtx = (e) => e.preventDefault();
  let lastWheel = 0;
  function onWheel(e) {
    if (state !== "play") return;
    e.preventDefault();
    if (e.timeStamp - lastWheel < 110 || !e.deltaY) return;
    lastWheel = e.timeStamp; cycleWeapon(e.deltaY > 0 ? 1 : -1);
  }
  const onWpn = (e) => { e.preventDefault(); if (state === "play") cycleWeapon(1); };
  const onWake = () => setTimeout(kick, 0);
  const onMute = () => { audio(); setMuted(!muted); canvas.focus({ preventScroll: true }); };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  document.addEventListener("visibilitychange", onVis);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("contextmenu", onCtx);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  wpnBtn.addEventListener("pointerdown", onWpn);
  win.el.addEventListener("pointerdown", onWake, true);
  win.el.addEventListener("focusin", onWake);
  muteBtn.addEventListener("click", onMute);
  const ro = new ResizeObserver(fit); ro.observe(body);
  // The window manager has no focus event, so a slow tick notices focus changes: it pauses a
  // game whose window lost focus and wakes the title screen when the window comes back.
  const watch = setInterval(() => { if (state === "play" && !active()) setPause(true); else if (state !== "pause" && active()) kick(); }, 400);
  const musicTimer = setInterval(music, 60);

  function close() {
    if (closed) return;
    closed = true; running = null;
    cancelAnimationFrame(raf); raf = 0;
    clearInterval(watch); clearInterval(musicTimer); ro.disconnect();
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    document.removeEventListener("visibilitychange", onVis);
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("pointercancel", onUp);
    canvas.removeEventListener("contextmenu", onCtx);
    canvas.removeEventListener("wheel", onWheel);
    wpnBtn.removeEventListener("pointerdown", onWpn);
    win.el.removeEventListener("pointerdown", onWake, true);
    win.el.removeEventListener("focusin", onWake);
    muteBtn.removeEventListener("click", onMute);
    saveHi();
    try { ac?.close(); } catch { /* closed already */ }
    ac = null;
  }

  setMuted(muted);
  fit();
  setTimeout(() => { if (!closed) { fit(); canvas.focus({ preventScroll: true }); } }, 60);
  return win;
}
