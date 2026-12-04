(() => {
  "use strict";
  const cfg = window.BOOTH_CONFIG;
  const $ = (s) => document.querySelector(s);
  const stage = $("#stage"), video = $("#video"), countArt = $("#countArt");

  // Photo slot in each 1200 x 1800 frame = the see-through window of the artwork
  const FRAMES = {
    tennis: { src: "frame-tennis.png", slot: { x: 100, y: 90, w: 996, h: 1160 } },
    bench:  { src: "frame-bench.png",  slot: { x: 0, y: 0, w: 1200, h: 1265 } },
  };

  const store = {
    get(k, d) { try { return localStorage.getItem(k) || d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  };
  let facing = store.get("facing", "user");
  let method = store.get("method", "dialog");

  let screen = "welcome", frameKey = "tennis", photoBlob = null, photoUrl = "";
  let stream = null, idleTimer = 0, run = 0, upload = null;

  const images = {};
  function load(src) {
    return images[src] || (images[src] = new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => { delete images[src]; rej(new Error("Could not load " + src)); };
      i.src = src;
    }));
  }
  ["welcome","rules","pick","countbg","preview2","share2","printing","thanks"].forEach((n) => load(`${n}.jpg`).catch(() => {}));
  ["digit1","digit2","digit3","frame-tennis","frame-bench"].forEach((n) => load(`${n}.png`).catch(() => {}));

  function show(name) {
    screen = name;
    run++; // cancels any countdown in progress
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.dataset.screen === name));
    armIdle();
    if (name !== "camera") $("#cameraMessage").hidden = true;
    if (name === "welcome") { reset(); stopCamera(); }
    if (name === "thanks") stopCamera();
  }

  function armIdle() {
    clearTimeout(idleTimer);
    const secs = cfg.timeouts[screen];
    if (!secs || !$("#operator").hidden) return;
    const next = screen === "share" || screen === "printing" ? "thanks" : "welcome";
    idleTimer = setTimeout(() => show(next), secs * 1000);
  }

  function reset() {
    photoBlob = null; upload = null;
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = "";
    $("#previewPhoto").removeAttribute("src");
    $("#printImg").removeAttribute("src");
    const qr = $("#qr");
    qr.className = "box qr"; qr.textContent = "";
  }

  /* ---------- camera ---------- */
  async function startCamera() {
    const live = stream && stream.getVideoTracks().some((t) => t.readyState === "live" && !t.muted);
    if (!live) {
      stopCamera();
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no-camera-api");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: facing, width: { ideal: 2560 }, height: { ideal: 1920 } },
      });
      video.srcObject = stream;
    }
    video.classList.toggle("mirror", facing === "user");
    await video.play();
    const t0 = Date.now();
    while (!video.videoWidth) {
      if (Date.now() - t0 > 8000) throw new Error("no-frames");
      await wait(100);
    }
  }
  function stopCamera() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null; video.srcObject = null;
  }

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // puts the chosen frame on the countdown screen, with the live camera in its window
  function showFrame() {
    const { src, slot } = FRAMES[frameKey];
    $("#liveFrame").src = src;
    Object.assign($("#liveSlot").style, {
      left: slot.x / 12 + "%", top: slot.y / 18 + "%",
      width: slot.w / 12 + "%", height: slot.h / 18 + "%",
    });
  }

  async function takePhoto() {
    countArt.src = "digit3.png";
    showFrame();
    show("camera");
    const mine = run;
    const stale = () => mine !== run;
    try {
      await startCamera();
      if (stale()) { if (screen === "welcome") stopCamera(); return; }
      clearTimeout(idleTimer);
      await wait(700);
      for (const n of [3, 2, 1]) {
        if (stale()) return;
        countArt.src = `digit${n}.png`;
        await wait(1000);
      }
      if (stale()) return;
      const flash = $("#flash");
      flash.classList.remove("go"); void flash.offsetWidth; flash.classList.add("go");
      const blob = await compose(video, video.videoWidth, video.videoHeight);
      if (stale()) return;
      reset();
      photoBlob = blob;
      photoUrl = URL.createObjectURL(blob);
      $("#previewPhoto").src = photoUrl;
      $("#printImg").src = photoUrl;
      await wait(350);
      if (!stale()) show("preview");
    } catch (err) {
      if (stale()) return;
      console.error(err);
      $("#cameraText").textContent = err.name === "NotAllowedError"
        ? "Please allow camera access to take your picture."
        : "The camera didn't start.";
      $("#cameraMessage").hidden = false;
      armIdle();
    }
  }

  // Builds the 1200 x 1800 print: photo behind, frame artwork on top. The print is not mirrored.
  async function compose(source, sw, sh) {
    const f = FRAMES[frameKey];
    const frame = await load(f.src);
    const c = document.createElement("canvas");
    c.width = 1200; c.height = 1800;
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, 1200, 1800);
    const { x, y, w, h } = f.slot;
    const scale = Math.max(w / sw, h / sh);
    const cw = w / scale, ch = h / scale;
    g.drawImage(source, (sw - cw) / 2, (sh - ch) / 2, cw, ch, x, y, w, h);
    g.drawImage(frame, 0, 0, 1200, 1800);
    return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("capture failed"))), "image/jpeg", 0.94));
  }

  /* ---------- printing ---------- */
  function printNow() {
    const img = $("#printImg");
    if (method === "share" && photoBlob) {
      const file = new File([photoBlob], "oui-cinema.jpg", { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] });
    }
    if (!img.complete) return img.decode().then(() => window.print());
    window.print(); // must run directly from the tap on iPad
    return Promise.resolve();
  }
  function guestPrint() {
    if (!photoBlob) return;
    const job = printNow();
    show("printing");
    // closing the iPad share sheet without printing goes back to the choices
    job?.catch(() => { if (screen === "printing") show("share"); });
  }

  /* ---------- QR download ---------- */
  const qrReady = () => cfg.cloudinaryCloudName && cfg.cloudinaryUploadPreset;
  async function makeQr() {
    const el = $("#qr");
    if (!qrReady()) { el.textContent = "QR downloads are not set up yet"; return; }
    if (upload) return;
    el.className = "box qr"; el.textContent = "Making your code…";
    const mine = (upload = {});
    try {
      const body = new FormData();
      body.append("file", photoBlob, "oui-cinema.jpg");
      body.append("upload_preset", cfg.cloudinaryUploadPreset);
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 20000);
      const r = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cfg.cloudinaryCloudName)}/image/upload`, { method: "POST", body, signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error("upload " + r.status);
      const url = (await r.json()).secure_url;
      if (upload !== mine) return;
      const code = qrcode(0, "M");
      code.addData(url); code.make();
      el.innerHTML = code.createSvgTag({ cellSize: 8, margin: 16, scalable: true });
      el.className = "box qr ready";
    } catch (err) {
      console.error(err);
      if (upload !== mine) return;
      upload = null;
      el.textContent = "No connection. Tap to try again";
    }
  }

  /* ---------- operator panel: hold the top-left corner for 2 seconds ---------- */
  let hold = 0;
  const corner = $("#corner");
  corner.addEventListener("pointerdown", () => { hold = setTimeout(openOperator, 2000); });
  ["pointerup","pointerleave","pointercancel"].forEach((e) => corner.addEventListener(e, () => clearTimeout(hold)));
  function labels() {
    $("#flipBtn").textContent = "Camera: " + (facing === "user" ? "front" : "back");
    $("#methodBtn").textContent = "Printing: " + (method === "dialog" ? "print window" : "share sheet");
    $("#operatorNote").textContent = "QR downloads: " + (qrReady() ? "set up" : "not set up");
  }
  async function openOperator() {
    show("welcome");
    $("#operator").hidden = false;
    clearTimeout(idleTimer);
    labels();
  }

  const actions = {
    start: () => { show("rules"); startCamera().catch(() => {}); }, // asks for camera permission early
    rulesNext: () => show("pick"),
    retake: takePhoto,
    retryCamera: takePhoto,
    home: () => show("welcome"),
    keep: () => { show("share"); if (qrReady()) makeQr(); },
    print: guestPrint,
    qr: makeQr,
    done: () => show("thanks"),
    flip: () => { facing = facing === "user" ? "environment" : "user"; store.set("facing", facing); stopCamera(); labels(); },
    method: () => { method = method === "dialog" ? "share" : "dialog"; store.set("method", method); labels(); },
    testPrint: async () => {
      const c = document.createElement("canvas"); c.width = 1000; c.height = 1300;
      const g = c.getContext("2d"); g.fillStyle = "#8fb9c9"; g.fillRect(0, 0, 1000, 1300);
      photoBlob = await compose(c, 1000, 1300);
      photoUrl = URL.createObjectURL(photoBlob);
      const img = $("#printImg"); img.src = photoUrl; await img.decode();
      $("#operatorNote").textContent = "Test picture ready. Tap Test print again if nothing opened.";
      Promise.resolve(printNow()).catch(() => {});
    },
    closeOperator: () => { $("#operator").hidden = true; show("welcome"); },
  };

  stage.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.frame) { frameKey = b.dataset.frame; takePhoto(); return; }
    actions[b.dataset.action]?.();
    if (screen === "share") armIdle();
  });
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("gesturestart", (e) => e.preventDefault());

  // keep the iPad awake
  const awake = () => navigator.wakeLock?.request("screen").catch(() => {});
  document.addEventListener("click", awake, { once: true });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") awake(); });

  if (new URLSearchParams(location.search).has("debug")) stage.classList.add("debug");
})();
