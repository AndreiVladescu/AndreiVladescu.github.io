#!/usr/bin/env bash
# Rebuild the browser VM's Debian image into os/vm/debian/.
# Needs Docker (with linux/386 support), a v86 checkout (for tools/fs2json.py and
# tools/copy-to-sha256.py) and the Python "zstandard" package.
#   ./tools/debian-vm/build.sh /path/to/v86
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
V86="${1:?path to a v86 checkout}"
OUT="$HERE/../../os/vm/debian"
rm -rf "$OUT/flat" "$OUT/debian-fs.json"
TMP="$(mktemp -d)"
docker build --platform linux/386 -t local/webvm-debian "$HERE"
docker rm -f webvm-export >/dev/null 2>&1 || true
docker create --platform linux/386 --name webvm-export local/webvm-debian >/dev/null
docker export webvm-export > "$TMP/rootfs.tar"
docker rm webvm-export >/dev/null
rm -rf "$OUT" && mkdir -p "$OUT/flat"
"${PYTHON:-python3}" "$V86/tools/fs2json.py" --zstd --out "$OUT/debian-fs.json" "$TMP/rootfs.tar"
"${PYTHON:-python3}" "$V86/tools/copy-to-sha256.py" --zstd "$TMP/rootfs.tar" "$OUT/flat"
"${PYTHON:-python3}" "$HERE/add-dirs.py" "$OUT/debian-fs.json"
rm -rf "$TMP"
du -sh "$OUT"
