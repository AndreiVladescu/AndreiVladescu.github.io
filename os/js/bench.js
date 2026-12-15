// "Workbench" wallpaper: a toon-shaded model of the Deco X55 board on the probe station,
// after the photos in the Deco-X55-OpenWrt write-up. The board lies bottom-up (black heat
// spreader on top), PCBite-style probes on gooseneck arms sit on the 2.54 mm UART header,
// Ethernet and the 12 V plug are seated in their jacks, and the green LED blinks at 1 Hz.
// Units are centimetres. Renders only when something changes: the LED (twice a second)
// or the camera easing after the pointer.
const TAU = Math.PI * 2;

export async function startBench(canvas, { isCovered = () => false } = {}) {
  const THREE = await import("three");
  const { OutlineEffect } = await import("three/addons/OutlineEffect.js");
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const BG = 0x0d0a08;
  renderer.setClearColor(BG, 1);
  const outline = new OutlineEffect(renderer, { defaultThickness: 0.0032, defaultColor: [0.035, 0.03, 0.028], defaultAlpha: 1 });

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(BG, 70, 150);
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 400);

  // ── materials: three-band toon shading ─────────────────────────────────────
  const ramp = new THREE.DataTexture(new Uint8Array([70, 70, 70, 255, 140, 140, 140, 255, 205, 205, 205, 255, 255, 255, 255, 255]), 4, 1);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra });
  const noOutline = (m) => ((m.userData.outlineParameters = { visible: false }), m);
  const thin = (m, t = 0.0018) => ((m.userData.outlineParameters = { thickness: t }), m);

  const canvasTex = (w, h, draw, srgb = true) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  // deterministic randomness, so the board looks the same on every visit
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const mesh = (geo, mat, { cast = true, receive = true } = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast; m.receiveShadow = receive;
    return m;
  };
  const box = (w, h, d, mat, x, y, z, opts) => {
    const m = mesh(new THREE.BoxGeometry(w, h, d), mat, opts);
    m.position.set(x, y + h / 2, z);
    return m;
  };
  const cyl = (rt, rb, h, mat, seg = 24) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  /** Cylinder from point a to point b. */
  const rod = (a, b, r, mat, seg = 16, r2 = r) => {
    const len = a.distanceTo(b);
    const m = mesh(new THREE.CylinderGeometry(r2, r, len, seg), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    return m;
  };
  const tube = (pts, r, mat, seg = 96, rad = 10) =>
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), seg, r, rad, false), mat);

  // ── desk ──────────────────────────────────────────────────────────────────
  const wood = canvasTex(1024, 1024, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data;
    const n1 = (x) => Math.sin(x) * 0.5 + Math.sin(x * 2.17 + 1.3) * 0.3 + Math.sin(x * 5.3 + 0.4) * 0.2;
    for (let y = 0; y < h; y++) {
      const plank = Math.floor(y / 256), py = y % 256;
      for (let x = 0; x < w; x++) {
        const warp = n1(x * 0.006 + plank * 3.1) * 9 + n1(x * 0.021 + plank) * 2;
        const ring = 0.5 + 0.5 * Math.sin((py + warp) * 0.42 + plank * 1.7);
        const fine = 0.5 + 0.5 * Math.sin((py + warp * 1.6) * 1.9);
        let v = 0.72 + ring * 0.2 + fine * 0.08;
        if (py < 2) v *= 0.55; // plank seam
        const i = (y * w + x) * 4;
        d[i] = 118 * v; d[i + 1] = 78 * v; d[i + 2] = 48 * v; d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
  wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
  wood.repeat.set(3, 3);
  const desk = mesh(new THREE.PlaneGeometry(300, 300), noOutline(toon(0xffffff, { map: wood })), { cast: false });
  desk.rotation.x = -Math.PI / 2;
  scene.add(desk);

  // ── probe station base plate ───────────────────────────────────────────────
  const PLATE = { x: 3, z: -4, w: 36, d: 27, t: 0.7 };
  const plateShape = new THREE.Shape();
  {
    const { w, d } = PLATE, r = 2.2, x0 = -w / 2, y0 = -d / 2;
    plateShape.moveTo(x0 + r, y0); plateShape.lineTo(x0 + w - r, y0); plateShape.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
    plateShape.lineTo(x0 + w, y0 + d - r); plateShape.quadraticCurveTo(x0 + w, y0 + d, x0 + w - r, y0 + d);
    plateShape.lineTo(x0 + r, y0 + d); plateShape.quadraticCurveTo(x0, y0 + d, x0, y0 + d - r);
    plateShape.lineTo(x0, y0 + r); plateShape.quadraticCurveTo(x0, y0, x0 + r, y0);
  }
  const plateGeo = new THREE.ExtrudeGeometry(plateShape, { depth: PLATE.t, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 2, curveSegments: 10 });
  plateGeo.rotateX(-Math.PI / 2);
  const plate = mesh(plateGeo, toon(0x232325));
  plate.position.set(PLATE.x, 0.15, PLATE.z);
  scene.add(plate);
  const plateTop = PLATE.t + 0.3;

  // ── the board ─────────────────────────────────────────────────────────────
  const B = { w: 14, d: 11, t: 0.16, lift: 1.1 }; // lift: board holders on the plate
  const board = new THREE.Group();
  board.position.set(-1, plateTop + B.lift, 3.2);
  board.rotation.y = -0.06;
  scene.add(board);
  const top = B.t; // board-local height of the top copper

  // spreader footprint, header and other spots the texture leaves room for (board-local x, z)
  const SPR = { x0: -3.6, x1: 6.5, z0: -4.5, z1: 4.0 };
  const HEADER = [0, 1, 2, 3].map((i) => V(-3.0 + i * 0.254, top, -4.95));
  const TP = V(0.55, top, -5.05); // a test point next to the inductor

  const pcbTex = canvasTex(1400, 1100, (g, w, h) => {
    const sx = w / B.w, sz = h / B.d;
    const px = (x) => (x + B.w / 2) * sx, pz = (z) => (z + B.d / 2) * sz;
    g.fillStyle = "#14774a"; g.fillRect(0, 0, w, h);
    // traces under the solder mask, slightly darker and lighter
    for (let i = 0; i < 160; i++) {
      g.strokeStyle = rnd() < 0.5 ? "#106640" : "#1c8655";
      g.lineWidth = 2 + rnd() * 5;
      let x = rnd() * w, y = rnd() * h;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 3; k++) {
        if (rnd() < 0.5) x += (rnd() - 0.5) * 300; else y += (rnd() - 0.5) * 300;
        const dd = (rnd() - 0.5) * 60; x += dd; y += dd;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // vias
    for (let i = 0; i < 260; i++) {
      const x = rnd() * w, y = rnd() * h;
      g.fillStyle = "#c8a24a"; g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fill();
      g.fillStyle = "#0b3d27"; g.beginPath(); g.arc(x, y, 1.8, 0, TAU); g.fill();
    }
    // silkscreen designators
    g.fillStyle = "#eef2ec"; g.font = "600 15px monospace";
    const des = ["R", "C", "C", "R", "L", "C", "R", "Q", "D"];
    for (let i = 0; i < 150; i++) {
      const x = rnd() * w, y = rnd() * h;
      g.save(); g.translate(x, y); if (rnd() < 0.4) g.rotate(-Math.PI / 2);
      g.fillText(des[Math.floor(rnd() * des.length)] + Math.floor(rnd() * 480 + 10), 0, 0);
      g.restore();
    }
    // 0402/0603 footprints (pads)
    g.fillStyle = "#cfd3d6";
    for (let i = 0; i < 220; i++) {
      const x = rnd() * w, y = rnd() * h, v = rnd() < 0.5;
      g.fillRect(x, y, v ? 7 : 6, v ? 6 : 7); g.fillRect(x + (v ? 0 : 14), y + (v ? 14 : 0), v ? 7 : 6, v ? 6 : 7);
    }
    // mounting holes with copper rings
    for (const [x, z] of [[-6.2, -4.7], [6.2, -4.7], [-6.2, 4.7], [6.2, 4.7]]) {
      g.fillStyle = "#d9893f"; g.beginPath(); g.arc(px(x), pz(z), 26, 0, TAU); g.fill();
      g.fillStyle = "#0a0a0a"; g.beginPath(); g.arc(px(x), pz(z), 15, 0, TAU); g.fill();
    }
    // UART header: gold through-hole pads, outline and labels
    g.strokeStyle = "#eef2ec"; g.lineWidth = 3;
    const hx = px(HEADER[0].x) - 18, hz = pz(HEADER[0].z) - 18;
    g.strokeRect(hx, hz, 0.254 * 4 * sx + 6, 36);
    for (const p of [...HEADER, TP]) {
      g.fillStyle = "#e0b04f"; g.beginPath(); g.arc(px(p.x), pz(p.z), 11, 0, TAU); g.fill();
      g.fillStyle = "#3b2a10"; g.beginPath(); g.arc(px(p.x), pz(p.z), 4.5, 0, TAU); g.fill();
    }
    g.fillStyle = "#eef2ec"; g.font = "700 22px sans-serif";
    g.save(); g.translate(px(-4.2), pz(-2.6)); g.rotate(-Math.PI / 2); g.fillText("BOTTOM", 0, 0); g.restore();
    g.font = "600 16px monospace";
    g.fillText("J1", px(-3.15), pz(-4.45));
    g.fillText("SP10", px(0.3), pz(-4.55));
    g.fillText("208-4EP09184 9A0", px(-6.6), pz(5.25));
    g.fillText("94V-0", px(4.6), pz(5.25));
  });
  const pcbMat = toon(0xffffff, { map: pcbTex });
  const edgeMat = toon(0x0f5a37);
  const pcb = mesh(new THREE.BoxGeometry(B.w, B.t, B.d), [edgeMat, edgeMat, pcbMat, edgeMat, edgeMat, edgeMat]);
  pcb.position.y = B.t / 2;
  board.add(pcb);

  // board holders: black blocks with spring pins under the corners
  const holderMat = toon(0x18181a);
  for (const [x, z] of [[-6.2, -4.7], [6.2, -4.7], [-6.2, 4.7], [6.2, 4.7]]) {
    const hld = box(1.2, B.lift, 1.2, holderMat, x, -B.lift, z);
    board.add(hld);
  }

  // black stamped heat spreader: a shallow inverted tray with a pressed channel
  const sprMat = toon(0x161617, { emissive: 0x050505 });
  const sw = SPR.x1 - SPR.x0, sd = SPR.z1 - SPR.z0, scx = (SPR.x0 + SPR.x1) / 2, scz = (SPR.z0 + SPR.z1) / 2;
  const sprH = 0.5;
  board.add(box(sw, 0.08, sd, sprMat, scx, top + sprH - 0.08, scz));
  board.add(box(sw, sprH, 0.06, thin(toon(0x101011)), scx, top, SPR.z0));
  board.add(box(sw, sprH, 0.06, thin(toon(0x101011)), scx, top, SPR.z1));
  board.add(box(0.06, sprH, sd, thin(toon(0x101011)), SPR.x0, top, scz));
  board.add(box(0.06, sprH, sd, thin(toon(0x101011)), SPR.x1, top, scz));
  // the router's heatsink: a row of black fins on the spreader, clear of the corner screws
  {
    const finMat = thin(toon(0x1c1c1e), 0.0022), x0 = SPR.x0 + 1.75, x1 = SPR.x1 - 1.45, n = 13;
    board.add(box(x1 - x0 + 0.5, 0.12, sd - 1.0, thin(toon(0x19191b)), (x0 + x1) / 2, top + sprH, scz)); // fin base
    for (let i = 0; i < n; i++) board.add(box(0.13, 1.25, sd - 1.3, finMat, x0 + (i * (x1 - x0)) / (n - 1), top + sprH + 0.12, scz));
  }
  const nut = cyl(0.42, 0.42, 0.28, toon(0xb8bcc2), 6);
  nut.position.set(SPR.x0 + 0.9, top + sprH + 0.14, SPR.z0 + 0.9);
  board.add(nut);
  const nutHole = cyl(0.17, 0.17, 0.3, toon(0x222222), 16);
  nutHole.position.copy(nut.position).y += 0.01;
  board.add(nutHole);
  for (const [x, z] of [[SPR.x1 - 0.8, SPR.z1 - 0.8], [SPR.x1 - 0.8, SPR.z0 + 0.8]]) {
    const s = cyl(0.3, 0.3, 0.12, toon(0x9a9ea4), 20);
    s.position.set(x, top + sprH + 0.12, z);
    board.add(s);
  }

  // three-port white RJ45 block on the left edge, with port LEDs
  const white = toon(0xe9e7e0);
  const rj = box(2.8, 1.4, 5.3, white, -6.0, top, -2.45);
  board.add(rj);
  const dark = toon(0x0c0c0c);
  const ETH_Z = -2.45; // the plugged port: the middle one
  for (const z of [-4.15, -2.45, -0.75]) {
    board.add(box(0.2, 0.95, 1.25, noOutline(dark), -7.32, top + 0.2, z));
    board.add(box(0.05, 0.16, 0.22, noOutline(toon(0x37d35a, { emissive: 0x1a6b2a })), -7.42, top + 1.14, z - 0.42));
    board.add(box(0.05, 0.16, 0.22, noOutline(toon(0xf0a030, { emissive: 0x6b4010 })), -7.42, top + 1.14, z + 0.42));
  }
  // the Ethernet plug: clear body inside the port, black boot, black cable
  board.add(box(0.9, 0.82, 1.12, toon(0xcfd6d8, { transparent: true, opacity: 0.85 }), -7.75, top + 0.26, ETH_Z));
  board.add(box(1.5, 1.0, 1.25, toon(0x151515), -8.9, top + 0.18, ETH_Z));
  board.add(rod(V(-9.6, top + 0.68, ETH_Z), V(-10.6, top + 0.68, ETH_Z), 0.36, toon(0x151515), 16, 0.3));

  // 12 V barrel jack with the white plug pushed all the way in
  board.add(box(1.8, 1.15, 1.3, toon(0x141414), -6.4, top, 1.1));
  const plugY = top + 0.62;
  board.add(rod(V(-7.25, plugY, 1.1), V(-8.9, plugY, 1.1), 0.48, white, 24));
  for (let i = 0; i < 5; i++) board.add(rod(V(-8.9 - i * 0.28, plugY, 1.1), V(-9.08 - i * 0.28, plugY, 1.1), 0.4 - i * 0.04, toon(0xdedcd4), 20));
  // electrolytic capacitor, inductor, magnetics, small parts
  const cap = cyl(0.34, 0.34, 0.8, toon(0x1d2b4f), 24);
  cap.position.set(-4.7, top + 0.4, 2.6);
  board.add(cap);
  const capTop = cyl(0.3, 0.3, 0.02, noOutline(toon(0xb9bcc0)), 24);
  capTop.position.set(-4.7, top + 0.81, 2.6);
  board.add(capTop);
  board.add(box(0.75, 0.45, 0.75, toon(0x56595e), -0.75, top, -5.0));
  for (let i = 0; i < 4; i++) board.add(box(0.75, 0.32, 0.62, toon(0x1b1b1c), -4.2, top, -3.9 + i * 0.95));
  board.add(box(0.75, 0.32, 0.62, toon(0x1b1b1c), -1.9, top, 4.85));
  // U.FL connector for the antenna pigtail
  const ufl = cyl(0.16, 0.16, 0.18, toon(0xd2b35c), 16);
  ufl.position.set(5.3, top + 0.09, 4.75);
  board.add(ufl);

  // passives: one instanced mesh, no outlines (too small)
  {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = noOutline(toon(0xffffff));
    const N = 170;
    const inst = new THREE.InstancedMesh(geo, mat, N);
    inst.castShadow = false; inst.receiveShadow = true;
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    const free = (x, z) => !(x > SPR.x0 - 0.3 && x < SPR.x1 + 0.3 && z > SPR.z0 - 0.3 && z < SPR.z1 + 0.3) &&
      !(x < -3.7 && z > -5.3 && z < 2.0) && !(x < -4.9 && z > 1.7 && z < 3.2) && Math.hypot(x - HEADER[1].x, z - HEADER[1].z) > 0.9 &&
      Math.abs(Math.abs(x) - 6.2) + Math.abs(Math.abs(z) - 4.7) > 1.1 && Math.abs(x) < 6.8 && Math.abs(z) < 5.3;
    let n = 0;
    while (n < N) {
      const x = (rnd() - 0.5) * B.w, z = (rnd() - 0.5) * B.d;
      if (!free(x, z)) continue;
      const kind = rnd();
      const [w, hgt, d] = kind < 0.55 ? [0.16, 0.05, 0.08] : kind < 0.85 ? [0.2, 0.07, 0.1] : [0.3, 0.1, 0.28];
      const rot = rnd() < 0.5 ? 0 : Math.PI / 2;
      m4.compose(V(x, top + hgt / 2, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rot), V(w, hgt, d));
      inst.setMatrixAt(n, m4);
      inst.setColorAt(n, col.set(kind < 0.55 ? 0xc9a77a : kind < 0.85 ? 0x26272a : 0x1a1a1b));
      n++;
    }
    board.add(inst);
  }

  // the green status LED, front right corner
  const ledLocal = V(6.55, top, 5.05);
  const ledMat = noOutline(toon(0x1f5e2b, { emissive: 0x000000 }));
  board.add(box(0.32, 0.16, 0.2, ledMat, ledLocal.x, ledLocal.y, ledLocal.z));
  board.updateMatrixWorld(true);
  const W = (p) => p.clone().applyMatrix4(board.matrixWorld);
  const ledW = W(ledLocal).add(V(0, 0.15, 0));

  // ── cables ────────────────────────────────────────────────────────────────
  // Both leads leave the jacks to the left, lie on the plate, drop over its left edge
  // and curve round the front of the bench to the right, where the PSU and switch are.
  const PL = { x0: PLATE.x - PLATE.w / 2 - 0.15, x1: PLATE.x + PLATE.w / 2 + 0.15, z0: PLATE.z - PLATE.d / 2 - 0.15, z1: PLATE.z + PLATE.d / 2 + 0.15 };
  // a cable that rests on whatever is under it: no point dips into the plate or the desk
  const cable = (pts, r, mat, seg, rad = 10) => {
    const pts2 = new THREE.CatmullRomCurve3(pts, false, "centripetal").getSpacedPoints(seg * 2).map((p) => {
      const floor = p.x > PL.x0 && p.x < PL.x1 && p.z > PL.z0 && p.z < PL.z1 ? plateTop : 0;
      if (p.y < floor + r) p.y = floor + r;
      return p;
    });
    return tube(pts2, r, mat, seg, rad);
  };
  // the far ends run off into the fog, past where the PSU and switch would be
  const away = (y, dz) => [V(60, y, PL.z1 - 5 + dz), V(90, y, PL.z1 - 8 + dz), V(160, y, PL.z1 - 11 + dz)];
  const plugEnd = W(V(-10.4, plugY, 1.1));
  const pw = 0.22;
  // out of the plug in a straight line, then one smooth arc over the plate's left edge
  scene.add(cable([plugEnd, plugEnd.clone().add(V(-1.3, 0, 0.04)), plugEnd.clone().add(V(-2.7, -0.45, 0.3)), V(PL.x0 + 0.25, plateTop + pw + 0.1, plugEnd.z + 0.9),
    V(PL.x0 - 0.9, 0.9, plugEnd.z + 1.5), V(PL.x0 - 1.6, pw, plugEnd.z + 2.6), V(PL.x0 - 1.7, pw, PL.z1 - 0.5), V(PL.x0 + 3, pw, PL.z1 + 3.2),
    V(8, pw, PL.z1 + 3.8), V(24, pw, PL.z1 + 2.4), V(38, pw, PL.z1 - 1), ...away(pw, 0)], pw, toon(0xeeece6), 420));
  const ethEnd = W(V(-10.6, top + 0.68, ETH_Z));
  const ew = 0.33;
  scene.add(cable([ethEnd, ethEnd.clone().add(V(-1.3, 0, -0.03)), ethEnd.clone().add(V(-2.6, -0.5, -0.15)), V(PL.x0 + 0.25, plateTop + ew + 0.1, ethEnd.z - 0.2),
    V(PL.x0 - 1.0, 1.0, ethEnd.z + 0.1), V(PL.x0 - 2.3, ew, ethEnd.z + 1.0), V(PL.x0 - 3.4, ew, PL.z1 - 1), V(PL.x0 + 1, ew, PL.z1 + 5.6),
    V(8, ew, PL.z1 + 6.2), V(24, ew, PL.z1 + 4.8), V(38, ew, PL.z1 + 1.4), ...away(ew, 2)], ew, toon(0x141414), 420));
  // the antenna board rests on the plate, right of the router, on its short pigtail
  const uflW = W(V(5.3, top + 0.18, 4.75));
  const antPos = V(12.5, plateTop + 0.06, 6.3);
  // up off the U.FL, over the board edge, a gentle fall onto the plate, then along it
  const antIn = antPos.clone().add(V(-2.75, 0.16, 0.33));
  scene.add(cable([uflW, uflW.clone().add(V(0.25, 0.4, 0.05)), W(V(6.6, top + 0.55, 4.95)), W(V(8.2, top - 0.2, 5.1)),
    V(antIn.x - 1.3, plateTop + 0.08, antIn.z - 0.05), antIn], 0.06, thin(toon(0x101010)), 90, 6));
  const antTex = canvasTex(512, 220, (g, w, h) => {
    g.fillStyle = "#1a9a6e"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#d9a35a"; g.lineWidth = 9; g.lineCap = "round";
    g.beginPath(); g.moveTo(40, 110); g.lineTo(220, 110); g.moveTo(290, 110); g.lineTo(470, 110);
    g.moveTo(60, 60); g.lineTo(200, 60); g.moveTo(310, 60); g.lineTo(450, 60);
    g.moveTo(60, 160); g.lineTo(200, 160); g.moveTo(310, 160); g.lineTo(450, 160); g.stroke();
    g.fillStyle = "#eef2ec"; g.font = "600 18px monospace"; g.fillText("ANT-2G5G  ES191", 150, 205);
  });
  const ant = mesh(new THREE.BoxGeometry(6.2, 0.1, 2.6), [toon(0x13724f), toon(0x13724f), toon(0xffffff, { map: antTex }), toon(0x13724f), toon(0x13724f), toon(0x13724f)]);
  ant.position.copy(antPos).add(V(0, 0.05, 0));
  ant.rotation.y = -0.12;
  scene.add(ant);

  // ── probes (PCBite-style): magnetic base, gooseneck arm, holder, SP10 probe, wire ──
  const ribs = canvasTex(64, 8, (g) => {
    g.fillStyle = "#2a2a2c"; g.fillRect(0, 0, 64, 8);
    g.fillStyle = "#111112"; for (let x = 0; x < 64; x += 16) g.fillRect(x, 0, 8, 8);
  });
  ribs.wrapS = ribs.wrapT = THREE.RepeatWrapping;
  const black = toon(0x161618), probeBody = toon(0x0d0d0e), gold = toon(0xe6b85a, { emissive: 0x2a1c05 });
  const probes = [
    { tip: W(HEADER[0]), fan: -1.05, wire: 0x1a1a1a, base: V(-9, 0, -13.5) },
    { tip: W(HEADER[1]), fan: -0.38, wire: 0xb56bd6, base: V(-3, 0, -15.5) },
    { tip: W(HEADER[2]), fan: 0.28, wire: 0x17a37a, base: V(3, 0, -15.8) },
    { tip: W(HEADER[3]), fan: 0.95, wire: 0x262626, base: V(9.5, 0, -13.5) },
    { tip: W(TP), fan: 1.7, wire: 0xe2b52b, base: V(15.5, 0, -9.5) },
  ];
  // the logic analyser: a red anodised aluminium box on the desk, right of the plate, with the
  // probe harness in a 2x5 connector on the side facing the bench and USB on the other side
  const LA = (() => {
    const g = new THREE.Group(), w = 6, d = 6, t = 1.15, r = 0.9;
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2 + r, -d / 2); sh.lineTo(w / 2 - r, -d / 2); sh.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
    sh.lineTo(w / 2, d / 2 - r); sh.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2); sh.lineTo(-w / 2 + r, d / 2);
    sh.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r); sh.lineTo(-w / 2, -d / 2 + r); sh.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: t - 0.3, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 3, curveSegments: 12 });
    geo.rotateX(-Math.PI / 2);
    const body = mesh(geo, toon(0xc4202b)); body.position.y = 0.15; g.add(body);
    const face = mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.03, 40), noOutline(toon(0xa31a23))); face.position.set(0.6, t + 0.02, 0.4); g.add(face);
    g.add(box(0.5, 0.7, 2.4, toon(0x111111), -w / 2 - 0.25, 0.2, 0));      // harness connector
    g.add(box(0.25, 0.22, 0.7, toon(0xaab0b6), w / 2 + 0.05, 0.45, 0));     // USB-C
    for (let i = 0; i < 2; i++) g.add(box(0.05, 0.12, 0.12, noOutline(toon(i ? 0x6dff8e : 0x2b8cff, { emissive: i ? 0x1d7a35 : 0x103e7a })), w / 2 + 0.02, 0.75, -1.2 + i * 0.3));
    g.position.set(27, 0, -6.5);
    g.rotation.y = 0.45;
    scene.add(g);
    g.updateMatrixWorld(true);
    const toW = (v) => v.applyMatrix4(g.matrixWorld);
    const outDir = V(-1, 0, 0).applyQuaternion(g.quaternion);
    // USB cable off to the right, to the laptop
    const usb = toW(V(w / 2 + 0.2, 0.56, 0));
    scene.add(tube([usb, usb.clone().add(V(1.4, 0, -0.6)), V(usb.x + 5, 0.25, usb.z - 1), V(usb.x + 12, 0.25, usb.z + 2), V(70, 0.25, usb.z + 4), V(100, 0.25, usb.z + 5), V(160, 0.25, usb.z + 6)], 0.17, toon(0x3a3a3d), 200, 8));
    return { out: outDir, pin: (i) => toW(V(-w / 2 - 0.5, 0.55, -0.9 + i * 0.45)) };
  })();

  probes.forEach((p, i) => (p.i = i));
  for (const p of probes) {
    p.base.y = plateTop;
    const tip = p.tip.clone().add(V(0, 0.02, 0));
    const dir = V(p.fan * 0.62, 1.55, -1.0).normalize();
    const side = V(0, 1, 0).cross(dir).normalize();
    const at = (s) => tip.clone().addScaledVector(dir, s);
    scene.add(rod(at(0), at(1.3), 0.03, gold, 8, 0.03));
    scene.add(rod(at(1.3), at(3.0), 0.17, probeBody, 16, 0.12));
    scene.add(rod(at(3.0), at(4.0), 0.55, black, 24, 0.2));
    scene.add(rod(at(4.0), at(8.6), 0.55, black, 24));
    scene.add(rod(at(8.6), at(9.2), 0.42, toon(0x2b2b2e), 16, 0.55));
    // gooseneck: from the back of the holder, up and over, down to the base on the plate
    const end = at(9.2);
    const arm = ribs.clone(); arm.needsUpdate = true;
    const g = tube([end, end.clone().addScaledVector(dir, 2.2), end.clone().add(V(0, 4.5, -2.5)).lerp(p.base.clone().add(V(0, 11, 0)), 0.5),
      p.base.clone().add(V(0, 9, 0.5)), p.base.clone().add(V(0, 3.5, 0)), p.base.clone().add(V(0, 1.1, 0))], 0.24, toon(0xffffff, { map: arm }), 120, 10);
    arm.repeat.set(g.geometry.parameters.path.getLength() * 3.2, 1);
    scene.add(g);
    const foot = cyl(1.7, 1.8, 0.55, black, 32); foot.position.copy(p.base).add(V(0, 0.28, 0)); scene.add(foot);
    const post = cyl(0.55, 0.7, 0.9, black, 24); post.position.copy(p.base).add(V(0, 0.95, 0)); scene.add(post);
    // the wire leaves the back of the probe and arcs over to the logic analyser
    const s0 = at(2.6).addScaledVector(side, 0.18);
    const pin = LA.pin(p.i), out = LA.out.clone();
    const arcH = 15.5 + p.i * 0.45;
    scene.add(tube([s0, at(4.8).addScaledVector(side, 0.5), s0.clone().lerp(pin, 0.3).add(V(0, arcH, 0)), s0.clone().lerp(pin, 0.68).add(V(0, arcH * 0.82, 0)),
      pin.clone().addScaledVector(out, 3.2).add(V(0, 2.2, 0)), pin.clone().addScaledVector(out, 0.9).add(V(0, 0.1, 0)), pin], 0.075, thin(toon(p.wire), 0.002), 160, 8));
  }

  // spare brass pogo pins standing on the plate (behind, right)
  for (const [x, z] of [[14.2, -14.6], [16.8, -15.4], [19.1, -14.2]]) {
    const foot = cyl(0.75, 0.8, 0.3, black, 24); foot.position.set(x, plateTop + 0.15, z); scene.add(foot);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const r = cyl(i % 2 ? 0.4 : 0.55, i % 2 ? 0.4 : 0.55, 0.36, black, 20);
      r.position.set(x, plateTop + 0.3 + 0.18 + i * 0.36, z);
      scene.add(r);
    }
    const c = mesh(new THREE.ConeGeometry(0.33, 1.6, 20), gold);
    c.position.set(x, plateTop + 0.3 + n * 0.36 + 0.8, z);
    scene.add(c);
  }

  // ── light ─────────────────────────────────────────────────────────────────
  scene.add(new THREE.HemisphereLight(0x8a97b8, 0x3a2a1c, 0.55));
  const lamp = new THREE.DirectionalLight(0xffd7a8, 1.15);
  lamp.position.set(-28, 50, 22);
  lamp.target.position.set(2, 0, -3);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  Object.assign(lamp.shadow.camera, { left: -36, right: 36, top: 30, bottom: -30, near: 10, far: 120 });
  lamp.shadow.bias = -0.0006;
  lamp.shadow.normalBias = 0.03;
  scene.add(lamp, lamp.target);
  const rim = new THREE.DirectionalLight(0x6f8fd0, 0.35);
  rim.position.set(30, 20, -40);
  scene.add(rim);

  const led = new THREE.PointLight(0x3dff6e, 0, 0, 2);
  led.position.copy(ledW).add(V(0.15, 0.25, 0.2));
  scene.add(led);
  const glowTex = canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(220,255,225,1)"); gr.addColorStop(0.12, "rgba(90,255,130,.85)");
    gr.addColorStop(0.4, "rgba(40,220,90,.25)"); gr.addColorStop(1, "rgba(0,120,40,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const glow = new THREE.Sprite(glowMat); glow.scale.setScalar(3.2); glow.position.copy(ledW);
  const haze = new THREE.Sprite(glowMat.clone()); haze.material.opacity = 0.35; haze.scale.setScalar(16); haze.position.copy(ledW);
  scene.add(glow, haze);
  const setLed = (on) => {
    led.intensity = on ? 90 : 0;
    ledMat.emissive.setHex(on ? 0x6dff8e : 0x000000);
    ledMat.color.setHex(on ? 0xb8ffc8 : 0x1f5e2b);
    glow.visible = haze.visible = on;
  };

  // ── the cat: a ginger tabby asleep in a loaf beside the bench, back to the viewer ─
  // Life-size next to a 10 cm plate, so the frame only catches part of it.
  // It breathes; clicking it makes the tail swish and an ear flick.
  const cat = (() => {
    const g = new THREE.Group();
    // Wrapped round the body: u runs round the girth (belly seam at both edges, spine in the middle),
    // v along the spine. So the edges are the cream belly and the stripes cross the back.
    const fur = canvasTex(512, 512, (c) => {
      const w = 256, h = 256;
      c.scale(2, 2);
      c.fillStyle = "#e48a3e"; c.fillRect(0, 0, w, h);
      c.fillStyle = "#cf7430";
      for (let i = 0; i < 10; i++) { // faint tabby stripes, tapering down the flanks
        const y = 30 + i * 21 + (i % 2) * 3, x0 = 74 + (i % 3) * 7, x1 = w - 74 - ((i + 1) % 3) * 7, t = 3.2 - (i % 3) * 0.5;
        c.beginPath(); c.moveTo(x0, y);
        for (let x = x0; x <= x1; x += 4) c.lineTo(x, y - t * Math.sin(((x - x0) / (x1 - x0)) * Math.PI) + Math.sin(x / 19 + i) * 2.5);
        for (let x = x1; x >= x0; x -= 4) c.lineTo(x, y + t * Math.sin(((x - x0) / (x1 - x0)) * Math.PI) + Math.sin(x / 19 + i) * 2.5);
        c.fill();
      }
      c.fillStyle = "#f3ede2";
      for (const side of [0, 1]) { // the belly, with a ragged edge where the fur overlaps
        c.beginPath(); c.moveTo(side * w, 0);
        for (let y = 0; y <= h; y += 1) {
          const d = 60 + Math.sin(y / 6.5 + side) * 3 + Math.sin(y / 2.3 + side * 2) * 2.5;
          c.lineTo(side ? w - d : d, y);
        }
        c.lineTo(side * w, h); c.fill();
      }
    });
    const furMat = thin(toon(0xffffff, { map: fur }), 0.0026);
    const plain = thin(toon(0xe48a3e), 0.0026);
    const dark = thin(toon(0xcf7430), 0.0024);
    const white = thin(toon(0xf3ede2), 0.0024);
    // The lamp's shadow map only covers the bench, so the cat doesn't cast into it (the shadow would
    // be cut off in a straight line); a flat patch on the desk grounds it instead.
    const part = (geo, mat) => mesh(geo, mat, { cast: false });
    const ball = (sx, sy, sz, mat, x, y, z, seg = 32) => {
      const m = part(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), mat);
      m.scale.set(sx, sy, sz); m.position.set(x, y, z);
      return m;
    };
    // body: a long loaf turned round the spine. Rump, a gentle rise at the hips, waist, then shoulders
    // that run straight into the back of the head, with no neck to speak of.
    const profile = new THREE.SplineCurve([[0.01, -10], [2.8, -9.6], [4.6, -8.2], [5.5, -5.8], [5.2, -2.8], [4.7, 0.2],
      [4.5, 3], [4.2, 5.4], [3.7, 7.4], [2.8, 9.2], [0.01, 10.4]].map(([r, x]) => new THREE.Vector2(r, x))).getPoints(44);
    const bodyGeo = new THREE.LatheGeometry(profile, 44, Math.PI / 2);
    bodyGeo.rotateZ(-Math.PI / 2); // spine along x, head at +x
    const bp = bodyGeo.attributes.position, lift = 3.3;
    for (let i = 0; i < bp.count; i++) { // flatten the underside so it sits on the desk
      const y = bp.getY(i);
      bp.setY(i, (y < 0 ? y * 0.6 : y * 1.1) + lift);
    }
    bodyGeo.computeVertexNormals();
    const body = part(bodyGeo, furMat);
    g.add(body);
    for (const side of [-1, 1]) {
      const haunch = ball(3.9, 3.2, 1.7, plain, -5.6, 3.2, side * 4.2); // folded hind leg
      haunch.rotation.z = 0.22;
      g.add(haunch);
      g.add(ball(1.6, 0.7, 1.0, white, -1.6, 0.6, side * 4.6, 20)); // white hind foot peeking out
      g.add(ball(1.3, 0.6, 1.0, white, 9.4, 0.5, side * 1.5, 20)); // tucked front paw
    }
    g.add(ball(2.2, 2.3, 3.1, white, 7.9, 2.6, 0, 24)); // white chest
    const head = new THREE.Group();
    head.position.set(10.1, 6.3, 0.2);
    head.rotation.set(0.05, 0.08, -0.12); // resting, tipped forward
    head.add(ball(3.4, 3.1, 3.7, plain, 0, 0, 0));
    head.add(ball(1.3, 1.0, 1.8, white, 2.3, -1.2, 0, 16)); // muzzle and chin
    const ears = [], earGeo = new THREE.ConeGeometry(1.95, 3.9, 4).rotateY(Math.PI / 4).scale(0.45, 1, 1); // a flat, wide triangle
    for (const side of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(0.2, 2.1, side * 2.0);
      ear.rotation.set(side * 0.3, 0, -0.1);
      const outer = part(earGeo, plain);
      outer.position.y = 1.45;
      ear.add(outer);
      head.add(ear);
      ears.push(ear);
    }
    g.add(head);
    // the tail: rooted at the base of the spine, high on the back of the rump. It drops to the desk
    // behind the cat and lies round the near hind leg, clear of the flank all the way.
    const N = 14, tail = [];
    const path = new THREE.CatmullRomCurve3([V(-8.3, 5.6, 0), V(-10.2, 4.9, -0.1), V(-11.3, 2.6, -0.6), V(-11.7, 0.75, -1.9),
      V(-11.0, 0.6, -4.4), V(-9.0, 0.5, -6.4), V(-6.4, 0.45, -7.0), V(-3.6, 0.4, -6.9)]).getSpacedPoints(N);
    const up = V(0, 1, 0), bx = V(0, 0, 0), by = V(0, 0, 0), bz = V(0, 0, 0), basis = new THREE.Matrix4();
    let parent = g, parentQ = new THREE.Quaternion(), at = path[0];
    for (let i = 0; i < N; i++) {
      // each joint's x axis runs along its stretch of the path, y stays as upright as it can
      bx.subVectors(path[i + 1], path[i]);
      const len = bx.length();
      bx.normalize(); bz.crossVectors(bx, up).normalize(); by.crossVectors(bz, bx);
      const q = new THREE.Quaternion().setFromRotationMatrix(basis.makeBasis(bx, by, bz));
      const joint = new THREE.Group();
      joint.position.copy(at);
      joint.quaternion.copy(parentQ.clone().invert().multiply(q));
      joint.userData.base = joint.quaternion.clone();
      const seg = part(new THREE.CapsuleGeometry(0.56 - (i / N) * 0.26, len, 4, 12), i % 3 === 2 ? dark : plain);
      seg.rotation.z = Math.PI / 2; seg.position.x = len / 2;
      joint.add(seg);
      parent.add(joint);
      tail.push(joint);
      parent = joint; parentQ = q; at = V(len, 0, 0);
    }
    const ground = mesh(new THREE.CircleGeometry(1, 40), noOutline(new THREE.MeshBasicMaterial({ color: 0x0a0605, transparent: true, opacity: 0.36, depthWrite: false })), { cast: false, receive: false });
    ground.rotation.x = -Math.PI / 2; ground.scale.set(10.8, 6.2, 1); ground.position.set(0.5, 0.02, 0.4);
    g.add(ground);
    // lying right of the bench, over the cables that run off that way, back to the viewer
    g.position.set(57.6, 0, 4.7);
    g.rotation.y = 0.65;
    g.scale.setScalar(3);
    scene.add(g);
    let swish = -1, flick = 0;
    const bend = new THREE.Quaternion(), euler = new THREE.Euler();
    return {
      group: g,
      get swishing() { return swish >= 0; },
      poke(now) { swish = now; flick = Math.random() < 0.5 ? 0 : 1; },
      /** Advance the animation; returns whether anything moved. */
      tick(now, still) {
        let moved = false;
        if (!still) { body.scale.y = 1 + 0.012 * Math.sin((now / 1000) * (2 * Math.PI / 3.6)); moved = true; }
        if (swish >= 0) {
          const t = (now - swish) / 1000, dur = 2.4;
          const a = t < dur ? Math.sin(Math.min(1, t * 3) * Math.PI / 2) * (1 - t / dur) : 0;
          tail.forEach((j, i) => {
            // only the part lying on the desk moves, and only outwards and up: never into the flank
            const k = Math.max(0, (i - 4) / (N - 5));
            euler.set(0, a * 0.14 * k * (0.5 + 0.5 * Math.sin(t * 9 - i * 0.5)), a * 0.07 * k * k);
            j.quaternion.copy(j.userData.base).multiply(bend.setFromEuler(euler));
          });
          const e = t < 0.45 ? Math.sin((t / 0.45) * Math.PI * 3) * (1 - t / 0.45) : 0;
          ears[flick].rotation.x = (flick ? 1 : -1) * (0.3 + e * 0.5);
          if (t >= dur) swish = -1;
          moved = true;
        }
        return moved;
      },
    };
  })();

  // ── camera, layout, render loop ───────────────────────────────────────────
  const look = V(1, 2.5, -1.5);
  const home = { yaw: -0.38, pitch: 0.66, dist: 80 };
  const cam = { yaw: home.yaw, pitch: home.pitch }, aim = { ...cam };
  const placeCamera = () => {
    const { dist } = home;
    camera.position.set(look.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * dist, look.y + Math.sin(cam.pitch) * dist,
      look.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * dist);
    camera.lookAt(look);
  };
  let dirty = true;
  const layout = () => {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // a narrow screen sees the board from further away; a wide one keeps it clear of the side panels
    home.dist = w < 760 ? 110 : 80 * Math.max(1, 1.45 / camera.aspect);
    camera.fov = 30;
    if (w >= 1100) camera.setViewOffset(w, h, Math.min(160, w * 0.07), 0, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    placeCamera();
    dirty = true;
  };
  layout();
  const ro = new ResizeObserver(layout);
  ro.observe(canvas);

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const onMove = (e) => {
    aim.yaw = home.yaw + (e.clientX / innerWidth - 0.5) * 0.16;
    aim.pitch = home.pitch - (e.clientY / innerHeight - 0.5) * 0.06;
  };
  if (!still) addEventListener("pointermove", onMove, { passive: true });

  // pointing at the cat: only over the bare desktop (not windows, icons, panels)
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const overCat = (e) => {
    if (e.target.closest?.(".win, .dicon, #panel, .desklet, .ctx, button, a, input, select, textarea")) return false;
    const r = canvas.getBoundingClientRect();
    if (!r.width) return false;
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.intersectObject(cat.group, true).length > 0;
  };
  let hovering = false;
  const onHover = (e) => {
    const h = overCat(e);
    if (h !== hovering) { hovering = h; document.body.style.cursor = h ? "pointer" : ""; }
  };
  const onClick = (e) => { if (overCat(e)) cat.poke(performance.now()); };
  addEventListener("pointermove", onHover, { passive: true });
  addEventListener("click", onClick);

  let raf = 0, ledOn = null, lastCat = 0;
  const t0 = performance.now();
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    if (document.hidden || isCovered()) return;
    const on = still || ((now - t0) / 1000) % 1 < 0.5; // 1 Hz: half a second on, half off
    if (on !== ledOn) { ledOn = on; setLed(on); dirty = true; }
    const dy = aim.yaw - cam.yaw, dp = aim.pitch - cam.pitch;
    if (Math.abs(dy) + Math.abs(dp) > 1e-4) { cam.yaw += dy * 0.06; cam.pitch += dp * 0.06; placeCamera(); dirty = true; }
    // the cat breathes at ~12 fps (cheap), and moves smoothly while its tail swishes
    if (dirty || now - lastCat > 80 || cat.swishing) { if (cat.tick(now, still)) dirty = true; lastCat = now; }
    if (!dirty) return;
    dirty = false;
    outline.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      removeEventListener("pointermove", onMove);
      removeEventListener("pointermove", onHover);
      removeEventListener("click", onClick);
      document.body.style.cursor = "";
      renderer.dispose();
    },
    at(t) { cancelAnimationFrame(raf); setLed(t % 1 < 0.5); outline.render(scene, camera); }, // for testing
  };
}
