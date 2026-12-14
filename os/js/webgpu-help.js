// How to turn on WebGPU in the browser the visitor is using right now.
export function detectBrowser() {
  const ua = navigator.userAgent;
  const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const os = iOS ? "iOS" : android ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "your system";
  let name = "your browser", engine = "other";
  if (iOS) { name = /CriOS/.test(ua) ? "Chrome" : /FxiOS/.test(ua) ? "Firefox" : /EdgiOS/.test(ua) ? "Edge" : "Safari"; engine = "webkit"; }
  else if (/Firefox\//.test(ua)) { name = "Firefox"; engine = "gecko"; }
  else if (/Edg\//.test(ua)) { name = "Edge"; engine = "blink"; }
  else if (/OPR\//.test(ua)) { name = "Opera"; engine = "blink"; }
  else if (/Vivaldi/.test(ua)) { name = "Vivaldi"; engine = "blink"; }
  else if (navigator.brave) { name = "Brave"; engine = "blink"; }
  else if (/Chrome\//.test(ua)) { name = "Chrome"; engine = "blink"; }
  else if (/Safari\//.test(ua)) { name = "Safari"; engine = "webkit"; }
  return { name, os, engine };
}

/** Returns { title, steps: [html…], note } for the current browser. */
export function webgpuHelp() {
  const b = detectBrowser();
  const flags = { Chrome: "chrome://flags", Edge: "edge://flags", Opera: "opera://flags", Brave: "brave://flags", Vivaldi: "vivaldi://flags" }[b.name] || "chrome://flags";
  const gpuPage = flags.replace("flags", "gpu");
  let steps;
  if (b.engine === "webkit" && b.os === "iOS") {
    steps = [
      "Update to <b>iOS 26</b> or later: WebGPU is on by default there, in Safari and in every other iOS browser.",
      "On iOS 18: open <b>Settings → Apps → Safari → Advanced → Feature Flags</b>, turn on <b>WebGPU</b>, then reload this page.",
    ];
  } else if (b.engine === "webkit") {
    steps = [
      "Update to <b>Safari 26</b> (macOS Tahoe 26 or later): WebGPU is on by default.",
      "On Safari 18: <b>Safari → Settings → Advanced</b>, tick <b>Show features for web developers</b>; then <b>Develop → Feature Flags</b>, tick <b>WebGPU</b> and reload.",
    ];
  } else if (b.engine === "gecko") {
    steps = b.os === "Windows" ? [
      "Update Firefox: WebGPU is on by default on Windows since Firefox 141.",
      "If it's still missing: open <code>about:config</code>, set <code>dom.webgpu.enabled</code> to <code>true</code>, restart Firefox.",
    ] : [
      "Open <code>about:config</code> in a new tab and accept the warning.",
      "Set <code>dom.webgpu.enabled</code> to <code>true</code>.",
      b.os === "Linux" || b.os === "Android" ? "Set <code>gfx.webgpu.ignore-blocklist</code> to <code>true</code> (Linux GPUs are still on Firefox's blocklist)." : "If your GPU is blocklisted, also set <code>gfx.webgpu.ignore-blocklist</code> to <code>true</code>.",
      "Restart Firefox and reload this page." + (b.os === "Android" ? " (On Android, about:config only works in Firefox Beta or Nightly.)" : ""),
    ];
  } else if (b.engine === "blink") {
    steps = b.os === "Linux" ? [
      `Open <code>${flags}</code> in a new tab.`,
      "Set <b>Unsafe WebGPU Support</b> (<code>#enable-unsafe-webgpu</code>) to <b>Enabled</b>.",
      "Set <b>Vulkan</b> (<code>#enable-vulkan</code>) to <b>Enabled</b>.",
      `Click <b>Relaunch</b>, then check <code>${gpuPage}</code>: “WebGPU: Hardware accelerated”.`,
    ] : [
      `Update ${b.name}: WebGPU is on by default on ${b.os === "Android" ? "Android 12+ (version 121+)" : "Windows, macOS and ChromeOS (version 113+)"}.`,
      `Make sure hardware acceleration is on: <b>Settings → System → Use graphics acceleration when available</b>.`,
      `If it's still missing, enable <code>${flags}/#enable-unsafe-webgpu</code> and relaunch. <code>${gpuPage}</code> shows why it's off.`,
    ];
  } else {
    steps = ["Use a recent Chrome, Edge, Safari 26 or Firefox: they all support WebGPU (some need it switched on)."];
  }
  return { title: `Turn on WebGPU in ${b.name} on ${b.os}`, steps, browser: b,
    note: "You can check the result at webgpureport.org. Everything else on this desktop works without WebGPU." };
}

export function webgpuHelpHtml() {
  const g = webgpuHelp();
  return `<p><b>${g.title}</b></p><ol>${g.steps.map((s) => `<li>${s}</li>`).join("")}</ol><p>${g.note}</p>`;
}
