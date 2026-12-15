// BUG BOUNTY: an original arcade shoot-'em-up. A soldering-iron probe flies over a circuit
// board and clears out swarms of software bugs, glitches and malware; every fourth wave is
// a boss (a firmware worm, then a corrupted-memory blob). Everything is drawn on one canvas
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
};
const PICKUPS = {
  chip: { label: "WEAPON UP", hint: "chip: weapon +1", col: "#9be7c4", w: 30 },
  coil: { label: "SPREAD SHOT", hint: "coil: spread", col: "#e0a070", w: 20 },
  xtal: { label: "OVERCLOCK", hint: "crystal: rapid", col: "#c9d4e0", w: 20 },
  cap: { label: "SHIELD", hint: "capacitor: shield", col: "#6fb8ec", w: 22 },
  fuse: { label: "EXTRA LIFE", hint: "fuse: 1-up", col: "#f0e68c", w: 4 },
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
  const body = h("div", { class: "bugbounty", style: "flex:1;position:relative;min-height:0;background:#08110f;overflow:hidden;user-select:none" }, canvas, muteBtn);
  const ctx = canvas.getContext("2d");

  let closed = false, raf = 0, last = 0;
  let W = 480, H = BASE_H, scale = 1, dpr = 1, ox = 0;
  let accent = "#c5a07c", mono = "monospace";
  let hi = +(localStorage.getItem(HI_KEY) || 0) || 0;
  let muted = localStorage.getItem(MUTE_KEY) === "1";
  let debug = {};
  try { debug = JSON.parse(sessionStorage.getItem(DEBUG_KEY) || "{}") || {}; } catch { debug = {}; }

  // ─────────────────────────── audio ───────────────────────────
  let ac = null, master = null, sfxBus = null, musBus = null, noiseBuf = null, musNext = 0, musStep = 0, lastShot = 0;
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
    hit() { tone("square", 240, 120, 0.05, 0.05); },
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
      chain: 0, chainT: 0, diveCd: 3, fireCd: 2, fcy: 78, fw: 300, dropPity: 0, boss: null, banner: null,
      P: { x: W / 2, y: H - 70, wlvl: 1, spread: 0, rapid: 0, shield: false, inv: 2, dead: 0, cd: 0, tilt: 0 },
      shots: [], ebul: [], foes: [], picks: [], parts: [], texts: [],
    };
  }
  const mult = () => 1 + Math.min(4, Math.floor(G.chain / 8));

  function startGame() {
    audio(); ac?.resume?.();
    G = newGame();
    if (debug.wlvl) G.P.wlvl = clamp(debug.wlvl | 0, 1, 5);
    state = "play"; keys.clear(); ptr.fire = false;
    sfx.start();
    startWave(debug.wave > 1 ? debug.wave | 0 : 1);
    kick();
  }
  function setPause(p) {
    if (p && state === "play") { state = "pause"; keys.clear(); ptr.fire = false; ac?.suspend?.(); draw(); }
    else if (!p && state === "pause") { state = "play"; ac?.resume?.(); kick(); }
  }
  function gameOver() {
    state = "over"; G.overT = 0;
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
  function pickType(n, rank, i) {
    if (n >= 6 && rank < 0.2 && i % 3 === 1) return "ransom";
    if (n >= 3 && rank < 0.34) return "virus";
    if (n >= 2 && rank < 0.67 && (n >= 5 || i % 2 === 0)) return "glitch";
    return "bug";
  }
  function makeFoe(type, n) {
    const d = TYPES[type], tier = Math.floor((n - 1) / 4);
    return { id: nextId++, type, hp: d.hp + (type === "bug" ? Math.floor(tier / 2) : tier), r: d.r, x: -99, y: -99, st: "wait", t: rnd(10), flash: 0,
      delay: 0, et: 0, edur: 1.5, p0: [0, 0], p1: [0, 0], fx: 0, fy: 0, ra: null, rr: 0, rs: 0, rcx: 0,
      dv: "", dt: 0, ang: 0, dir: 1, spd: 230 + Math.min(tier, 4) * 22, shot: false, ph: rnd(TAU), dived: false };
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
    const style = idx % 3;
    slots.forEach((s, i) => {
      const e = makeFoe(pickType(n, s.rank, i), n);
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
    e.dv = e.type === "virus" ? "charge" : e.type === "glitch" ? "zig" : "swoop";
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
      } else { // charge: shiver in place, then go straight for where the player was
        if (e.dt < 0.6) { e.x = sx + rnd(-2.5, 2.5); e.y = sy + rnd(-2.5, 2.5); e.ang = aim(e.x, e.y); e.flash = e.dt % 0.2 < 0.1 ? 0.03 : 0; return; }
        spd = 400 + Math.min(G.wave, 12) * 6;
      }
      e.x += Math.cos(e.ang) * spd * dt; e.y += Math.sin(e.ang) * spd * dt;
      if (e.y > H + 40 || e.x < -70 || e.x > W + 70 || e.y < -120) { e.x = sx; e.y = -40; e.st = "return"; }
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
      const divers = formed.filter((e) => e.type !== "ransom");
      const cnt = 1 + (n >= 5 && rnd() < 0.45 ? 1 : 0) + (n >= 9 && rnd() < 0.45 ? 1 : 0);
      for (let i = 0; i < cnt && divers.length; i++) startDive(divers.splice(Math.floor(rnd(divers.length)), 1)[0]);
    }
    G.fireCd -= dt;
    if (G.fireCd <= 0 && formed.length) {
      G.fireCd = Math.max(0.4, 1.7 - n * 0.07) * rnd(0.6, 1.4);
      const e = formed[Math.floor(rnd(formed.length))], s = bspd();
      if (e.type === "virus") ebullet(e.x, e.y, aim(e.x, e.y), s + 20, "#ff6b8b");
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
    sfx.wave();
  }

  // ─────────────────────────── bosses ───────────────────────────
  function makeBoss(n) {
    const loop = Math.floor(n / 4) - 1, worm = loop % 2 === 0, max = (worm ? 230 : 270) + loop * 130;
    return { kind: worm ? "worm" : "blob", name: worm ? "WORM.BIN  firmware worm" : "KERNEL PANIC  corrupted memory",
      x: W / 2, y: -90, r: worm ? 24 : 50, hp: max, max, t: 0, intro: 2, phase: 1, flash: 0, dying: 0, gone: false, loop,
      a1: 1.2, a2: 2, a3: 3, hist: [], segs: Array.from({ length: 14 }, (_, i) => ({ x: W / 2, y: -90 - i * 16, r: 19 - i * 0.6 })),
      tx: W / 2, ty: 120, fade: 1, spin: 0 };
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
      if (Math.random() < dt * 22) { const s = b.kind === "worm" && rnd() < 0.7 ? b.segs[Math.floor(rnd(b.segs.length))] : b; burst(s.x + rnd(-30, 30), s.y + rnd(-30, 30), rnd() < 0.5 ? "#ffd166" : "#c79bff", 10); sfx.boom(false); G.shake = Math.max(G.shake, 6); }
      if (b.dying <= 0) {
        burst(b.x, b.y, "#ffffff", 60, 320); burst(b.x, b.y, "#c79bff", 40, 220); sfx.boom(true); G.shake = 16; G.flash = 0.5;
        const pts = 5000 * (b.loop + 1); G.score += pts; popup(b.x, b.y, money(pts), "#ffd166", 20);
        drop(b.x - 30, b.y, "chip"); drop(b.x + 30, b.y, "cap"); drop(b.x, b.y - 20, G.lives < 4 ? "fuse" : "coil");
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
  function hitBoss(b, dmg, x, y) {
    if (b.intro > 0 || b.dying > 0 || b.gone) return;
    b.hp -= dmg; b.flash = 0.06; spark(x, y, "#ffffff", 3); G.score += 5 * mult();
    if (b.hp <= 0) { b.hp = 0; b.dying = 1.7; G.ebul.forEach((q) => spark(q.x, q.y, q.col, 2)); G.ebul.length = 0; }
    else sfx.hit();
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
      const pool = Object.entries(PICKUPS).filter(([k]) => !(k === "fuse" && G.lives >= 5) && !(k === "cap" && G.P.shield));
      let r = rnd(pool.reduce((a, [, v]) => a + v.w, 0));
      for (const [k, v] of pool) { r -= v.w; if (r <= 0) { kind = k; break; } }
    }
    G.picks.push({ x: clamp(x, 20, W - 20), y, kind: kind || "chip", t: rnd(TAU), vy: -70 });
  }
  function killFoe(e) {
    const d = TYPES[e.type], pts = d.pts * (e.st === "dive" ? 2 : 1) * mult();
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
    P.wlvl = Math.max(1, P.wlvl - 1); P.spread = 0; P.rapid = 0; P.dead = 1.1;
    if (G.lives <= 0) { P.dead = 99; gameOver(); }
  }
  function collect(p) {
    const P = G.P, d = PICKUPS[p.kind];
    let label = d.label;
    if (p.kind === "chip") { if (P.wlvl < 5) P.wlvl++; else { G.score += 500; label = "MAX  +$500"; } }
    else if (p.kind === "coil") P.spread = 12;
    else if (p.kind === "xtal") P.rapid = 12;
    else if (p.kind === "cap") P.shield = true;
    else if (p.kind === "fuse") G.lives = Math.min(6, G.lives + 1);
    G.score += 25; popup(p.x, p.y - 14, label, d.col, 13); spark(p.x, p.y, d.col, 12, 200); sfx.pickup();
  }

  // ─────────────────────────── update ───────────────────────────
  function fire() {
    const P = G.P, S = 640, out = [];
    const add = (dx, ang, dmg = 1) => out.push({ x: P.x + dx, y: P.y - 20, vx: Math.sin(ang) * S, vy: -Math.cos(ang) * S, dmg });
    if (P.wlvl === 1) add(0, 0);
    else if (P.wlvl === 2) { add(-6, 0); add(6, 0); }
    else if (P.wlvl === 3) { add(0, 0); add(-8, -0.07); add(8, 0.07); }
    else if (P.wlvl === 4) { add(-6, 0); add(6, 0); add(-10, -0.15); add(10, 0.15); }
    else { add(0, 0, 2); add(-8, -0.04); add(8, 0.04); add(-12, -0.17); add(12, 0.17); }
    if (P.spread > 0) for (const a of [-0.52, -0.33, 0.33, 0.52]) add(Math.sign(a) * 10, a);
    if (G.shots.length < 220) G.shots.push(...out);
    P.cd = P.rapid > 0 ? 0.085 : 0.165;
    sfx.shoot();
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
      const firing = keys.has("fire") || ptr.fire || ptr.mode === "touch";
      if (firing && P.cd <= 0 && G.wst !== "clear") fire();
    }

    director(dt);

    // enemies
    for (const e of G.foes) updFoe(e, dt);

    // player shots
    for (const s of G.shots) {
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.y < -20 || s.x < -20 || s.x > W + 20) { s.dead = true; continue; }
      for (const e of G.foes) {
        if (e.st === "wait" || e.hp <= 0) continue;
        const rr = e.r + 4;
        if (Math.abs(s.x - e.x) < rr && Math.abs(s.y - e.y) < rr + 4) {
          s.dead = true; e.hp -= s.dmg; e.flash = 0.07; spark(s.x, s.y, "#fff3c0", 3);
          if (e.hp <= 0) killFoe(e); else sfx.hit();
          break;
        }
      }
      const b = G.boss;
      if (!s.dead && b && !b.gone) {
        if (Math.hypot(s.x - b.x, s.y - b.y) < b.r + 4) { s.dead = true; hitBoss(b, s.dmg * (b.kind === "worm" ? 1.5 : 1), s.x, s.y); }
        else if (b.kind === "worm") for (const sg of b.segs) if (Math.hypot(s.x - sg.x, s.y - sg.y) < sg.r + 3) { s.dead = true; hitBoss(b, s.dmg, s.x, s.y); break; }
      }
    }
    G.shots = G.shots.filter((s) => !s.dead);
    G.foes = G.foes.filter((e) => e.hp > 0);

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
      if (b && !b.gone && b.dying <= 0) {
        if (Math.hypot(b.x - P.x, b.y - P.y) < b.r + 8) hurtPlayer();
        else if (b.kind === "worm") for (const sg of b.segs) if (Math.hypot(sg.x - P.x, sg.y - P.y) < sg.r + 6) { hurtPlayer(); break; }
      }
    }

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

  function drawFoe(type, x, y, t, flash, id = 1) {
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
  function drawPickup(kind, x, y, t) {
    const col = PICKUPS[kind].col;
    ctx.save(); ctx.translate(x, y);
    ctx.globalAlpha = 0.22 + Math.sin(t * 6) * 0.08; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 17, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.stroke();
    ctx.rotate(Math.sin(t * 2.4) * 0.2);
    if (kind === "chip") {
      ctx.fillStyle = "#c8ccd0"; for (let i = -1; i <= 1; i++) { ctx.fillRect(-11, i * 5 - 1.2, 22, 2.4); ctx.fillRect(i * 5 - 1.2, -11, 2.4, 22); }
      ctx.fillStyle = "#16201d"; rr(-8, -8, 16, 16, 2); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-1, -4.5, 2, 9); ctx.fillRect(-4.5, -1, 9, 2);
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
    for (let i = 0; i < G.lives; i++) { ctx.save(); ctx.translate(pad + 8 + i * 19, H - 18); ctx.scale(0.5, 0.5); drawShip(0, 0, 0, 0); ctx.restore(); }
    const wx = pad + 8 + Math.max(3, G.lives) * 19 + 6;
    text("WPN", wx, H - 16, 9, "#8fa8a0");
    for (let i = 0; i < 5; i++) { ctx.fillStyle = i < P.wlvl ? accent : "rgba(255,255,255,.16)"; ctx.fillRect(wx + 24 + i * 8, H - 21, 5, 10); }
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
      drawFoe(["bug", "glitch", "bug", "virus", "bug", "ransom", "glitch"][i], x, top + 62 + Math.sin(T * 2 + i) * 8, T + i, false, i + 1);
    }
    fitText("BUG BOUNTY", cx + 2, top + 132, 58, "rgba(111,224,224,.35)", W - 40);
    fitText("BUG BOUNTY", cx, top + 130, 58, "#ffffff", W - 40);
    ctx.fillStyle = accent; ctx.fillRect(cx - 120, top + 164, 240, 2);
    text("clear the board, collect the bounty", cx, top + 182, 12, accent, "center");
    drawShip(cx, top + 232 + Math.sin(T * 2.2) * 4, Math.sin(T * 1.1) * 0.5);

    panel(top + 276, 96);
    const rows = [["MOVE", "arrows / WASD  ·  mouse  ·  drag"], ["FIRE", "Space  ·  hold button  ·  auto on touch"], ["PAUSE", "P or Esc"], ["SOUND", "M"]];
    rows.forEach(([k, v], i) => { text(k, cx - 150, top + 296 + i * 19, 11, accent, "left", true); text(v, cx - 96, top + 296 + i * 19, 11, "#dfe8e4"); });

    const kinds = Object.keys(PICKUPS), sp = Math.min(96, (W - 30) / kinds.length);
    kinds.forEach((k, i) => {
      const x = cx + (i - (kinds.length - 1) / 2) * sp;
      drawPickup(k, x, top + 412, T + i);
      const [a, b] = PICKUPS[k].hint.split(": ");
      text(a, x, top + 438, 9.5, PICKUPS[k].col, "center"); text(b, x, top + 451, 9.5, "#9fb0aa", "center");
    });
    if (Math.sin(T * 4) > -0.3) fitText("PRESS SPACE, CLICK OR TAP TO START", cx, top + 510, 15, "#ffffff", W - 30);
    text(hi > 0 ? `high score ${money(hi)}` : "a boss shows up every fourth wave", cx, top + 540, 11, "#9fb0aa", "center");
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
    for (const p of G.picks) drawPickup(p.kind, p.x, p.y, p.t);
    for (const e of G.foes) if (e.st !== "wait") drawFoe(e.type, e.x, e.y, e.t, e.flash > 0, e.id);
    if (G.boss && !G.boss.gone) drawBoss(G.boss);

    // solder shots
    ctx.fillStyle = "rgba(255,190,90,.35)";
    for (const s of G.shots) { ctx.beginPath(); ctx.ellipse(s.x, s.y, 4.5, 9, Math.atan2(s.vx, -s.vy), 0, TAU); ctx.fill(); }
    ctx.fillStyle = "#fff6d8";
    for (const s of G.shots) { ctx.beginPath(); ctx.ellipse(s.x, s.y, 1.8, 6, Math.atan2(s.vx, -s.vy), 0, TAU); ctx.fill(); }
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
    if (e.pointerType === "touch") { ptr.mode = "touch"; ptr.id = e.pointerId; ptr.sx = x; ptr.sy = y; ptr.px = G.P.x; ptr.py = G.P.y; ptr.tx = G.P.x; ptr.ty = G.P.y; }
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
