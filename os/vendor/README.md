# Third-party components

Bundled here (unmodified):

| Path | Project | Version | License |
| --- | --- | --- | --- |
| `v86/libv86.mjs`, `v86/v86.wasm` | [v86](https://github.com/copy/v86): x86 emulator in WebAssembly | npm 0.5.494 | BSD-2-Clause (`v86/LICENSE`) |
| `v86/seabios.bin`, `v86/vgabios.bin` | [SeaBIOS](https://www.seabios.org/) and the VGA BIOS, as shipped in the v86 repository | v86 master | LGPL-3.0 |
| `v86/buildroot-bzimage68.bin` | Linux 6.8.12 + Buildroot 2024.05.2 userland, the image v86 publishes for its demos (`https://i.copy.sh/buildroot-bzimage68.bin`) | 2024-08-31 build | GPL-2.0 (kernel, BusyBox) and others; sources: [kernel.org](https://cdn.kernel.org/pub/linux/kernel/v6.x/), [buildroot.org](https://buildroot.org/downloads/), build config in the [v86 repository](https://github.com/copy/v86/tree/master/tools/docker) |
| `xterm/` | [xterm.js](https://github.com/xtermjs/xterm.js) + fit addon | 6.0.0 / 0.11.0 | MIT (`xterm/LICENSE`) |
| `three/` | [three.js](https://github.com/mrdoob/three.js) core, STLLoader, OrbitControls | 0.187.0 | MIT (`three/LICENSE`) |
| `kicanvas/` | [KiCanvas](https://github.com/theacodes/kicanvas) KiCad viewer | kicanvas.org build | MIT (`kicanvas/LICENSE.md`) |

Loaded from a CDN only when a visitor uses the feature:

| What | From | License |
| --- | --- | --- |
| [WebLLM](https://github.com/mlc-ai/web-llm) 0.2.89 (assistant runtime) | jsDelivr (`esm.run`) | Apache-2.0 |
| Qwen3-0.6B weights, MLC build | huggingface.co/mlc-ai | Apache-2.0 |
| [occt-import-js](https://github.com/kovacsv/occt-import-js) 0.0.23 (STEP → mesh, OpenCascade) | jsDelivr | LGPL-2.1 |


## Wallpaper images (`os/wallpaper/`)

Public domain NASA imagery, downscaled to 2048×1024 / 1024×512 (copies from Wikimedia Commons):

- `earth_day.jpg`: Blue Marble, *Land_shallow_topo_2048* (NASA Visible Earth)
- `earth_night.jpg`: *The Earth at Night* city lights (NASA / NOAA)
- `moon.jpg`: LRO / LROC colour map, *lroc_color_poles_1k* (NASA Scientific Visualization Studio)
