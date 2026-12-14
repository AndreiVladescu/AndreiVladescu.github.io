# andreivladescu.github.io

My site, as a Cinnamon-style Linux desktop that runs in the browser.

- `/` is the desktop (`index.html`, `os/`). It opens the classic page in a browser window, shows the projects as folders with their real repository files, and has a terminal, a 3D viewer for STL/STEP, a KiCad viewer (KiCanvas) with a 3D board view generated from the `.kicad_pcb`, a real Linux 6.8 kernel (v86, started with `boot` in the terminal) and an AI assistant (Qwen3-0.6B via WebLLM, running on the visitor's GPU).
- `/classic/` is the plain portfolio page (`classic/index.html`, Jekyll layout in `_layouts/`).

## Updating the projects

The desktop reads `os/data/projects.json`, generated from the project cards in `classic/index.html`:

```sh
python3 tools/build_os_data.py
```

The script calls the GitHub API **without a token**, so it can only ever see public repositories and public profile fields. The assistant knows only what is in `os/data/projects.json` and `os/data/profile.json`; edit `profile.json` to change what it says about me, and keep it to public facts.

Third-party code and licenses: `os/vendor/README.md`.
