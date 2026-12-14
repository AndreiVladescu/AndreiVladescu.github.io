"""Fix-ups for v86's fs2json output:
- it drops empty directories; add the ones the site writes files into (/root/desktop);
- it records symlinks with size 0, but lstat must report the target's length: dpkg's
  update-alternatives compares the two and fails with EINVAL otherwise."""
import json, sys
p = sys.argv[1]
d = json.load(open(p))
root = next(e for e in d["fsroot"] if e[0] == "root")
if not any(c[0] == "desktop" for c in root[6]):
    root[6].append(["desktop", 0, root[2], 0o40755, 0, 0, []])
fixed = 0
def walk(entries):
    global fixed
    for e in entries:
        kind = e[3] & 0o170000
        if kind == 0o040000:
            walk(e[6])
        elif kind == 0o120000:
            n = len(e[6].encode())
            if e[1] != n:
                e[1] = n
                fixed += 1
walk(d["fsroot"])
json.dump(d, open(p, "w"), separators=(",", ":"))
print(f"added /root/desktop; sized {fixed} symlinks")
