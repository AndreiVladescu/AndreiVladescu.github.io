#!/usr/bin/env python3
"""Build the data files the web desktop reads (os/data/*.json).

    python3 tools/build_os_data.py            # from the repo root

Reads the project cards from classic/index.html and asks the GitHub API for
each repo's file tree and README. Every request is UNAUTHENTICATED on purpose:
GitHub only answers those with public data, so nothing private can end up in
the desktop or in the assistant's knowledge base, whatever token is around.
The unauthenticated limit is 60 requests an hour; one run needs about 45.

Standard library only.
"""
from __future__ import annotations

import base64
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLASSIC = os.path.join(ROOT, "classic", "index.html")
OUT = os.path.join(ROOT, "os", "data")
PROFILE = os.path.join(OUT, "profile.json")       # hand-written, public facts only
CACHE = os.environ.get("OS_DATA_CACHE")            # optional dir to cache API replies
USER = "AndreiVladescu"
TREE_LIMIT = 400                                   # entries kept per repo
README_CHARS = 9000                                # README text fed to the assistant
WRITEUP_CHARS = 9000                               # write-up page text fed to the assistant
SITE_HOST = "andreivladescu.github.io"

ELECTRONICS = re.compile(
    r"pcb|kicad|esp32|hardware|circuit|\bboard\b|hikvision|plc|fpga|firmware|radar|uart|jtag|arduino|stm32|"
    r"pico|emfi|glitch|fault|router|intercom|tv\b|kindle|sbc|robot|hexapod|sensor|rf\b|sdr|"
    r"cansat|rangefinder|ugv|bit.?pirate|cardputer|openwrt|embedded|linux.kernel|wifi|dock",
    re.I)


# ── GitHub (public, unauthenticated) ─────────────────────────────────────────
def get(url: str, raw: bool = False):
    key = hashlib.sha1(url.encode()).hexdigest()
    if CACHE:
        path = os.path.join(CACHE, key)
        if os.path.exists(path):
            with open(path, "rb") as f:
                data = f.read()
            return data.decode() if raw else json.loads(data)
    req = urllib.request.Request(url, headers={
        "Accept": "application/vnd.github+json", "User-Agent": "os-data-builder"})
    # Deliberately no Authorization header: public data only.
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            data = r.read()
    except urllib.error.HTTPError as e:
        if e.code == 403 and e.headers.get("x-ratelimit-remaining") == "0":
            reset = int(e.headers.get("x-ratelimit-reset", "0"))
            raise SystemExit(f"GitHub rate limit hit; try again after {time.ctime(reset)}")
        if e.code == 404:
            return None
        raise
    if CACHE:
        os.makedirs(CACHE, exist_ok=True)
        with open(os.path.join(CACHE, key), "wb") as f:
            f.write(data)
    return data.decode() if raw else json.loads(data)


def api(path: str):
    return get("https://api.github.com/" + path.lstrip("/"))


# ── classic/index.html → projects ────────────────────────────────────────────
class Cards(HTMLParser):
    """Collects .card blocks: title, description, links, thumbnail, section."""

    def __init__(self):
        super().__init__()
        self.items, self.section, self.cur, self.field, self.depth = [], None, None, None, 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = (a.get("class") or "").split()
        if tag == "section":
            self.section = a.get("id")
        if tag == "div" and "card" in cls:
            m = re.search(r"url\('([^']+)'\)", a.get("style") or "")
            self.cur = {"section": self.section, "title": "", "desc": "", "links": [],
                        "thumb": m.group(1) if m else None, "year": "", "venue": "", "doi": ""}
            self.depth = 0
        if self.cur is not None:
            if tag == "div":
                self.depth += 1
            for name, key in (("card-title", "title"), ("card-desc", "desc"),
                              ("pub-year", "year"), ("pub-venue", "venue")):
                if name in cls:
                    self.field = key
            if tag == "a" and a.get("href"):
                self.cur["links"].append({"href": a["href"], "label": ""})
                self.field = "link"

    def handle_endtag(self, tag):
        if self.cur is None:
            return
        if tag == "a" and self.field == "link":
            self.field = None
        if tag == "div":
            self.field = None if self.field != "link" else self.field
            self.depth -= 1
            if self.depth == 0:
                self.items.append(self.cur)
                self.cur = None

    def handle_data(self, data):
        if self.cur is None or not self.field:
            return
        if self.field == "link":
            self.cur["links"][-1]["label"] += data.strip()
        else:
            self.cur[self.field] += data.strip()


def repo_of(links):
    for l in links:
        m = re.match(r"https://github\.com/([^/]+)/([^/#?]+)/?$", l["href"])
        if m:
            return m.group(1), m.group(2)
    return None


def slug(title: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "-", title).strip("-")


def readme_excerpt(md: str) -> str:
    md = re.sub(r"<!--.*?-->", "", md, flags=re.S)
    md = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", md)                # images
    md = re.sub(r"<[^>]+>", "", md)                              # html tags
    md = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", md)            # links → text
    md = re.sub(r"```.*?```", "", md, flags=re.S)                # code blocks
    md = re.sub(r"^\s*\|.*\|\s*$", "", md, flags=re.M)          # tables
    md = re.sub(r"[ \t]+", " ", md)
    md = re.sub(r"\n{3,}", "\n\n", md).strip()
    return md[:README_CHARS].rsplit(" ", 1)[0] if len(md) > README_CHARS else md


def writeup_text(url: str) -> str:
    """Plain text of a project's public write-up page (only pages on this site)."""
    if not url or urllib.parse.urlparse(url).hostname != SITE_HOST:
        return ""
    try:
        page = get(url, raw=True)
    except Exception as e:  # a missing write-up is not fatal
        print(f"  ! write-up {url}: {e}", file=sys.stderr)
        return ""
    if not page or "Page not found" in page[:3000]:
        return ""
    t = re.sub(r"(?is)<(script|style|nav|footer|header|svg|noscript)[^>]*>.*?</\1>", " ", page)
    t = re.sub(r"(?is)<(br|/p|/h[1-6]|/li|/tr|/div)[^>]*>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t))
    t = re.sub(r"[ \t]+", " ", t)
    t = re.sub(r"\n\s*\n+", "\n\n", t).strip()
    return t[:WRITEUP_CHARS].rsplit(" ", 1)[0] if len(t) > WRITEUP_CHARS else t


def same_text(a: str, b: str) -> bool:
    words = lambda x: set(re.findall(r"[a-z]{4,}", x.lower()[:3000]))
    wa, wb = words(a), words(b)
    return bool(wa and wb) and len(wa & wb) / max(1, min(len(wa), len(wb))) > 0.8


def main() -> None:
    with open(CLASSIC) as f:
        parser = Cards()
        parser.feed(f.read())
    with open(PROFILE) as f:
        profile = json.load(f)

    projects, pubs, sites = [], [], []
    for c in parser.items:
        if c["section"] == "publications":
            pubs.append({k: c[k] for k in ("year", "venue", "title")} |
                        {"links": c["links"], "repo": "/".join(repo_of(c["links"]) or []) or None})
            continue
        if c["section"] == "profiles":
            sites.append({"title": c["title"], "desc": c["desc"], "url": c["links"][0]["href"]})
            continue
        rp = repo_of(c["links"])
        site = next((l["href"] for l in c["links"] if l["label"] == "[site]"), None)
        p = {"section": c["section"], "title": c["title"], "desc": c["desc"], "thumb": c["thumb"],
             "site": site, "repo": None, "name": slug(c["title"]), "tree": [], "readme": ""}
        if rp:
            info = api(f"repos/{rp[0]}/{rp[1]}")
            if not info:
                print(f"  ! {rp[0]}/{rp[1]} not publicly visible; listing card only", file=sys.stderr)
            elif info.get("private") or info.get("visibility") != "public":
                raise SystemExit(f"refusing non-public repo {rp[0]}/{rp[1]}")
            else:
                branch = info["default_branch"]
                tree = api(f"repos/{info['full_name']}/git/trees/{branch}?recursive=1") or {}
                entries = [{"p": t["path"], "t": "d" if t["type"] == "tree" else "f",
                            "s": t.get("size", 0)} for t in tree.get("tree", []) if t["type"] in ("tree", "blob")]
                rd = api(f"repos/{info['full_name']}/readme")
                text = base64.b64decode(rd["content"]).decode("utf-8", "replace") if rd else ""
                p.update(repo=info["full_name"], name=info["name"], branch=branch,
                         desc_long=info.get("description") or "", stars=info["stargazers_count"],
                         language=info.get("language"), topics=info.get("topics", []),
                         pushed=info["pushed_at"][:10], created=info["created_at"][:10],
                         tree=entries[:TREE_LIMIT], truncated=len(entries) > TREE_LIMIT or tree.get("truncated", False),
                         readme_path=rd["path"] if rd else None, readme=readme_excerpt(text))
        w = writeup_text(site)
        p["writeup"] = "" if same_text(w, p.get("readme", "")) else w
        print(f"  {p['section']:<10} {p['name']:<45} {len(p['tree']):>4} entries  readme {len(p.get('readme', '')):>5}  write-up {len(p['writeup']):>5}")
        projects.append(p)

    # Public account facts and repo stats (unauthenticated → public repos only)
    user = api(f"users/{USER}") or {}
    repos, page = [], 1
    while True:
        batch = api(f"users/{USER}/repos?type=owner&per_page=100&page={page}") or []
        repos += batch
        if len(batch) < 100:
            break
        page += 1
    if any(r.get("private") for r in repos):
        raise SystemExit("unexpected private repo in public listing")
    own = [r for r in repos if not r["fork"]]
    elec = [r for r in own if ELECTRONICS.search(" ".join([r["name"], r.get("description") or "",
                                                           " ".join(r.get("topics", []))]))]
    langs: dict[str, int] = {}
    for r in own:
        if r.get("language"):
            langs[r["language"]] = langs.get(r["language"], 0) + 1
    by_section: dict[str, int] = {}
    for p in projects:
        by_section[p["section"]] = by_section.get(p["section"], 0) + 1
    stats = {
        "github_since": (user.get("created_at") or "")[:4],
        "public_repos_own": len(own), "public_forks": len(repos) - len(own),
        "electronics_hardware_repos": len(elec),
        "electronics_hardware_repo_names": sorted(r["name"] for r in elec),
        "top_languages": sorted(langs.items(), key=lambda kv: -kv[1])[:8],
        "featured_projects_by_section": by_section, "publications": len(pubs),
        "all_public_repos": sorted(({"name": r["name"], "desc": r.get("description") or "",
                                     "lang": r.get("language")} for r in own), key=lambda r: r["name"].lower()),
    }
    public_profile = {k: user.get(k) for k in ("bio", "location", "company", "blog") if user.get(k)}
    # This year's contribution count, from the public honeycomb card in the profile repo
    try:
        card = get(f"https://raw.githubusercontent.com/{USER}/{USER}/output/basalt-contributions.svg", raw=True) or ""
        m = re.search(r"contributions: (\d+) in (\d{4})", card)
        if m:
            stats["contributions"] = {"count": int(m.group(1)), "year": int(m.group(2))}
    except Exception as e:
        print(f"  ! contributions card: {e}", file=sys.stderr)

    os.makedirs(OUT, exist_ok=True)
    data = {"generated": time.strftime("%Y-%m-%d"), "user": USER, "github_public_profile": public_profile,
            "projects": projects, "publications": pubs, "sites": sites, "stats": stats}
    with open(os.path.join(OUT, "projects.json"), "w") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"wrote os/data/projects.json: {len(projects)} projects, {len(pubs)} publications, "
          f"{len(own)} public repos, {len(elec)} electronics/hardware")
    print("electronics/hardware repos:", ", ".join(stats["electronics_hardware_repo_names"]))
    print("public GitHub profile fields:", public_profile)


if __name__ == "__main__":
    main()
