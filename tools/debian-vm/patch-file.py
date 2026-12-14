"""Replace one file of the published image without a full rebuild:
   python3 patch-file.py <rootfs-dir> <path-in-guest> <os/vm/debian dir>   (needs the zstandard module)"""
import hashlib, json, os, sys
import zstandard

src, guest, out = sys.argv[1], sys.argv[2].strip("/"), sys.argv[3]
data = open(os.path.join(src, guest), "rb").read()
name = hashlib.sha256(data).hexdigest()[:10] + ".bin.zst"
open(os.path.join(out, "flat", name), "wb").write(zstandard.ZstdCompressor(level=19).compress(data))
p = os.path.join(out, "debian-fs.json")
d = json.load(open(p))

def find(entries, parts):
    for e in entries:
        if e[0] == parts[0]:
            return e if len(parts) == 1 else find(e[6], parts[1:])

e = find(d["fsroot"], guest.split("/"))
old, e[1], e[6] = e[6], len(data), name

def uses(entries):
    return sum(uses(x[6]) if isinstance(x[6], list) else x[6] == old for x in entries)

if old != name and not uses(d["fsroot"]):
    os.remove(os.path.join(out, "flat", old))
json.dump(d, open(p, "w"), separators=(",", ":"))
print(f"/{guest}: {old} -> {name}")
