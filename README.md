# andreivladescu.github.io

My site, as a Cinnamon-style Linux desktop that runs in the browser.

- `/` is the desktop (`index.html`, `os/`). It opens the classic page in a browser window, shows the projects as folders with their real repository files, and has a terminal, a 3D viewer for STL/STEP, a KiCad viewer (KiCanvas) with a 3D board view generated from the `.kicad_pcb`, Debian 12 in v86 (started with `boot` in the terminal; the kernel's boot log shows while files stream in on demand; nmap, xxd and other basic tools are preinstalled, `apt` adds gdb, tcpdump and more from a local repository, and a practice target runs at `target.lab`), shareware DOOM with sound (`DOOM.EXE` in the DOOM project folder), Bug Bounty (`BOUNTY.EXE` in the Games folder: an original canvas shoot-'em-up where a soldering-iron probe clears bugs and malware off a circuit board, with five switchable weapons, four bosses and synthesised sound; the folder also has a shortcut to Heroes III on dos.zone and placeholder shortcuts, with the games' own icons, for Age of Empires II, Counter-Strike 1.6, Red Alert 2 and Worms Armageddon) and an AI assistant (Qwen3-0.6B, or optionally Qwen3-1.7B, via WebLLM, running on the visitor's GPU, fed with the public READMEs and write-ups). The background is an animated Earth and Moon (three.js, NASA imagery) or a toon-shaded model of the Deco X55 on the probe station with its LED blinking; System Settings (or right-clicking the desktop) switches the theme (Mint-Y Sand, Basalt, Aqua), the background (Earth, Workbench, honeycomb, plain) and desklets for GitHub contributions (charts and honeycomb calendar) and recent public activity. Desktop icons snap to a grid and can be dragged around. Clicking a day, month or bar in an enlarged contributions chart lists that period's public commits, pull requests and issues. `webgpu` in the terminal explains how to turn WebGPU on in the current browser.
- More apps: a PDF viewer for datasheets and schematics (pdf.js; project PDFs, local files, search, night mode), a password/passphrase generator (local `crypto.getRandomValues`, EFF word list), and YouTube/Vimeo links play inside the Web Browser window through their embeddable players. Other GitHub Pages sites load in it too, with Web Serial allowed, so geo-tp's ESP32 Bit Pirate web flasher (in the menu) can flash a board from inside the desktop. The mouse's back/forward side buttons work in Files and the Web Browser.
- The VM can get a real network through [`tools/webvm-relay`](tools/webvm-relay/), a small program run on the visitor's computer (no admin rights): the emulated network card's frames go over a WebSocket to a user-space TCP/IP stack that NATs to the host, so `apt`, `curl` and accurate `nmap` scans work. Binaries are in this repository's releases.
- `/classic/` is the plain portfolio page (`classic/index.html`, Jekyll layout in `_layouts/`).

## Updating the projects

The desktop reads `os/data/projects.json`, generated from the project cards in `classic/index.html`:

```sh
python3 tools/build_os_data.py
```

The script calls the GitHub API **without a token**, so it can only ever see public repositories and public profile fields. The assistant knows only what is in `os/data/projects.json` and `os/data/profile.json`; edit `profile.json` to change what it says about me, and keep it to public facts.

Third-party code and licenses: `os/vendor/README.md`.
