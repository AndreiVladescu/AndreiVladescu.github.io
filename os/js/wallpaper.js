// Animated wallpaper: a realistic Earth seen from space, with the Moon on its orbit.
// Day map, night lights and Moon: NASA (public domain). Clouds, ocean mask and relief:
// Solar System Scope (CC BY 4.0, based on NASA data). See os/vendor/README.md.
// Pauses when the tab is hidden or a window covers the screen.
const TEX = new URL("../wallpaper/", import.meta.url).href;

const EARTH_TURN = 150; // seconds per Earth rotation
const MOON_ORBIT = 300; // seconds per Moon orbit (tidally locked: one Moon rotation per orbit)

const PERTURB = `
  // shading normal from a tangent-space normal map, without precomputed tangents
  vec3 perturb(vec3 p, vec3 n, vec3 m, vec2 uv) {
    vec3 q0 = dFdx(p), q1 = dFdy(p);
    vec2 s0 = dFdx(uv), s1 = dFdy(uv);
    vec3 q1p = cross(q1, n), q0p = cross(n, q0);
    vec3 T = q1p * s0.x + q0p * s1.x;
    vec3 B = q1p * s0.y + q0p * s1.y;
    float det = max(dot(T, T), dot(B, B));
    float sc = det == 0.0 ? 0.0 : inversesqrt(det);
    return normalize(T * (m.x * sc) + B * (m.y * sc) + n * m.z);
  }`;

export async function startEarth(canvas, { isCovered = () => false } = {}) {
  const THREE = await import("three");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setClearColor(0x000000, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  // far camera + narrow lens: little perspective distortion as the Moon swings by
  const camera = new THREE.PerspectiveCamera(10, 1, 1, 4000);
  camera.position.set(0, 0, 30);

  const loader = new THREE.TextureLoader();
  const load = (f, srgb = true) => new Promise((res, rej) => loader.load(TEX + f, (t) => {
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = THREE.RepeatWrapping;
    res(t);
  }, undefined, rej));
  const [day, night, lightsTex, data, normal, moonTex] = await Promise.all([
    load("earth_day.jpg"), load("earth_night.jpg"), load("earth_lights.jpg"), load("earth_data.jpg", false), load("earth_normal.jpg", false), load("moon.jpg")]);

  // Sun from the left and a little behind: about half the globe is in night, like a photo from orbit.
  const sun = new THREE.Vector3(-1, 0.12, -0.12).normalize();

  // faint stars
  {
    const N = 1400, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(1500);
      v.z = -Math.abs(v.z) - 200;
      pos.set([v.x, v.y, v.z], i * 3);
      const b = 0.12 + Math.random() ** 4 * 0.6, t = Math.random();
      col.set([b * (0.9 + t * 0.1), b * 0.93, b * (1.05 - t * 0.15)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, vertexColors: true, toneMapped: false })));
  }

  const vert = `
    varying vec2 vUv; varying vec3 vN; varying vec3 vP;
    void main() {
      vUv = uv;
      vN = normalize(mat3(modelMatrix) * normal);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vP = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`;

  // ── Earth ──
  const earthU = { day: { value: day }, night: { value: night }, lightsTex: { value: lightsTex }, data: { value: data }, nmap: { value: normal },
    sun: { value: sun }, cloudShift: { value: 0 } };
  const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), new THREE.ShaderMaterial({
    uniforms: earthU, vertexShader: vert,
    fragmentShader: `
      uniform sampler2D day, night, lightsTex, data, nmap; uniform vec3 sun; uniform float cloudShift;
      varying vec2 vUv; varying vec3 vN; varying vec3 vP;
      ${PERTURB}
      void main() {
        vec3 Ng = normalize(vN);
        vec3 V = normalize(cameraPosition - vP);
        float ocean = texture2D(data, vUv).g;
        vec3 m = texture2D(nmap, vUv).xyz * 2.0 - 1.0;
        m.xy *= 1.4 * (1.0 - ocean);
        vec3 N = perturb(vP, Ng, normalize(m), vUv);
        float mu = dot(Ng, sun);                  // geometric sun angle
        float lambert = max(dot(N, sun), 0.0);
        float dayW = smoothstep(-0.08, 0.18, mu); // soft terminator

        vec3 albedo = texture2D(day, vUv).rgb;
        albedo = mix(albedo, albedo * vec3(0.55, 0.75, 1.05), ocean * 0.6); // deeper, bluer oceans
        vec2 cuv = vUv + vec2(cloudShift, 0.0);
        float cloud = smoothstep(0.18, 0.85, texture2D(data, cuv).r);
        float shade = smoothstep(0.18, 0.85, texture2D(data, cuv + vec2(0.0025, -0.0015)).r); // cloud shadow

        vec3 sunC = vec3(1.0, 0.97, 0.92) * 2.3;
        vec3 col = albedo * lambert * sunC * (1.0 - 0.5 * shade);
        // sun glint on water only
        vec3 H = normalize(sun + V);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(Ng, V), 0.0), 5.0);
        float spec = pow(max(dot(Ng, H), 0.0), 220.0) * 1.6 + pow(max(dot(Ng, H), 0.0), 24.0) * 0.05;
        col += vec3(1.0, 0.9, 0.75) * spec * ocean * (1.0 - cloud) * max(mu, 0.0) * (0.4 + fres);
        // clouds
        vec3 cloudC = vec3(1.0) * (max(mu, 0.0) * 2.1 + 0.002);
        col = mix(col, cloudC, cloud * 0.92);
        // night side: city lights (warm, under the clouds) and a faint blue moonlit ground
        vec3 nt = texture2D(night, vUv).rgb;
        vec3 lt = texture2D(lightsTex, vUv).rgb;
        float lights = max(dot(lt, vec3(0.5, 0.4, 0.1)) - 0.025, 0.0);
        vec3 nightC = vec3(1.0, 0.7, 0.36) * pow(lights, 1.15) * 5.0 * (1.0 - 0.7 * cloud)
                    + nt * vec3(0.03, 0.05, 0.11) + cloud * vec3(0.006, 0.010, 0.022);
        col = col * dayW + nightC * (1.0 - smoothstep(-0.15, 0.12, mu));
        // atmosphere: blue haze toward the limb on the day side, a hint of orange at the terminator
        float limb = pow(1.0 - max(dot(Ng, V), 0.0), 2.2);
        float sunlit = smoothstep(-0.2, 0.45, mu);
        col = mix(col, vec3(0.32, 0.56, 1.0) * 1.3 * sunlit, limb * 0.75 * sunlit);
        col += vec3(1.0, 0.45, 0.18) * 0.05 * smoothstep(-0.12, 0.0, mu) * (1.0 - smoothstep(0.0, 0.2, mu)) * limb;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  earth.rotation.z = 0.41; // axial tilt, 23.4°

  // thin glow just outside the limb
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1.05, 96, 64), new THREE.ShaderMaterial({
    uniforms: { sun: { value: sun } }, vertexShader: vert, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    fragmentShader: `
      uniform vec3 sun; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
      void main() {
        vec3 V = normalize(cameraPosition - vP);
        // brightest where the view ray grazes the planet's limb (dot = -0.305 on a 1.05 shell), fading outwards
        float k = pow(clamp(-dot(normalize(vN), V) / 0.305, 0.0, 1.0), 2.5);
        float l = smoothstep(-0.35, 0.5, dot(normalize(vN), sun));
        gl_FragColor = vec4(vec3(0.28, 0.52, 1.0) * k * l * 0.7, 1.0);
      }`,
  }));
  const earthGroup = new THREE.Group();
  earthGroup.add(earth, glow);
  scene.add(earthGroup);

  // ── Moon ──
  const MOON_R = 0.273; // in Earth radii, true to scale
  const moonU = { map: { value: moonTex }, sun: { value: sun }, earthPos: { value: new THREE.Vector3() }, earthR: { value: 1 } };
  const moon = new THREE.Mesh(new THREE.SphereGeometry(MOON_R, 96, 64), new THREE.ShaderMaterial({
    uniforms: moonU, vertexShader: vert,
    fragmentShader: `
      uniform sampler2D map; uniform vec3 sun, earthPos; uniform float earthR;
      varying vec2 vUv; varying vec3 vN; varying vec3 vP;
      void main() {
        vec3 N = normalize(vN);
        vec3 albedo = texture2D(map, vUv).rgb;
        float mu = max(dot(N, sun), 0.0);
        vec3 col = albedo * mu * vec3(1.0, 0.97, 0.92) * 2.4;
        // Earth's shadow (lunar eclipse): the umbra turns the Moon a dim copper
        vec3 oc = vP - earthPos;
        float along = dot(oc, sun);
        float d = length(oc - along * sun);
        float umbra = along < 0.0 ? 1.0 - smoothstep(earthR * 0.72, earthR * 1.08, d) : 0.0;
        col = mix(col, albedo * mu * vec3(0.5, 0.14, 0.05) * 0.5, umbra);
        col += albedo * vec3(0.004, 0.006, 0.01); // earthshine
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  // The orbit plane is tilted toward the viewer, so the Moon passes in front of and behind the Earth.
  const orbit = new THREE.Group();
  orbit.add(moon);
  scene.add(orbit);

  let orbitR = 3, scale = 1;
  const layout = () => {
    const w = canvas.clientWidth || innerWidth, hh = canvas.clientHeight || innerHeight;
    renderer.setSize(w, hh, false);
    camera.aspect = w / hh;
    camera.updateProjectionMatrix();
    const halfH = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z, halfW = halfH * camera.aspect;
    const narrow = w < 760;
    scale = narrow ? halfW * 0.42 : Math.min(halfH * 0.52, halfW * 0.26);
    earthGroup.scale.setScalar(scale);
    earthGroup.position.set(narrow ? 0 : halfW * 0.26, narrow ? -halfH * 0.35 : -halfH * 0.08, 0);
    orbitR = scale * (narrow ? 2.2 : 2.7);
    orbit.position.copy(earthGroup.position);
    orbit.rotation.set(0.16, 0, -0.2); // seen slightly from above, the orbit tilted on screen
    moon.scale.setScalar(scale);
    moonU.earthR.value = scale;
    moonU.earthPos.value.copy(earthGroup.position);
  };
  layout();
  new ResizeObserver(layout).observe(canvas);

  const place = (t) => {
    earth.rotation.y = 2.6 + t * ((2 * Math.PI) / EARTH_TURN);
    earthU.cloudShift.value = -t * 0.00012; // clouds drift slowly against the ground
    const a = 2.3 + t * ((2 * Math.PI) / MOON_ORBIT);
    moon.position.set(Math.cos(a) * orbitR, 0, -Math.sin(a) * orbitR);
    // tidally locked: the near side (texture centre, local +x) always faces the Earth
    moon.rotation.y = Math.atan2(-Math.sin(a), -Math.cos(a));
  };

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // ?wt=<seconds> starts the animation later on (handy for screenshots)
  const t0 = performance.now() - (Number(new URLSearchParams(location.search).get("wt")) || 0) * 1000;
  let last = 0, raf = 0;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    if (document.hidden || isCovered()) return;
    if (now - last < 1000 / 30) return; // 30 fps is plenty for a slow wallpaper
    last = now;
    place((now - t0) / 1000);
    renderer.render(scene, camera);
  };
  if (still) {
    const draw = () => { layout(); place((performance.now() - t0) / 1000); renderer.render(scene, camera); };
    draw();
    new ResizeObserver(draw).observe(canvas);
  } else raf = requestAnimationFrame(frame);
  return {
    stop: () => { cancelAnimationFrame(raf); renderer.dispose(); },
    at: (t) => { cancelAnimationFrame(raf); place(t); renderer.render(scene, camera); }, // for testing
  };
}
