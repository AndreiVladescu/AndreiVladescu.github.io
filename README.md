# andreivladescu.github.io

My site, as a Cinnamon-style Linux desktop that runs in the browser.

- `/` is the desktop (`index.html`, `os/`). It opens the classic page in a browser window, shows the projects as folders with their real repository files, and has a terminal, a 3D viewer for STL/STEP, a KiCad viewer (KiCanvas) with a 3D board view generated from the `.kicad_pcb`, Debian 12 in v86 (started with `boot` in the terminal; files stream in on demand, `apt` installs nmap, gdb, tcpdump and other basic tools from a local repository, and a practice target runs at `target.lab`), shareware DOOM with sound (`DOOM.EXE` in the DOOM project folder) and an AI assistant (Qwen3-0.6B, or optionally Qwen3-1.7B, via WebLLM, running on the visitor's GPU, fed with the public READMEs and write-ups). The background is an animated Earth and Moon (three.js, NASA imagery); System Settings switches the theme (Mint-Y Sand, Basalt, Aqua), the background (Earth, honeycomb, plain) and desklets for GitHub contributions (charts and honeycomb calendar), recent public activity and a blinking bench cartoon. `webgpu` in the terminal explains how to turn WebGPU on in the current browser.
- `/classic/` is the plain portfolio page (`classic/index.html`, Jekyll layout in `_layouts/`).

## Updating the projects

The desktop reads `os/data/projects.json`, generated from the project cards in `classic/index.html`:

```sh
python3 tools/build_os_data.py
```

The script calls the GitHub API **without a token**, so it can only ever see public repositories and public profile fields. The assistant knows only what is in `os/data/projects.json` and `os/data/profile.json`; edit `profile.json` to change what it says about me, and keep it to public facts.

Third-party code and licenses: `os/vendor/README.md`.
