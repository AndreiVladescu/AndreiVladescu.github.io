# Third-party components

Bundled here (unmodified):

| Path | Project | Version | License |
| --- | --- | --- | --- |
| `v86/libv86.mjs`, `v86/v86.wasm` | [v86](https://github.com/copy/v86): x86 emulator in WebAssembly | npm 0.5.494 | BSD-2-Clause (`v86/LICENSE`) |
| `v86/seabios.bin`, `v86/vgabios.bin` | [SeaBIOS](https://www.seabios.org/) and the VGA BIOS, as shipped in the v86 repository | v86 master | LGPL-3.0 |
| `v86/buildroot-bzimage68.bin` | Linux 6.8.12 + Buildroot 2024.05.2 userland, the image v86 publishes for its demos (`https://i.copy.sh/buildroot-bzimage68.bin`) | 2024-08-31 build | GPL-2.0 (kernel, BusyBox) and others; sources: [kernel.org](https://cdn.kernel.org/pub/linux/kernel/v6.x/), [buildroot.org](https://buildroot.org/downloads/), build config in the [v86 repository](https://github.com/copy/v86/tree/master/tools/docker) |
| `xterm/` | [xterm.js](https://github.com/xtermjs/xterm.js) + fit addon | 6.0.0 / 0.11.0 | MIT (`xterm/LICENSE`) |
| `three/` | [three.js](https://github.com/mrdoob/three.js) core, STLLoader, OrbitControls, OutlineEffect | 0.187.0 | MIT (`three/LICENSE`) |
| `pdfjs/` | [pdf.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`): viewer core, worker, standard fonts, JPEG 2000 / JBIG2 / colour-management WebAssembly | 6.5.438 | Apache-2.0 (`pdfjs/LICENSE`; `pdfjs/wasm/LICENSE_*`) |
| `kicanvas/` | [KiCanvas](https://github.com/theacodes/kicanvas) KiCad viewer | kicanvas.org build | MIT (`kicanvas/LICENSE.md`) |

Loaded from a CDN only when a visitor uses the feature:

| What | From | License |
| --- | --- | --- |
| [WebLLM](https://github.com/mlc-ai/web-llm) 0.2.89 (assistant runtime) | jsDelivr (`esm.run`) | Apache-2.0 |
| Qwen3-0.6B weights, MLC build | huggingface.co/mlc-ai | Apache-2.0 |
| [occt-import-js](https://github.com/kovacsv/occt-import-js) 0.0.23 (STEP → mesh, OpenCascade) | jsDelivr | LGPL-2.1 |


## Wallpaper images (`os/wallpaper/`)

Downscaled to 2048×1024 (Moon 1024×512), copies from Wikimedia Commons:

- `earth_day.jpg`: Blue Marble, *Land_shallow_topo_2048* (NASA Visible Earth), public domain
- `earth_night.jpg`: *The Earth at Night* (NASA / NOAA), public domain; used for the faint night-side ground
- `moon.jpg`: LRO / LROC colour map, *lroc_color_poles_1k* (NASA Scientific Visualization Studio), public domain
- `earth_lights.jpg`, `earth_normal.jpg`, and `earth_data.jpg` (clouds in red, ocean mask in green): from
  [Solar System Scope](https://www.solarsystemscope.com/textures/) 2K Earth maps (night lights, normal, clouds, specular),
  based on NASA data, **CC BY 4.0**, © INOVE / Solar System Scope

## DOOM (`os/doom/`)

- `websockets-doom.js`, `websockets-doom.wasm`: Chocolate Doom compiled to WebAssembly by
  [cloudflare/doom-wasm](https://github.com/cloudflare/doom-wasm) (GPL-2.0; source there and at
  [chocolate-doom](https://github.com/chocolate-doom/chocolate-doom)); this build is from the npm package
  `@nicejsisverycool/tizendoom` 0.1.6. Multiplayer is not used.
- `doom1.wad`: DOOM shareware v1.9 (md5 `f0cefca49926d00903cf57551d901abe`), © id Software, freely
  redistributable unmodified under the shareware licence. `default.cfg` is the engine's config with browser-friendly keys.

## Debian VM (`os/vm/debian/`)

Debian 12 (bookworm) i386 with kernel `linux-image-686`, built with Docker and converted with v86's
`tools/fs2json.py` / `tools/copy-to-sha256.py` (zstd). `debian-fs.json` is the file tree; `flat/` holds each file
once, named by its SHA-256. Packages keep their own licences (see `/usr/share/doc/*/copyright` in the guest);
sources are at [sources.debian.org](https://sources.debian.org/). The build recipe is in `tools/debian-vm/`.

## Word list (`os/data/eff-wordlist.txt`)

EFF's long word list for passphrases (7,776 words), by the [Electronic Frontier Foundation](https://www.eff.org/dice),
[CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/). Dice numbers removed; the words are unchanged.

## webvm-relay (`tools/webvm-relay/`)

Built on [gvisor-tap-vsock](https://github.com/containers/gvisor-tap-vsock) v0.9.1 (Apache-2.0, includes gVisor's
netstack, Apache-2.0) and [coder/websocket](https://github.com/coder/websocket) v1.8.16 (ISC). The binaries are
published as GitHub releases of this repository.
