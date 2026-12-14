"""fs2json drops empty directories; add the ones the site writes files into (/root/desktop)."""
import json, sys
p = sys.argv[1]
d = json.load(open(p))
root = next(e for e in d["fsroot"] if e[0] == "root")
if not any(c[0] == "desktop" for c in root[6]):
    root[6].append(["desktop", 0, root[2], 0o40755, 0, 0, []])
json.dump(d, open(p, "w"), separators=(",", ":"))
print("added /root/desktop")
