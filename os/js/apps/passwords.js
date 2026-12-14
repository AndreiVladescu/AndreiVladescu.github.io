// Password and passphrase generator. Everything is generated locally with the browser's
// cryptographic random number generator (crypto.getRandomValues), without modulo bias;
// nothing leaves the page. Passphrases use EFF's long Diceware list (7,776 words,
// ~12.9 bits each; CC BY 3.0 US, Electronic Frontier Foundation).
import { h, icon } from "../util.js";

const WORDS_URL = new URL("../../data/eff-wordlist.txt", import.meta.url).href;
let words = null;

/** Uniform random integer in [0, n). */
function rand(n) {
  const lim = Math.floor(0x100000000 / n) * n, b = new Uint32Array(1);
  do crypto.getRandomValues(b); while (b[0] >= lim);
  return b[0] % n;
}
const pick = (s) => s[rand(s.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const SETS = {
  lower: "abcdefghijklmnopqrstuvwxyz", upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", digits: "0123456789",
  symbols: "!#$%&()*+,-./:;<=>?@[]^_{|}~",
};
const SIMILAR = /[Il1O0o]/g;

export function launchPasswords(os) {
  const st = { mode: "password", len: 20, lower: true, upper: true, digits: true, symbols: true, similar: false, nwords: 6, sep: "-", cap: false, num: false, pin: 6 };
  const out = h("div", { class: "pw-out", "aria-live": "polite" });
  const meter = h("div", { class: "pw-meter" }, h("i"));
  const info = h("div", { class: "pw-info" });
  const opts = h("div", { class: "pw-opts" });
  const tab = (id, label) => h("button", { class: "pw-tab", role: "tab", "data-m": id, onclick: () => { st.mode = id; draw(); gen(); } }, label);
  const tabs = h("div", { class: "pw-tabs", role: "tablist" }, tab("password", "Password"), tab("passphrase", "Passphrase"), tab("pin", "PIN"));
  const copyBtn = h("button", { class: "btn primary", onclick: copy }, h("span", { html: icon("file", 14) }), " Copy");
  const body = h("div", { class: "pw" }, tabs, out, meter, info,
    h("div", { class: "pw-actions" }, copyBtn, h("button", { class: "btn", onclick: () => gen() }, h("span", { html: icon("reload", 14) }), " New")),
    opts, h("p", { class: "pw-note" }, "Generated in this browser with crypto.getRandomValues; nothing is sent anywhere. Passphrase words: EFF's long Diceware list."));
  const win = os.wm.open({ title: "Password Generator", icon: "lock", app: "passwords", body, size: { w: 520, h: 560 } });

  let value = "";
  async function gen() {
    let bits = 0;
    if (st.mode === "password") {
      const sets = ["lower", "upper", "digits", "symbols"].filter((k) => st[k]).map((k) => st.similar ? SETS[k].replace(SIMILAR, "") : SETS[k]);
      if (!sets.length) { value = ""; } else {
        const all = sets.join("");
        // one from each chosen set, the rest from all of them, then shuffled
        const chars = sets.map((s) => pick(s));
        while (chars.length < st.len) chars.push(pick(all));
        value = shuffle(chars.slice(0, st.len)).join("");
        bits = st.len * Math.log2(all.length);
      }
    } else if (st.mode === "passphrase") {
      if (!words) { out.textContent = "…"; words = (await (await fetch(WORDS_URL)).text()).trim().split("\n"); }
      const ws = Array.from({ length: st.nwords }, () => pick(words)).map((w) => st.cap ? w[0].toUpperCase() + w.slice(1) : w);
      if (st.num) { const i = rand(ws.length); ws[i] += rand(10); bits += Math.log2(10 * ws.length); }
      value = ws.join(st.sep);
      bits += st.nwords * Math.log2(words.length);
    } else {
      value = Array.from({ length: st.pin }, () => rand(10)).join("");
      bits = st.pin * Math.log2(10);
    }
    out.textContent = value || "Pick at least one character set";
    out.classList.toggle("words", st.mode === "passphrase");
    const strength = bits < 40 ? ["weak", "#e01b24"] : bits < 64 ? ["fair", "#e5a50a"] : bits < 90 ? ["strong", "#57e389"] : ["very strong", "#33d17a"];
    meter.firstChild.style.width = Math.min(100, bits / 1.28) + "%";
    meter.firstChild.style.background = strength[1];
    // offline guessing at 10^12 guesses a second, on average half the space
    const secs = Math.pow(2, bits - 1) / 1e12;
    info.textContent = value ? `${Math.round(bits)} bits of entropy · ${strength[0]} · ${crack(secs)} on average at a trillion guesses a second` : "";
  }
  function crack(s) {
    if (s < 1) return "under a second";
    const u = [["years", 31557600], ["days", 86400], ["hours", 3600], ["minutes", 60], ["seconds", 1]];
    for (const [n, k] of u) if (s >= k) {
      const v = s / k;
      if (n === "years" && v >= 1e6) return v >= 1e15 ? "longer than the age of the universe" : `${(v / 1e6).toFixed(v < 1e7 ? 1 : 0)} million years`;
      return `${Math.round(v).toLocaleString()} ${n}`;
    }
  }
  async function copy() {
    if (!value) return;
    try { await navigator.clipboard.writeText(value); copyBtn.lastChild.textContent = " Copied"; setTimeout(() => (copyBtn.lastChild.textContent = " Copy"), 1200); }
    catch { const r = document.createRange(); r.selectNodeContents(out); getSelection().removeAllRanges(); getSelection().addRange(r); }
  }

  const slider = (key, label, min, max) => {
    const val = h("b", {}, st[key]);
    return h("label", { class: "pw-row" }, h("span", {}, label), h("input", { type: "range", min, max, value: st[key],
      oninput: (e) => { st[key] = +e.target.value; val.textContent = st[key]; gen(); } }), val);
  };
  const check = (key, label) => h("label", { class: "pw-check" }, h("input", { type: "checkbox", checked: st[key] || null, onchange: (e) => { st[key] = e.target.checked; gen(); } }), label);
  function draw() {
    tabs.querySelectorAll(".pw-tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.m === st.mode)));
    if (st.mode === "password") opts.replaceChildren(slider("len", "Length", 6, 64),
      h("div", { class: "pw-checks" }, check("lower", "a–z"), check("upper", "A–Z"), check("digits", "0–9"), check("symbols", "!#$%…"), check("similar", "Avoid look-alikes (Il1O0o)")));
    else if (st.mode === "passphrase") opts.replaceChildren(slider("nwords", "Words", 3, 12),
      h("label", { class: "pw-row" }, h("span", {}, "Separator"), h("select", { onchange: (e) => { st.sep = e.target.value; gen(); } },
        ...[["-", "hyphen"], [" ", "space"], [".", "dot"], ["_", "underscore"], ["", "none"]].map(([v, t]) => h("option", { value: v, selected: st.sep === v || null }, t)))),
      h("div", { class: "pw-checks" }, check("cap", "Capitalise"), check("num", "Add a digit")));
    else opts.replaceChildren(slider("pin", "Digits", 4, 12));
  }
  draw();
  gen();
  return win;
}
