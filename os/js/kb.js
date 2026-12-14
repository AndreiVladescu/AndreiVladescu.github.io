// Knowledge base for the assistant: built ONLY from public data
// (os/data/projects.json, generated from unauthenticated GitHub API calls,
// and os/data/profile.json, hand-written public facts).
import { SECTION_LABEL } from "./vfs.js";

const STOP = new Set(("a an and are as at be but by can did do does for from has have he his him how i in is it its " +
  "me my of on or so tell that the their them there these this to was what when where which who whom why will with " +
  "you your about any some andrei vladescu please could would much many").split(" "));

const tok = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9+#.\s-]/g, " ").split(/[\s.-]+/)
  .filter((w) => w.length > 1 && !STOP.has(w));

export function buildKB(data, profile) {
  const chunks = [];
  const add = (title, text, ref) => chunks.push({ title, text, ref });

  profile.about.forEach((a, i) => add("About Andrei", a, i === 0 ? { kind: "about" } : null));
  add("Contact", "Ways to contact Andrei: " + profile.contact.map((c) => `${c.label}: ${c.value}`).join("; ") +
    ". Other websites: " + data.sites.map((s) => `${s.title} (${s.desc}) ${s.url}`).join("; "), { kind: "about" });
  add("The confidential folder", profile.confidential_folder, null);
  const gp = data.github_public_profile || {};
  if (gp.bio) add("GitHub bio", `Andrei's GitHub bio says: "${gp.bio}".${gp.location ? " Location: " + gp.location + "." : ""}`, null);

  const s = data.stats;
  const bySec = Object.entries(s.featured_projects_by_section).map(([k, v]) => `${v} ${SECTION_LABEL[k] || k}`).join(", ");
  add("Electronics and hardware projects",
    `Andrei has done ${s.electronics_hardware_repos} electronics and hardware projects (public GitHub repositories involving ` +
    `PCB design, firmware, hardware hacking or robotics): ${s.electronics_hardware_repo_names.join(", ")}.`, { kind: "stats" });
  add("GitHub statistics",
    `Andrei has ${s.public_repos_own} public repositories of his own on GitHub (plus ${s.public_forks} forks) and has been on GitHub since ${s.github_since}. ` +
    `Most used languages: ${s.top_languages.map(([l, n]) => `${l} (${n} repos)`).join(", ")}.`, { kind: "stats" });
  add("Featured projects on this website",
    `This website features ${data.projects.length} projects: ${bySec}. It also lists ${s.publications} publications.`, { kind: "stats" });

  for (const p of data.projects) {
    const head = `Project "${p.title}" (folder ${p.name}), category ${SECTION_LABEL[p.section] || p.section}. ${p.desc}` +
      (p.desc_long && p.desc_long !== p.desc ? ` ${p.desc_long}` : "") +
      (p.language ? ` Main language: ${p.language}.` : "") + (p.topics?.length ? ` Topics: ${p.topics.join(", ")}.` : "") +
      (p.repo ? ` Repository: https://github.com/${p.repo}.` : "") + (p.site ? ` Write-up: ${p.site}.` : "") +
      (p.pushed ? ` Last updated ${p.pushed}.` : "");
    add(p.title, head, { kind: "project", name: p.name });
    const r = (p.readme || "").replace(/\s+/g, " ").trim();
    for (let i = 0; i < r.length && i < 1600; i += 700) {
      add(`${p.title} (README)`, r.slice(i, i + 760), { kind: "project", name: p.name });
    }
  }
  for (const pub of data.publications) {
    add(`Publication: ${pub.title}`, `Publication (${pub.year}): "${pub.title}", presented at ${pub.venue}. Links: ` +
      pub.links.map((l) => `${l.label.replace(/[[\]]/g, "")} ${l.href}`).join(", "), { kind: "pub" });
  }
  const repos = s.all_public_repos;
  for (let i = 0; i < repos.length; i += 10) {
    add("Public repositories", "Public GitHub repositories: " + repos.slice(i, i + 10)
      .map((r) => `${r.name}${r.desc ? ` (${r.desc})` : ""}${r.lang ? ` [${r.lang}]` : ""}`).join("; "), null);
  }
  add("This website", "This website is a Linux-style desktop that runs in the browser. Folders on the desktop are Andrei's projects; " +
    "they contain the real files from each GitHub repository. STL and STEP files open in a 3D viewer and KiCad boards in a PCB viewer. " +
    "The Terminal has commands like ls, cd, cat, open and fastfetch, and 'boot' starts a real Linux 6.8 kernel emulated in the browser. " +
    "The classic version of the site is at /classic/. This assistant is a small Qwen3 model running locally in the visitor's browser.", null);

  // BM25 index
  const docs = chunks.map((c) => tok(c.title + " " + c.text));
  const df = new Map();
  docs.forEach((d) => new Set(d).forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
  const avg = docs.reduce((a, d) => a + d.length, 0) / docs.length;
  const N = docs.length;

  function search(q, k = 4) {
    const terms = tok(q);
    const scores = docs.map((d, i) => {
      let sc = 0;
      for (const t of terms) {
        const f = d.filter((w) => w === t || (t.length > 4 && w.startsWith(t.slice(0, -1)))).length;
        if (!f) continue;
        const idf = Math.log(1 + (N - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
        sc += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.length / avg));
      }
      if (/electronic|hardware|pcb|circuit/i.test(q) && chunks[i].title === "Electronics and hardware projects") sc += 6;
      if (/how many|count|number of|statistic|languages?|repos/i.test(q) && chunks[i].ref?.kind === "stats") sc += 3;
      if (/contact|email|reach|linkedin|hire|mail/i.test(q) && chunks[i].title === "Contact") sc += 5;
      if (/confidential|non.?released|secret|private|unreleased|locked/i.test(q) && chunks[i].title === "The confidential folder") sc += 6;
      return { i, sc };
    });
    return scores.filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, k).map((x) => chunks[x.i]);
  }

  const core = `${profile.name}: ${profile.tagline}. ${profile.about[0]} Contact: ` +
    profile.contact.map((c) => `${c.label} ${c.value}`).join(", ") + ".";
  return { chunks, search, core };
}
