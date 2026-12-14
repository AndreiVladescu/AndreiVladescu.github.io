// Animated wallpaper: the Earth turning slowly with the Moon beside it.
// Textures: NASA Blue Marble, Black Marble (city lights) and the LRO Moon map
// (public domain, via Wikimedia Commons). Pauses when nothing is visible.
const TEX = new URL("../wallpaper/", import.meta.url).href;

export async function startEarth(canvas, { isCovered = () => false } = {}) {
  const THREE = await import("three");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setClearColor(0x05070b, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 2000);
  camera.position.set(0, 0, 10);

  const loader = new THREE.TextureLoader();
  const load = (f) => new Promise((res, rej) => loader.load(TEX + f, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; res(t); }, undefined, rej));
  const [day, night, moonTex] = await Promise.all([load("earth_day.jpg"), load("earth_night.jpg"), load("moon.jpg")]);

  const sunDir = new THREE.Vector3(-1, 0.18, 0.32).normalize();

  // stars
  const N = 2600, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(600 + Math.random() * 300);
    v.z = -Math.abs(v.z) - 50;
    pos.set([v.x, v.y, v.z], i * 3);
    const b = 0.35 + Math.random() ** 3 * 0.65, warm = Math.random();
    col.set([b * (0.85 + warm * 0.15), b * 0.9, b * (1 - warm * 0.15)], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  sg.setAttribute("color", new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9 })));

  // Earth: day/night blend lit by the sun
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.ShaderMaterial({
    uniforms: { day: { value: day }, night: { value: night }, sun: { value: sunDir } },
    vertexShader: `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform sampler2D day; uniform sampler2D night; uniform vec3 sun;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vec3 n = normalize(vN);
        float d = dot(n, sun);
        float lit = smoothstep(-0.12, 0.22, d);
        vec3 dayC = texture2D(day, vUv).rgb * (0.08 + 1.15 * max(d, 0.0));
        vec3 nightC = texture2D(night, vUv).rgb * vec3(1.0, 0.82, 0.55) * 1.6;
        vec3 c = mix(nightC, dayC, lit);
        // a little sun glint on the oceans
        vec3 h = normalize(sun + vV);
        float ocean = 1.0 - smoothstep(0.08, 0.22, dot(texture2D(day, vUv).rgb, vec3(0.33)));
        c += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, h), 0.0), 180.0) * 0.22 * ocean * lit;
        // atmosphere rim
        float rim = pow(1.0 - max(dot(n, vV), 0.0), 3.0);
        c += vec3(0.30, 0.55, 1.0) * rim * (0.08 + 0.92 * smoothstep(-0.3, 0.5, d)) * 0.7;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  earth.rotation.z = 0.41; // axial tilt
  const earthPivot = new THREE.Group();
  earthPivot.add(earth);
  scene.add(earthPivot);

  // soft outer glow
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1.06, 64, 48), new THREE.ShaderMaterial({
    uniforms: { sun: { value: sunDir } }, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vN; varying vec3 vP;
      void main() { vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform vec3 sun; varying vec3 vN; varying vec3 vP;
      void main() {
        vec3 v = normalize(cameraPosition - vP);
        float k = pow(max(0.0, 0.72 - dot(normalize(vN), v)), 2.2);
        float l = 0.25 + 0.75 * smoothstep(-0.4, 0.6, dot(normalize(vN), sun));
        gl_FragColor = vec4(vec3(0.35, 0.6, 1.0) * k * l * 1.5, 1.0);
      }`,
  }));
  earthPivot.add(glow);

  // Moon
  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.27, 64, 48), new THREE.MeshStandardMaterial({ map: moonTex, roughness: 1, metalness: 0 }));
  scene.add(moon);
  const sunLight = new THREE.DirectionalLight(0xffffff, 2.6);
  sunLight.position.copy(sunDir).multiplyScalar(10);
  scene.add(sunLight, new THREE.AmbientLight(0x1a2030, 0.4));

  // layout: Earth to the right, Moon on its left; smaller and centred on phones
  const layout = () => {
    const w = canvas.clientWidth || innerWidth, hh = canvas.clientHeight || innerHeight;
    renderer.setSize(w, hh, false);
    camera.aspect = w / hh;
    camera.updateProjectionMatrix();
    const halfW = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z * camera.aspect;
    const narrow = w < 760;
    const s = narrow ? 1.1 : 1.6;
    earthPivot.scale.setScalar(s);
    earthPivot.position.set(narrow ? 0 : halfW * 0.4, narrow ? -1.6 : -0.6, 0);
    moonBase.set(earthPivot.position.x - s * (narrow ? 1.9 : 2.15), earthPivot.position.y + s * 0.85, 0.6);
    moon.scale.setScalar(s / 1.75 * 1.6);
  };
  const moonBase = new THREE.Vector3();
  layout();
  new ResizeObserver(layout).observe(canvas);

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const t0 = performance.now();
  let last = 0, raf = 0;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    if (document.hidden || isCovered()) return;
    if (now - last < 1000 / 30) return; // 30 fps is plenty for a slow wallpaper
    last = now;
    const t = (now - t0) / 1000;
    earth.rotation.y = 1.9 + t * ((2 * Math.PI) / 240); // one turn every 4 minutes
    const a = t * ((2 * Math.PI) / 900); // the Moon drifts a little
    moon.position.set(moonBase.x + Math.cos(a) * 0.12, moonBase.y + Math.sin(a) * 0.08, moonBase.z);
    moon.rotation.y = 4.4 + t * 0.01;
    renderer.render(scene, camera);
  };
  if (still) {
    earth.rotation.y = 1.9; moon.position.copy(moonBase); moon.rotation.y = 4.4;
    renderer.render(scene, camera);
    new ResizeObserver(() => { moon.position.copy(moonBase); renderer.render(scene, camera); }).observe(canvas);
  } else raf = requestAnimationFrame(frame);
  return { stop: () => { cancelAnimationFrame(raf); renderer.dispose(); } };
}
