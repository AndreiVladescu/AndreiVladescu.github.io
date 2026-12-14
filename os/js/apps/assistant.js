// AI assistant: Qwen3-0.6B (or the optional 1.7B) running locally in the visitor's browser via WebLLM (WebGPU).
// It only ever sees the public knowledge base from kb.js. Without WebGPU it falls
// back to plain search over the same facts.
import { h, icon, esc, markdown } from "../util.js";
import { DESKTOP, HOME } from "../vfs.js";
import { webgpuHelpHtml } from "../webgpu-help.js";

const WEBLLM = "https://esm.run/@mlc-ai/web-llm@0.2.89";
const MODELS = {
  fast: { name: "Qwen3-0.6B", label: "Fast · Qwen3-0.6B", size: "about 340 MB", f16: "Qwen3-0.6B-q4f16_1-MLC", f32: "Qwen3-0.6B-q4f32_1-MLC" },
  smart: { name: "Qwen3-1.7B", label: "Smarter · Qwen3-1.7B", size: "about 940 MB", f16: "Qwen3-1.7B-q4f16_1-MLC", f32: "Qwen3-1.7B-q4f32_1-MLC" },
};
const PICK = "ai.model";
const picked = () => (MODELS[localStorage.getItem(PICK)] ? localStorage.getItem(PICK) : "fast");
const SUGGEST = [
  "What does Andrei work on?",
  "How did he get root on the Hikvision tablet?",
  "Why did he put Linux on a broken Kindle?",
  "What is LibrePLC32?",
  "How many electronics projects has he done?",
  "How can I contact him?",
];
// Follow-up questions offered after an answer about a project, by section.
const FOLLOW = {
  security: ["How did he get into {t}?", "What did he find in {t}?", "What tools did he use for {t}?"],
  hardware: ["What's on the {t} board?", "What can {t} be used for?", "Which parts does {t} use?"],
  robotics: ["How does {t} work?", "What hardware is in {t}?", "What can {t} do?"],
};

let engine = null, loading = null, instance = null;

// ── model cache policy ──
// WebLLM keeps the weights in the Cache API ("webllm/…" caches). Unless the
// visitor ticks "Keep the model on this device", they're deleted when the
// assistant is closed, and any leftovers are deleted on the next visit.
const KEEP = "ai.keep";
const keepOn = () => localStorage.getItem(KEEP) === "1";
async function cacheNames() {
  try { return (await caches.keys()).filter((n) => /webllm/i.test(n)); } catch { return []; }
}
/** Is a model's weights in the cache? key: "fast" / "smart", or nothing for any model. */
export async function modelCached(key) {
  const name = key && MODELS[key].name;
  for (const n of await cacheNames()) {
    try { if ((await (await caches.open(n)).keys()).some((r) => /params_shard|\.bin/.test(r.url) && (!name || r.url.includes(name)))) return true; } catch {}
  }
  return false;
}
/** Delete cached models: one ("fast"/"smart") or all of them. */
export async function purgeModel(key) {
  const names = await cacheNames();
  if (!key) {
    await Promise.all(names.map((n) => caches.delete(n)));
    return names.length > 0;
  }
  let any = false;
  for (const n of names) {
    const c = await caches.open(n);
    for (const r of await c.keys()) if (r.url.includes(MODELS[key].name)) { await c.delete(r); any = true; }
  }
  return any;
}
/** Called once when the desktop starts. */
export async function assistantStartup(os) {
  if (keepOn()) { navigator.storage?.persist?.().catch(() => {}); return; }
  // A model downloaded in an earlier visit (another tab/session) and not kept: remove it.
  if (!sessionStorage.getItem("ai.session") && (await purgeModel())) {
    os.notify("Assistant model removed", "The AI model from your last visit was deleted from this device. Tick “Keep the model” next time to keep it.", "info", 6000);
  }
}

export function launchAssistant(os, { question } = {}) {
  if (instance) { os.wm.focus(instance.win); if (question) instance.ask(question); return instance.win; }
  const history = [];
  let lastQ = "", lastFollow = false;
  let busy = false;

  const msgs = h("div", { class: "ai-msgs", role: "log", "aria-live": "polite" });
  const ta = h("textarea", { class: "ai-in", rows: "1", placeholder: "Ask about Andrei's projects…", "aria-label": "Question" });
  const sendBtn = h("button", { class: "ai-send", "aria-label": "Send", title: "Send (Enter)", html: icon("send", 17) });
  const chip = h("span", { class: "ai-chip" });
  const sub = h("small", {}, `${MODELS[picked()].name} · runs in your browser`);
  const head = h("div", { class: "ai-head" },
    h("span", { class: "ai-logo", html: icon("spark", 18) }),
    h("div", {}, h("b", {}, "Ask about Andrei"), sub), chip);
  const keepBox = h("input", { type: "checkbox", checked: keepOn() || null, onchange: async () => {
    localStorage.setItem(KEEP, keepBox.checked ? "1" : "0");
    if (keepBox.checked) {
      const ok = await navigator.storage?.persist?.().catch(() => false);
      os.notify("Model will be kept", ok ? "It stays on this device and loads automatically next time." : "It stays on this device (your browser may still clear it if space runs low).", "info");
    }
    refreshFoot();
  } });
  const forget = h("button", { class: "ai-forget", hidden: true, onclick: async () => {
    try { await engine?.unload?.(); } catch {}
    engine = null; loading = null; os.setAIStatus?.("off"); setChip();
    await purgeModel();
    localStorage.setItem(KEEP, "0"); keepBox.checked = false;
    refreshFoot();
    os.notify("Model deleted", "The assistant's model was removed from this device.", "info");
  } }, "Forget the model now");
  const usage = h("span", {});
  const modelSel = h("select", { class: "ai-model", "aria-label": "Model", title: "Which model to run",
    onchange: () => switchModel(modelSel.value) },
    ...Object.entries(MODELS).map(([k, m]) => h("option", { value: k, selected: k === picked() || null }, `${m.label} (${m.size.replace("about ", "")})`)));
  async function switchModel(key) {
    const old = picked();
    if (key === old) return;
    localStorage.setItem(PICK, key);
    sub.textContent = `${MODELS[key].name} · runs in your browser`;
    const wasOn = !!engine || !!loading;
    try { engine?.interruptGenerate?.(); await engine?.unload?.(); } catch {}
    engine = null; loading = null; os.setAIStatus?.("off"); setChip();
    await purgeModel(old); // don't keep two models around
    refreshFoot();
    if (wasOn) load(bubble("bot", `<p>Switching to <b>${MODELS[key].name}</b> (${MODELS[key].size})…</p>`));
    else bubble("bot", `<p>Next answer will use <b>${MODELS[key].name}</b> (${MODELS[key].size} download).</p>`);
  }
  async function refreshFoot() {
    const cached = await modelCached();
    modelSel.value = picked();
    forget.hidden = !cached;
    const est = await navigator.storage?.estimate?.().catch(() => null);
    usage.textContent = cached && est?.usage > 5e6 ? ` · this site uses ${Math.round(est.usage / 1048576)} MB here` : "";
  }
  const body = h("div", { class: "assistant" }, head, msgs,
    h("form", { class: "ai-form", onsubmit: (e) => { e.preventDefault(); send(); } }, ta, sendBtn),
    h("div", { class: "ai-foot" },
      h("span", {}, "Runs on your device; only knows public info and can be wrong.", usage),
      h("span", { style: "display:flex;gap:12px;align-items:center;flex-wrap:wrap" }, modelSel, h("label", { class: "ai-keep" }, keepBox, "Keep the model on this device"), forget)));
  const win = os.wm.open({ title: "Assistant", icon: "spark", app: "assistant", body, onClose: async () => {
    instance = null;
    try { engine?.interruptGenerate?.(); await engine?.unload?.(); } catch {}
    const had = !!engine;
    engine = null; loading = null; os.setAIStatus?.("off");
    if (!keepOn() && (await purgeModel()) && had) os.notify("Assistant closed", "Its model was deleted from this device, as you didn't choose to keep it.", "info");
  } });
  refreshFoot();

  const setChip = () => {
    chip.className = "ai-chip " + (engine ? "ready" : loading ? "busy" : "off");
    chip.textContent = engine ? "model ready" : loading ? "loading…" : navigator.gpu ? "model not loaded" : "search mode";
  };
  setChip();

  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
  ta.addEventListener("input", () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 140) + "px"; });

  function bubble(role, html = "") {
    const el = h("div", { class: `ai-msg ${role}` }, h("div", { class: "ai-bubble md", html }));
    msgs.append(el);
    msgs.scrollTop = msgs.scrollHeight;
    return el;
  }

  function intro() {
    const el = bubble("bot", `<p>Hi! I'm a small language model running <b>on your own GPU</b>. Ask me about ${esc(os.profile.name)}'s projects, research or how to get in touch.</p>`);
    el.append(h("div", { class: "ai-suggest" }, ...SUGGEST.map((s) => h("button", { class: "ai-sg", onclick: () => ask(s) }, s)),
      h("button", { class: "ai-sg surprise", onclick: () => {
        const p = os.data.projects[Math.floor(Math.random() * os.data.projects.length)];
        ask(`Surprise me: tell me about ${p.title}`);
      } }, "🎲 Surprise me")));
    if (!navigator.gpu) bubble("bot", `<p>Your browser doesn't have WebGPU turned on, so I can only search the site for now.</p>${webgpuHelpHtml()}`);
  }

  function sources(el, chunks) {
    const seen = new Set();
    const chips = [];
    for (const c of chunks) {
      const r = c.ref;
      if (!r) continue;
      const key = r.kind + (r.name || "");
      if (seen.has(key)) continue;
      seen.add(key);
      if (r.kind === "project") chips.push(h("button", { class: "ai-src", onclick: () => os.openPath([...DESKTOP, r.name]) }, h("span", { html: icon("folder", 12) }), r.name));
      if (r.kind === "about") chips.push(h("button", { class: "ai-src", onclick: () => os.openPath([...HOME, "about-me.md"]) }, h("span", { html: icon("text", 12) }), "about-me.md"));
      if (r.kind === "pub") chips.push(h("button", { class: "ai-src", onclick: () => os.openPath([...HOME, "Documents", "Publications"]) }, h("span", { html: icon("book", 12) }), "Publications"));
    }
    if (chips.length) el.append(h("div", { class: "ai-sources" }, h("span", {}, "Sources"), ...chips));
    // Things to do next with the main project of this answer
    const top = chunks.find((c) => c.ref?.kind === "project");
    const p = top && os.data.projects.find((x) => x.name === top.ref.name);
    if (!p) return;
    const acts = [h("button", { class: "ai-act", onclick: () => os.openPath([...DESKTOP, p.name]) }, h("span", { html: icon("folder", 13) }), "Open the folder")];
    if (p.site) acts.push(h("button", { class: "ai-act", onclick: () => os.openApp("browser", { url: p.site }) }, h("span", { html: icon("globe", 13) }), "Read the write-up"));
    if (/doom/i.test(p.name)) acts.push(h("button", { class: "ai-act", onclick: () => os.openApp("doom") }, h("span", { html: icon("game", 13) }), "Play DOOM"));
    const pcb = (p.tree || []).find((e) => e.p.endsWith(".kicad_pcb") && !/template/i.test(e.p));
    if (pcb) acts.push(h("button", { class: "ai-act", onclick: async () => {
      const parts = [...DESKTOP, p.name, ...pcb.p.split("/")];
      const { nodeAt } = await import("../vfs.js");
      const node = nodeAt(os.fs, parts);
      if (node) (await import("./pcb3d.js")).openPcb3d(os, node);
    } }, h("span", { html: icon("cube", 13) }), "See the board in 3D"));
    const short = p.title.replace(/\s*[—(].*$/, "");
    const follow = (FOLLOW[p.section] || FOLLOW.security).map((f) => f.replace("{t}", short)).sort(() => Math.random() - 0.5).slice(0, 2);
    el.append(h("div", { class: "ai-actions" }, ...acts),
      h("div", { class: "ai-suggest" }, ...follow.map((f) => h("button", { class: "ai-sg", onclick: () => ask(f) }, f))));
  }

  function ask(q) { ta.value = q; send(); }

  async function send() {
    const q = ta.value.trim();
    if (!q || busy) return;
    ta.value = ""; ta.style.height = "auto";
    bubble("user", esc(q));
    // Short follow-ups ("tell me more", "how does it work?") carry the previous topic along
    const followUp = lastQ && q.split(/\s+/).length <= 8 && /^(and|also|so|more|tell me more|what about|why|how)\b|\b(it|its|that|this|they|them|there)\b/i.test(q);
    const chunks = os.kb.search((followUp ? lastQ + " " : "") + q.replace(/^Surprise me: /, ""), 4);
    lastFollow = followUp;
    lastQ = q;
    if (!engine) {
      if (!navigator.gpu) return searchAnswer(q, chunks, "WebGPU is off in this browser (see the steps above), so here's what the site says:");
      return offerLoad(q, chunks);
    }
    await llmAnswer(q, chunks);
  }

  function searchAnswer(q, chunks, lead) {
    const el = bubble("bot");
    const b = el.querySelector(".ai-bubble");
    if (!chunks.length) {
      b.innerHTML = markdown(`I couldn't find anything about that on this site. You can ask Andrei directly: ${os.profile.contact.map((c) => `[${c.label}](${c.url})`).join(" · ")}.`);
      return;
    }
    b.innerHTML = markdown(`${lead}\n\n` + chunks.slice(0, 3).map((c) => `**${c.title}.** ${c.text.slice(0, 420)}${c.text.length > 420 ? "…" : ""}`).join("\n\n"));
    sources(el, chunks);
  }

  function offerLoad(q, chunks) {
    const el = bubble("bot", "<p>To answer in my own words I need to download a language model. It runs on your GPU; nothing you type is sent anywhere. It's deleted when you close this window, unless you tick <i>Keep the model on this device</i> below.</p>" +
      `<p><b>Fast</b>: Qwen3-0.6B, ${MODELS.fast.size}. <b>Smarter</b>: Qwen3-1.7B, ${MODELS.smart.size}, makes fewer mistakes but needs a decent GPU.</p>`);
    const go = (key) => async () => {
      btns.remove();
      if (key !== picked()) { localStorage.setItem(PICK, key); modelSel.value = key; sub.textContent = `${MODELS[key].name} · runs in your browser`; }
      await load(el);
      if (engine) llmAnswer(q, chunks);
    };
    const btns = h("div", { class: "ai-load" },
      h("button", { class: "btn" + (picked() === "fast" ? " primary" : ""), onclick: go("fast") }, `Fast model (${MODELS.fast.size.replace("about ", "")})`),
      h("button", { class: "btn" + (picked() === "smart" ? " primary" : ""), onclick: go("smart") }, `Smarter model (${MODELS.smart.size.replace("about ", "")})`),
      h("button", { class: "btn", onclick: () => { btns.remove(); searchAnswer(q, chunks, "Here's what the site says:"); } }, "Just search the site"));
    el.append(btns);
  }

  async function load(el) {
    const bar = h("div", { class: "ai-progress" }, h("i"));
    const label = h("small", { class: "ai-progress-label" }, "Preparing…");
    el.append(bar, label);
    try {
      if (!loading) {
        loading = (async () => {
          const adapter = await navigator.gpu.requestAdapter();
          if (!adapter) throw new Error("No WebGPU adapter available.");
          const m = MODELS[picked()];
          const model = adapter.features.has("shader-f16") ? m.f16 : m.f32;
          const webllm = await import(/* @vite-ignore */ WEBLLM);
          return webllm.CreateMLCEngine(model, {
            initProgressCallback: (p) => {
              os.setAIStatus?.("loading", p.progress);
              document.querySelectorAll(".ai-progress i").forEach((i) => (i.style.width = `${Math.round(p.progress * 100)}%`));
              document.querySelectorAll(".ai-progress-label").forEach((l) => (l.textContent = p.text.replace(/\[.*?\]\s*/, "").slice(0, 120)));
            },
          });
        })();
        setChip();
      }
      const mine = loading;
      const eng = await mine;
      if (loading !== mine) { try { await eng.unload(); } catch {} bar.remove(); label.remove(); return; } // switched model meanwhile
      engine = eng;
      sessionStorage.setItem("ai.session", "1");
      os.setAIStatus?.("ready");
      refreshFoot();
      bar.remove(); label.remove();
      os.notify("Assistant ready", `${MODELS[picked()].name} is loaded and running on your GPU.`, "spark", 3000);
    } catch (e) {
      console.error(e);
      loading = null;
      os.setAIStatus?.("off");
      label.textContent = "Couldn't load the model: " + e.message;
      bar.remove();
    }
    setChip();
  }

  async function llmAnswer(q, chunks) {
    busy = true;
    sendBtn.innerHTML = icon("stop", 17);
    sendBtn.onclick = (e) => { e.preventDefault(); engine.interruptGenerate(); };
    const el = bubble("bot", '<span class="ai-typing"><i></i><i></i><i></i></span>');
    const b = el.querySelector(".ai-bubble");
    // The 1.7B model loses the GPU device past ~640 prompt tokens on some drivers, so it gets a tighter budget.
    const budget = picked() === "smart" ? 1500 : 7000;
    let left = budget;
    const facts = [...chunks.map((c) => `[${c.title}] ${c.text}`), os.kb.core].map((f) => {
      const t = f.length > left ? f.slice(0, Math.max(0, left)).replace(/\s+\S*$/, "") + "…" : f;
      left -= t.length;
      return t.length > 40 ? "- " + t : "";
    }).filter(Boolean).join("\n");
    const system =
      `You are the friendly guide on ${os.profile.name}'s personal website, which looks like a Linux desktop. Visitors ask about him and his projects.\n` +
      `Rules:\n- Use ONLY the FACTS below. If they don't contain the answer, say you don't know and suggest contacting him by email or LinkedIn.\n` +
      `- Never invent projects, employers, dates, numbers, places or links. Never guess private or unreleased information.\n` +
      `- Speak about ${os.profile.name.split(" ")[0]} in the third person. Be lively but precise: pick the most interesting concrete details (chips, tools, tricks, results).\n` +
      `- Answer exactly what was asked. For "how" questions, describe the method the FACTS give (steps, tools, chips), not just the result.\n` +
      `- Keep it short: 2 to 5 sentences, or a short list. When an answer is about a project, mention its folder name so the visitor can open it.\n\nFACTS:\n${facts}`;
    const messages = [{ role: "system", content: system }, { role: "user", content: q }]; // no chat history: a 0.6B model copies it; follow-ups reuse the last topic in retrieval
    let text = "";
    try {
      const stream = await engine.chat.completions.create({
        messages, stream: true, temperature: 0.2, top_p: 0.9, max_tokens: 450, extra_body: { enable_thinking: false },
      });
      for await (const part of stream) {
        text += part.choices[0]?.delta?.content || "";
        b.innerHTML = markdown(clean(text)) || '<span class="ai-typing"><i></i><i></i><i></i></span>';
        msgs.scrollTop = msgs.scrollHeight;
      }
    } catch (e) {
      console.error(e);
      text += `\n\n_(stopped: ${e.message})_`;
    }
    text = clean(text) || "Sorry, I couldn't come up with an answer.";
    b.innerHTML = markdown(text);
    sources(el, chunks);
    history.push({ role: "user", content: q }, { role: "assistant", content: text });
    busy = false;
    sendBtn.innerHTML = icon("send", 17);
    sendBtn.onclick = null;
  }

  const clean = (t) => t.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();

  intro();
  instance = { win, ask };
  // A kept model loads straight from the cache, no prompt needed.
  if (!engine && !loading && navigator.gpu && keepOn()) {
    modelCached(picked()).then((c) => { if (c && !engine && !loading) load(bubble("bot", "<p>Loading the model saved on this device…</p>")); });
  }
  if (question) ask(question);
  setTimeout(() => ta.focus(), 50);
  win.focusInput = () => ta.focus();
  return win;
}
