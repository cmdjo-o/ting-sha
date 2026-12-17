// Không cần sửa file này, trừ khi muốn đổi cách hoạt động.
const C = CONFIG, $ = id => document.getElementById(id);
const TAU = Math.PI * 2, RAD = Math.PI / 180;
const clamp = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;
const gapOf = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);   // hai hướng cách nhau mấy độ
const FAST = /[?&]fast/.test(location.search) ? 6 : 1;                 // ?fast: chạy nhanh 6 lần để test
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ==================== TRẠNG THÁI ====================
let state = "ready";     // ready: tự lắc, chờ. playing: đang chơi. lost: thoát. found: bị bắt
let heading = 0;         // hướng đang nghe (độ, 0 = đường đầu tiên)
let alien = 180, drift = 0, side = 1, turnAt = 0;
let time = 0;            // đã chơi mấy giây (chỉ chạy khi đã có tiếng)
let endAt = 0;           // cảnh kết bắt đầu lúc nào
let near = 0;            // độ gần, đi chậm: màu nền, máy quay, vòng tròn
let quick = 0;           // độ gần, đi nhanh: chấm nền
let trackLength = 140;
let touched = 0;         // tổng số giây đã bị chạm
let reach = 0;           // tay nó đang thò ra bao xa (0 đến 1)
let hit = false;         // đang bị chạm?
const attacking = () => { const t = time - C.intro; return state === "playing" && C.attacks.some(([a, b]) => t >= a && t < b); };

// 0 = alien sau lưng, 1 = ngay trước mặt
const closeness = () => (1 + Math.cos((alien - heading) * RAD)) / 2;
// Alien tiến lại dần theo track: đầu track còn xa, 2/3 track thì tới nơi
const arrived = () => state === "playing" ? smooth(0, 4, time - C.intro) * mix(.5, 1, smooth(0, trackLength * .65, time - C.intro)) : 0;

// Mỗi đường đang được nghe bao nhiêu: hướng thẳng = 1, ở giữa hai đường thì mỗi bên 0.7
const weight = i => { const d = gapOf(i * 60, heading); return d < 60 ? Math.cos(d * 1.5 * RAD) : 0; };
function place() {
  const on = C.roads.map((_, i) => i).sort((a, b) => weight(b) - weight(a)).slice(0, 2);
  return weight(on[1]) > .38 ? on.sort((a, b) => (b - a + 6) % 6 - (a - b + 6) % 6) : [on[0]];
}

// ==================== SOUND ====================
let ctx, A;
const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };

async function load(url) {                       // thử cả .wav lẫn .mp3; không có thì trả về null
  const other = url.endsWith(".wav") ? url.replace(/\.wav$/, ".mp3") : url.replace(/\.\w+$/, ".wav");
  for (const u of [url, other]) {
    try {
      const r = await fetch(u);
      if (r.ok) return await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await r.arrayBuffer());
    } catch (e) { console.warn("Không đọc được:", u, e.message || e); }
  }
  console.warn("Chưa có sound, dùng tiếng tạm:", url);
  return null;
}
function fakeRoad(road) {
  const sr = 44100, n = sr * 8, b = new AudioBuffer({ length: n, sampleRate: sr, numberOfChannels: 1 }), d = b.getChannelData(0);
  const f = [55, 82, 110, 65, 147, 98][road]; let low = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr; low += ((Math.random() * 2 - 1) - low) * .03;
    d[i] = low * 1.3 + (.09 + .05 * Math.sin(TAU * t / 8 * (road + 2) * 2)) * (Math.sin(TAU * f * t) + .5 * Math.sin(TAU * f * 2 * t));
  }
  return b;
}
function fakeAlien() {                           // 2 phút 18, to dần
  const sr = 22050, n = sr * 138, b = new AudioBuffer({ length: n, sampleRate: sr, numberOfChannels: 1 }), d = b.getChannelData(0);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr; ph += (90 + 40 * Math.sin(t * .9) + 25 * Math.sin(t * 5.3)) / sr;
    d[i] = (.3 * (2 * (ph % 1) - 1) * (.55 + .45 * Math.sin(TAU * 70 * t)) + .14 * Math.sin(TAU * ph * 5.03)) * (.25 + .75 * Math.sin(t * 1.6) ** 2) * (.5 + .5 * t / 138);
  }
  return b;
}
// Tải ngay khi mở trang, để lúc bấm là có tiếng liền
const roadFiles = C.roadSounds.map((u, i) => load(u).then(b => b || fakeRoad(i)));
let track = null, peak = 0;
const alienFile = load(C.alienSound).then(b => {
  track = b || fakeAlien(); trackLength = track.duration;
  // Tìm đoạn 4 giây to nhất, để phát lại lúc bị bắt
  const d = track.getChannelData(0), hop = Math.floor(track.sampleRate / 2), e = [];
  for (let i = 0; i + hop < d.length; i += hop) { let s = 0; for (let j = 0; j < hop; j += 16) s += d[i + j] ** 2; e.push(s); }
  let best = -1;
  for (let i = 0; i + 8 <= e.length; i++) { const s = e.slice(i, i + 8).reduce((x, y) => x + y); if (s > best) { best = s; peak = i / 2; } }
});

function startAudio() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createDynamicsCompressor(); master.connect(ctx.destination);
  const roads = C.roads.map((_, i) => {
    const g = gain(0), meter = ctx.createAnalyser(); meter.fftSize = 1024;
    roadFiles[i].then(buffer => {
      const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true;
      s.connect(g); s.connect(meter); s.start();
    });
    g.connect(master);
    return { g, meter };
  });
  const tone = ctx.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = C.texture[0];
  const pan = ctx.createStereoPanner(), level = gain(0), meter = ctx.createAnalyser(); meter.fftSize = 1024;
  tone.connect(level).connect(pan).connect(master); tone.connect(meter);
  // Nghe riêng hai lớp của track, không phụ thuộc hướng xoay: tiếng trầm và tiếng lạo xạo
  const raw = gain(1), band = (type, f) => { const b = ctx.createBiquadFilter(), m = ctx.createAnalyser(); b.type = type; b.frequency.value = f; m.fftSize = 1024; raw.connect(b).connect(m); return m; };
  const low = band("lowpass", 160), high = band("highpass", 4000);
  A = { raw, low, high, master, roads, tone, pan, level, meter, src: null, buf: new Float32Array(1024) };
}
function playTrack(from, length) {               // phát track alien từ giây thứ from
  stopTrack();
  const s = ctx.createBufferSource(); s.buffer = track; s.playbackRate.value = length ? 1 : FAST;
  s.connect(A.tone); s.connect(A.raw); length ? s.start(0, from, length) : s.start(0, from); A.src = s;
}
function stopTrack() { if (A && A.src) { try { A.src.stop(); } catch {} A.src = null; } }
const loud = meter => { meter.getFloatTimeDomainData(A.buf); let s = 0; for (const v of A.buf) s += v * v; return Math.min(1, Math.sqrt(s / A.buf.length) * 3.2); };

let bass = 0, crack = 0, lowTop = .02, highTop = .003;
const power = m => { m.getFloatTimeDomainData(A.buf); let s = 0; for (const v of A.buf) s += v * v; return Math.sqrt(s / A.buf.length); };
function listen(dt) {                            // bass và crack: 0 đến 1, tự chỉnh theo độ to của file
  if (!A || !A.src || muted()) { bass *= .9; crack *= .8; return; }
  const l = power(A.low), h = power(A.high);
  lowTop = Math.max(l, lowTop * (1 - dt * .02), .02); highTop = Math.max(h, highTop * (1 - dt * .05), .003);
  const b = Math.min(1, l / lowTop), c = Math.min(1, h / highTop);
  bass += (b - bass) * Math.min(1, dt * 14); crack += (c - crack) * Math.min(1, dt * (c > crack ? 60 : 12));   // lên tức thì, xuống từ từ
}

function updateAudio(now) {
  const t = ctx.currentTime, set = (p, v, k = .15) => p.setTargetAtTime(v, t, k), c = closeness(), here = arrived();
  const since = (now - endAt) / 1000;
  let road = C.roadVolume, al = 0;
  if (state === "playing") {
    // Alien luôn nghe được, hướng chỉ làm nó to hay nhỏ. Đường nhỏ dần theo đồ vật bị lấy mất
    road *= mix(1, mix(.75, .4, c), smooth(0, 6, time - C.intro));
    al = mix(C.alienQuiet, 1, smooth(.05, .95, c)) * smooth(0, 3, time - C.intro);
  }
  if (state === "found") { road = 0; al = since > .7 && since < 4.7 ? 1 : 0; }
  if (state === "lost") road *= smooth(2, 5, since);
  A.roads.forEach((r, i) => set(r.g.gain, weight(i) * road * roadLeft(i), .5));
  set(A.level.gain, al * C.alienVolume, state === "found" ? .03 : .2);
  const k = state === "found" ? 1 : mix(.25, 1, c) * mix(.6, 1, here);
  set(A.tone.frequency, C.texture[0] * (C.texture[1] / C.texture[0]) ** k);
  set(A.pan.pan, state === "found" ? 0 : Math.sin((alien - heading) * RAD) * .85);
}

// Trình duyệt chỉ cho phát tiếng sau khi người ta bấm hoặc nhấn phím
function unlock() {
  try { if (!A) startAudio(); if (ctx.state !== "running") ctx.resume(); } catch (e) { console.error(e); }
}
for (const e of ["pointerdown", "pointerup", "keydown"]) addEventListener(e, unlock, true);
const muted = () => !ctx || ctx.state !== "running";

// ==================== CẢNH 3D ====================
const view = $("view"), renderer = new THREE.WebGLRenderer({ canvas: view, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, .1, 100);
const sky = new THREE.HemisphereLight(0xffffff, 0xbbbbbb, 2.2), sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(2, 5, 3); scene.add(sky, sun);
const wheel = new THREE.Group(); scene.add(wheel);            // mọi thứ xoay nằm trong đây
let W = 0, H = 0, hole = .55, tall = .25;                     // wheel luôn được đưa về bán kính 1
const things = [];                                            // đồ vật: { node, angle, road, base, jump }
const rest = [];                                              // phần wheel không bị lấy
const mats = [];                                              // để làm tối lúc alien gần

// Đồ vật bị lấy mất thì tan thành hạt, không mờ đi như kính
const sectors = new Float32Array(24).fill(1), unturn = { value: new THREE.Matrix4() };
const sectorKeep = i => ({ get value() { return sectors[i]; }, set value(v) { sectors[i] = v; } });
const parts = [];                                             // mọi thứ có thể bị lấy: đồ vật rời, hoặc 24 múi
const paper = { value: new THREE.Color(1, 1, 1) }, facing = { value: 0 }, fadeBy = { value: 0 };
function dissolving(m, keep, pale) {
  m.alphaHash = true;
  m.onBeforeCompile = s => {
    s.uniforms.uPaper = paper; s.uniforms.uPale = pale || fadeBy; s.uniforms.uFacing = facing;
    s.fragmentShader = "uniform vec3 uPaper; uniform float uPale, uFacing;\n" + s.fragmentShader.replace("#include <opaque_fragment>", (keep
      ? "outgoingLight = mix(outgoingLight, uPaper, uPale);"
      : "float apart = abs(mod(atan(vFlat.x, -vFlat.z) - uFacing + 9.42477796, 6.2831853) - 3.14159265); outgoingLight = mix(outgoingLight, uPaper, uPale * smoothstep(.35, .75, apart));") + "\n#include <opaque_fragment>");
    if (keep) { s.uniforms.uKeep = keep; s.fragmentShader = "uniform float uKeep;\n" + s.fragmentShader.replace("#include <alphahash_fragment>", "diffuseColor.a *= uKeep;\n#include <alphahash_fragment>"); return; }
    s.uniforms.uSectors = { value: sectors }; s.uniforms.uUnturn = unturn;
    s.vertexShader = "uniform mat4 uUnturn; varying vec3 vFlat;\n" + s.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvFlat = (uUnturn * modelMatrix * vec4(transformed, 1.)).xyz;");
    s.fragmentShader = "uniform float uSectors[24]; varying vec3 vFlat;\n" + s.fragmentShader.replace("#include <alphahash_fragment>", `
      float part = mod(atan(vFlat.x, -vFlat.z) / 6.2831853 * 24. + 24., 24.), kept = 0.;
      for (int i = 0; i < 24; i++) { float d = abs(part - float(i)); kept += uSectors[i] * max(0., 1. - min(d, 24. - d)); }
      diffuseColor.a *= kept;
      #include <alphahash_fragment>`);
  };
  m.customProgramCacheKey = () => keep ? "one" : "sectors";
  mats.push({ m, color: m.color ? m.color.clone() : null });
  return m;
}
// Một đường còn lại bao nhiêu đồ vật (0 đến 1): mất đồ thì mất luôn tiếng
const roadLeft = i => { const p = parts.filter(o => o.road === i); return p.length ? p.reduce((s, o) => s + o.keep.value, 0) / p.length : 1; };
// Theo track thì lúc này phải mất bao nhiêu phần
function share(t) {
  const k = C.taken; if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t < k[i][0]) return mix(k[i - 1][1], k[i][1], (t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]));
  return k[k.length - 1][1];
}
function takeThings(now, dt) {
  if (state === "playing") {                     // alien lấy món gần nó nhất
    const goal = time > C.intro ? Math.min(parts.length, Math.round((share(time - C.intro) * .5 + touched / C.patience * .5) * parts.length)) : 0;
    while (parts.filter(o => o.taken).length < goal) {
      const next = parts.filter(o => !o.taken).sort((a, b) => gapOf(a.angle, alien) - gapOf(b.angle, alien))[0];
      next.taken = true; crumble(next);
    }
  } else if (state === "ready" || state === "lost" && now - endAt > 2500) for (const o of parts) o.taken = false;   // thoát: mảnh bay về, đồ vật lành lại
  const back = state === "ready" ? 1 : 3;
  shed(dt);
  for (const o of parts) if (!o.taken || !o.queue) o.keep.value = clamp(o.keep.value + (o.taken ? -dt * FAST / C.dissolve : dt / back));
}

// ---------- Mảnh vỡ: lấy mẫu ngay trên bề mặt đồ vật, đúng màu ảnh ----------
let takeOrder = 0, crumbs = null, crumbClock = 0, arrivedCount = 0;
function pixelsOf(m) {                           // đọc màu từ ảnh của vật liệu
  const c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true });
  const base = m.color ? m.color.clone().convertLinearToSRGB() : new THREE.Color(1, 1, 1);
  if (!m.map || !m.map.image) return () => [base.r, base.g, base.b, 1];
  const im = m.map.image, k = Math.min(1, 512 / Math.max(im.width, im.height)); c.width = Math.max(1, im.width * k); c.height = Math.max(1, im.height * k);
  x.drawImage(im, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height).data, flip = m.map.flipY;
  return (u, v) => { u -= Math.floor(u); v -= Math.floor(v); if (flip) v = 1 - v; const q = (Math.min(c.height - 1, Math.floor(v * c.height)) * c.width + Math.min(c.width - 1, Math.floor(u * c.width))) * 4; return [d[q] / 255 * base.r, d[q + 1] / 255 * base.g, d[q + 2] / 255 * base.b, d[q + 3] / 255]; };
}
function shatter(meshes) {
  wheel.updateMatrixWorld(true);
  const tris = []; let total = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const m of meshes) {
    const geo = m.geometry, p = geo.attributes.position, ix = geo.index, n = (ix ? ix.count : p.count) / 3, step = Math.max(1, Math.ceil(n / 20000));
    const mat = Array.isArray(m.material) ? m.material[0] : m.material, read = pixelsOf(mat), owner = things.find(o => { let x = m; while (x) { if (x === o.node) return true; x = x.parent; } });
    for (let t = 0; t < n; t += step) {
      const I = [0, 1, 2].map(k => ix ? ix.getX(t * 3 + k) : t * 3 + k);
      a.fromBufferAttribute(p, I[0]).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(p, I[1]).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(p, I[2]).applyMatrix4(m.matrixWorld);
      const area = b.clone().sub(a).cross(c.clone().sub(a)).length() * step; if (!(area > 0)) continue;
      total += area; tris.push({ at: total, A: a.clone(), B: b.clone(), C: c.clone(), I, uv: geo.attributes.uv, read, owner });
    }
  }
  const N = C.pieces, M = N, start = new Float32Array(M * 3), end = new Float32Array(M * 3), col = new Float32Array(M * 3), born = new Float32Array(M).fill(1e9), rnd = new Float32Array(M);
  let n = 0;
  for (let tries = 0; n < N && tries < N * 8 && tris.length; tries++) {
    const r = Math.random() * total; let lo = 0, hi = tris.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; tris[m].at < r ? lo = m + 1 : hi = m; }
    const T = tris[lo]; let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v;
    const rgb = T.uv ? T.read(T.uv.getX(T.I[0]) * w + T.uv.getX(T.I[1]) * u + T.uv.getX(T.I[2]) * v, T.uv.getY(T.I[0]) * w + T.uv.getY(T.I[1]) * u + T.uv.getY(T.I[2]) * v) : T.read(0, 0);
    if (rgb[3] < .5) continue;
    const x = T.A.x * w + T.B.x * u + T.C.x * v, y = T.A.y * w + T.B.y * u + T.C.y * v, z = T.A.z * w + T.B.z * u + T.C.z * v;
    let part = T.owner;
    if (!part) { const ang = Math.atan2(x, -z) / RAD; part = parts.reduce((best, o) => !best || gapOf(o.angle, ang) < gapOf(best.angle, ang) ? o : best, null); }
    if (!part) continue;
    start.set([x, y, z], n * 3); col.set(rgb.slice(0, 3), n * 3); rnd[n] = Math.random(); (part.bits = part.bits || []).push(n); n++;
  }
  const geo = new THREE.BufferGeometry(), at = (k, arr, s) => geo.setAttribute(k, new THREE.BufferAttribute(arr, s));
  at("position", start, 3); at("aEnd", end, 3); at("aCol", col, 3); at("aBorn", born, 1); at("aRnd", rnd, 1); geo.setDrawRange(0, n);
  crumbs = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { uNow: { value: 0 }, uFly: { value: C.fly }, uBack: { value: 0 }, uGrow: { value: 1 }, uPx: { value: 1 }, uDim: { value: 1 }, uCrack: { value: 0 } },
    vertexShader: `
      attribute vec3 aEnd, aCol; attribute float aBorn, aRnd; varying vec3 vCol; varying float vShow;
      uniform float uNow, uFly, uBack, uGrow, uPx, uCrack;
      void main() {
        float u = clamp((uNow - aBorn) / (uFly * (.7 + aRnd * .6)), 0., 1.), e = u * u * (3. - 2. * u);
        float r1 = fract(aRnd * 37.7), r2 = fract(aRnd * 91.3), hump = sin(u * 3.14159);
        vec3 home = aEnd * uGrow;
        // tiếng lạo xạo: vài mảnh bất kỳ bật ra khỏi thân, mỗi tiếng một nhóm khác
        float kick = fract(sin(aRnd * 91.7 + floor(uNow * 14.) * 7.13) * 43758.5); kick = pow(kick, 5.) * uCrack;
        home += normalize(aEnd + .0001) * kick * .2;
        // rơi rụng ra trước, rồi mới bị hút vào
        vec3 loose = position + vec3(r1 - .5, r2 * .9, aRnd - .5) * .3 * smoothstep(0., .35, u);
        vec3 p = mix(loose, home, e * e);
        float turn = hump * (.5 + r2 * 1.1), c = cos(turn), s = sin(turn); p.xz = mat2(c, -s, s, c) * p.xz;
        p += vec3(r1 - .5, 0., r2 - .5) * hump * uCrack * .14;
        float back = smoothstep(r1 * .4, .6 + r1 * .4, uBack); p = mix(p, position, back);
        vShow = step(aBorn, uNow) * (1. - smoothstep(.9, 1., uBack)) * (u >= 1. && uBack <= 0. ? 0. : 1.);
        vCol = aCol;
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        gl_PointSize = vShow > 0. ? max(1., (.0026 + .011 * r2 * r2 * r2 * (1. - .6 * e)) * (1. + kick * 1.2) * uPx / -mv.z) : 0.;
      }`,
    fragmentShader: `varying vec3 vCol; varying float vShow; uniform float uDim; void main() { if (vShow <= .01 || length(gl_PointCoord - .5) > .5) discard; gl_FragColor = vec4(vCol * uDim, 1.); }`,
  }));
  crumbs.frustumCulled = false; wheel.add(crumbs);
}
function crumble(part) {                         // một món bắt đầu vỡ: từng mảnh rời ra lúc khác nhau
  part.order = ++takeOrder;
  if (!crumbs || !part.bits) return;
  const end = crumbs.geometry.attributes.aEnd, v = new THREE.Vector3();
  for (const i of part.bits) { dustOn(part.road, v); end.setXYZ(i, v.x, v.y, v.z); crumbs.geometry.attributes.aBorn.setX(i, 1e9); }
  part.queue = part.bits.slice().sort(() => Math.random() - .5); part.sent = 0;      // chờ tiếng lạo xạo mới rời ra
  arrivedCount += part.bits.length; end.needsUpdate = crumbs.geometry.attributes.aBorn.needsUpdate = true;
}
function shed(dt) {                              // mỗi tiếng lạo xạo làm rơi một nắm mảnh; im thì chỉ rơi lác đác
  if (!crumbs) return; const born = crumbs.geometry.attributes.aBorn; let any = false;
  for (const o of parts) {
    if (!o.taken || !o.queue || o.sent >= o.queue.length) continue;
    const from = Math.floor(o.sent); o.sent = Math.min(o.queue.length, o.sent + o.queue.length / C.dissolve * (.4 + 2.4 * crack * crack * Math.min(1.5, C.crackle)) * dt * FAST);
    for (let n = from; n < Math.floor(o.sent); n++) { born.setX(o.queue[n], crumbClock + Math.random() * .12); any = true; }
    o.keep.value = 1 - o.sent / o.queue.length;
  }
  if (any) born.needsUpdate = true;
}
function clearCrumbs() { arrivedCount = 0; for (const o of parts) o.got = 0; if (crumbs) { crumbs.geometry.attributes.aBorn.array.fill(1e9); crumbs.geometry.attributes.aBorn.needsUpdate = true; } }
function drawCrumbs(now, dt, loudness, dark) {
  if (!crumbs) return;
  const u = crumbs.material.uniforms, since = (now - endAt) / 1000; if (state !== "found" || since > .7) crumbClock += dt * (state === "playing" ? FAST : 1);
  u.uNow.value = crumbClock; u.uCrack.value = calm ? 0 : crack * C.crackle; u.uPx.value = H * renderer.getPixelRatio() / Math.tan(camera.fov * RAD / 2) / 2; u.uDim.value = mix(1, .8, dark);
  u.uBack.value = state === "lost" ? clamp(since / 5.5) : 0;
  u.uGrow.value = state === "found" ? 1 + 7 * smooth(1.2, 4.9, since) ** 2 : 1;          // thua: sáu vòng nuốt cả màn hình
  drawCircles(dt, dark, u.uGrow.value, state === "found" ? loudness : bass * bass * C.bass);
}

function useModel(root) {
  const inner = new THREE.Group(), holder = new THREE.Group();
  inner.add(root); holder.add(inner); wheel.add(holder);
  const measure = () => { holder.updateMatrixWorld(true); return new THREE.Box3().setFromObject(inner); };
  wheel.rotation.set(0, 0, 0); wheel.updateMatrixWorld(true);
  let size = measure().getSize(new THREE.Vector3());
  // Đặt wheel nằm xuống: chiều mỏng nhất là chiều cao
  if (C.modelTilt) inner.rotation.x = C.modelTilt * RAD;
  else if (size.z < size.y * .8 && size.z <= size.x) inner.rotation.x = -Math.PI / 2;
  else if (size.x < size.y * .8 && size.x < size.z) inner.rotation.z = Math.PI / 2;
  if (C.modelFlip) holder.rotation.x = Math.PI;
  let box = measure(); size = box.getSize(new THREE.Vector3());
  const scale = 2 / Math.max(size.x, size.z); holder.scale.setScalar(scale);
  box = measure(); const mid = box.getCenter(new THREE.Vector3());
  holder.position.set(-mid.x, -box.min.y, -mid.z);
  const spinner = new THREE.Group(); wheel.add(spinner); spinner.add(holder); spinner.rotation.y = -C.modelTurn * RAD;
  wheel.updateMatrixWorld(true);
  tall = (box.max.y - box.min.y);

  const meshes = []; root.traverse(o => { if (o.isMesh) meshes.push(o); });
  const seen = new Map(), v = new THREE.Vector3(), radii = [];
  for (const m of meshes) {
    const list = (Array.isArray(m.material) ? m.material : [m.material]).map(old => {
      if (!seen.has(old)) {                      // ảnh collage: giữ đúng màu ảnh, không bị đèn làm xám
        const n = old.map ? new THREE.MeshBasicMaterial({ map: old.map, color: old.color, alphaMap: old.alphaMap }) : old.clone();
        n.side = THREE.DoubleSide; n.transparent = false; n.alphaTest = old.map ? .5 : 0;
        seen.set(old, n);
      }
      return seen.get(old);
    });
    m.material = Array.isArray(m.material) ? list : list[0];
    const p = m.geometry.attributes.position, step = Math.max(1, Math.floor(p.count / 400));
    for (let i = 0; i < p.count; i += step) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); radii.push(Math.hypot(v.x, v.z)); }
  }
  radii.sort((a, b) => a - b);
  hole = Math.min(.8, Math.max(.3, radii[Math.floor(radii.length * .03)] || .5));   // lỗ ở giữa rộng bao nhiêu

  // Đồ vật nào tách riêng thì cho tâm riêng, để nó nhảy và phập phồng tại chỗ
  for (const m of meshes) {
    const b = new THREE.Box3().setFromObject(m), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    if (Math.max(s.x, s.z) > 1.3 || Math.hypot(c.x, c.z) < .2) continue;            // to bằng cả vòng, hoặc nằm giữa: để yên
    const node = new THREE.Group(); node.position.set(c.x, b.min.y, c.z); wheel.add(node); node.updateMatrixWorld(true); node.attach(m);
    const angle = (Math.atan2(c.x, -c.z) / RAD + 360) % 360;
    const keep = { value: 1 }, pale = { value: 0 }, own = x => dissolving(x.clone(), keep, pale);
    m.material = Array.isArray(m.material) ? m.material.map(own) : own(m.material); m.userData.done = true;
    things.push({ node, angle, road: Math.round(angle / 60) % 6, base: b.min.y, jump: 0, keep, pale, focus: 0, taken: false });
  }
  // Phần dính liền một khối: chia 24 múi theo góc, mỗi múi tan riêng
  const whole = meshes.filter(m => !m.userData.done && m.geometry.attributes.position);
  if (whole.length) {
    const cache = new Map(), own = x => { if (!cache.has(x)) cache.set(x, dissolving(x, null)); return cache.get(x); };
    for (const m of whole) m.material = Array.isArray(m.material) ? m.material.map(own) : own(m.material);
    if (things.length >= 6) rest.push(...whole);
    if (things.length < 6) sectors.forEach((_, i) => parts.push({ angle: i * 15, road: Math.round(i * 15 / 60) % 6, keep: sectorKeep(i), taken: false }));
  }
  parts.push(...things);
  shatter(meshes); frameTiles();
  console.log(`Wheel: ${meshes.length} mesh, ${things.length} đồ vật tách riêng, lỗ giữa ${hole.toFixed(2)}`);
}
function fakeWheel() {                           // chưa có file .glb: vòng khối xám tạm
  const g = new THREE.Group();
  for (let i = 0; i < 42; i++) {
    const a = i / 42 * TAU, h = .08 + (i * 7 % 5) * .035, m = new THREE.Mesh(new THREE.BoxGeometry(.13, h, .16), new THREE.MeshStandardMaterial({ color: [0xd92fc4, 0x7ad23a, 0x6a56b8, 0x333333][i % 4] }));
    m.position.set(Math.sin(a) * (.8 + (i % 3) * .05), h / 2, -Math.cos(a) * (.8 + (i % 3) * .05)); m.rotation.y = -a; g.add(m);
  }
  return g;
}
{
  const draco = new THREE.DRACOLoader(); draco.setDecoderPath("vendor/draco/");
  const loader = new THREE.GLTFLoader(); loader.setDRACOLoader(draco); loader.setMeshoptDecoder(THREE.MeshoptDecoder);
  loader.load(C.model, g => useModel(g.scene), undefined, e => { console.warn("Chưa có wheel .glb, dùng wheel tạm:", C.model, e.message || ""); useModel(fakeWheel()); });
}

// ---------- Ngã sáu ở giữa: 6 vòng tròn, mỗi vòng là tiếng của một đường ----------
// Món nào biến mất ở ngoài thì hiện ra trong vòng của đúng đường đó. Chỗ các vòng chồng lên nhau, đồ của sáu đường trộn vào nhau: đó là alien.
// Nó không có tay: tiếng to lên thì vòng nở ra, nở tới ▼ là chạm vào đồ của mình.
let clock = 0;
const TILE = 640, tiles = C.roads.map(() => null), atlas = new THREE.WebGLRenderTarget(TILE * 3, TILE * 2, { type: THREE.HalfFloatType, samples: 4 });
const list = n => Array.from({ length: 6 }, () => new THREE[n]());
const centreU = { uTex: { value: atlas.texture }, uC: { value: list("Vector3") }, uB: { value: list("Vector3") }, uS: { value: list("Vector2") }, uInk: { value: new THREE.Vector3() }, uDark: { value: 0 }, uShake: { value: 0 }, uCrack: { value: 0 }, uClock: { value: 0 }, uSize: { value: 1.3 } };
const circles = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: centreU, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: `uniform float uSize; varying vec2 vP; void main() { vP = position.xy * uSize; gl_Position = projectionMatrix * modelViewMatrix * vec4(vP.x, .02, vP.y, 1.); }`,
  fragmentShader: `
    uniform sampler2D uTex; uniform vec3 uC[6], uB[6], uInk; uniform vec2 uS[6]; uniform float uDark, uShake, uCrack, uClock; varying vec2 vP;
    void main() {
      float px = length(fwidth(vP)) * .7, A = 0., tint = 0., line = 0., pink = 0.; vec3 print = vec3(1.), light = vec3(0.);
      for (int i = 0; i < 6; i++) {
        float f = float(i); vec2 d = vP - uC[i].xy; float th = atan(d.y, d.x);
        // viền là sóng âm: tiếng trầm làm nó uốn, tiếng lạo xạo làm nó răng cưa
        float r = uC[i].z * (1. + uShake * .035 * sin(th * 5. + uClock * 6. + f) * sin(th * 2. - uClock * 3.1) + uCrack * .028 * sin(th * 31. + uClock * 23. + f * 2.) * sin(th * 7. - uClock * 9.));
        float e = r - length(d), in1 = smoothstep(-px, px, e); if (in1 <= 0. && e < -3. * px) continue;
        tint += in1 * mix(.055, .12, uS[i].x);
        float l = (1. - smoothstep(px * mix(.6, 1.1, uS[i].x), px * mix(1.6, 2.2, uS[i].x), abs(e))) * mix(.4, .9, uS[i].x); if (l > line) line = l; pink = max(pink, uS[i].y * max(l, in1 * .16));
        vec2 q = (vP - uB[i].xy) / uB[i].z; if (max(abs(q.x), abs(q.y)) > .995) continue;
        vec4 t = texture2D(uTex, (vec2(mod(f, 3.), floor(f / 3.)) + .5 + .5 * vec2(q.x, -q.y)) / vec2(3., 2.));
        float a = clamp(t.a, 0., 1.) * in1 * smoothstep(.99, .97, length(q)); vec3 c = pow(clamp(t.rgb / max(t.a, .001), 0., 1.), vec3(1. / 2.2));
        print = mix(print, mix(print * c, c, A > 0. ? .4 : 1.), a); light = 1. - (1. - light) * (1. - c * a); A = 1. - (1. - A) * (1. - a);
      }
      vec3 col = mix(max(print - (1. - A), 0.), light, uDark);
      vec3 hot = vec3(.91, .16, .77), ink = mix(uInk, hot, clamp(pink * 3., 0., 1.));
      float u = tint * (1. - A); col += uInk * u; float al = A + u;          // mực rất nhạt ở chỗ vòng còn trống
      float w = max(line, pink * .6 * (1. - A * .6)); col = mix(col, ink, w); al = mix(al, 1., w);
      gl_FragColor = vec4(col, al);
    }`,
}));
circles.frustumCulled = false; circles.renderOrder = 5; scene.add(circles);

function boxOf(part) {                           // món này nằm ở đâu trên vòng collage
  if (part.box || !part.bits) return part.box; const s3 = crumbs.geometry.attributes.position.array, xs = part.bits.map(i => s3[i * 3]).sort((a, b) => a - b), zs = part.bits.map(i => s3[i * 3 + 2]).sort((a, b) => a - b), q = (a, k) => a[Math.floor((a.length - 1) * k)];
  return part.box = [q(xs, .01), q(xs, .99), q(zs, .01), q(zs, .99)];
}
function frameTiles() {                          // mỗi đường: khung hình ôm vừa đồ của đường đó
  C.roads.forEach((_, i) => {
    const b = parts.filter(o => o.road === i).map(boxOf).filter(Boolean); if (!b.length) return;
    const x0 = Math.min(...b.map(o => o[0])), x1 = Math.max(...b.map(o => o[1])), z0 = Math.min(...b.map(o => o[2])), z1 = Math.max(...b.map(o => o[3])), half = Math.max(.05, Math.max(x1 - x0, z1 - z0) * .5 * .84);
    tiles[i] = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, cam: new THREE.OrthographicCamera(-half, half, half, -half, .01, 20), drawn: "" };
  });
}
function drawTile(i) {                           // chụp những món đã mất của đường i
  const t = tiles[i], was = { fade: fadeBy.value, turn: wheel.rotation.y, un: unturn.value.clone(), keep: parts.map(o => o.keep.value), pale: things.map(o => o.pale.value), size: things.map(o => o.node.scale.x), tint: mats.map(o => o.m.color && o.m.color.clone()) };
  fadeBy.value = 0; wheel.rotation.y = 0; unturn.value.identity(); circles.visible = crumbs.visible = false; const named = dial.visible; dial.visible = false; for (const m of rest) m.visible = false;
  parts.forEach(o => { o.keep.value = o.road === i ? o.got || 0 : 0; }); things.forEach(o => { o.pale.value = 0; o.node.scale.setScalar(1); o.node.visible = o.keep.value > .01; }); mats.forEach(o => { if (o.color) o.m.color.copy(o.color); });
  wheel.updateMatrixWorld(true); t.cam.up.set(0, 0, -1); t.cam.position.set(t.x, 8, t.z); t.cam.lookAt(t.x, 0, t.z);
  atlas.viewport.set(i % 3 * TILE, Math.floor(i / 3) * TILE, TILE, TILE); atlas.scissor.copy(atlas.viewport); atlas.scissorTest = true;
  renderer.setRenderTarget(atlas); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, t.cam); renderer.setRenderTarget(null);
  fadeBy.value = was.fade; wheel.rotation.y = was.turn; unturn.value.copy(was.un); circles.visible = crumbs.visible = true; dial.visible = named; for (const m of rest) m.visible = true;
  parts.forEach((o, k) => { o.keep.value = was.keep[k]; }); things.forEach((o, k) => { o.pale.value = was.pale[k]; o.node.visible = true; o.node.scale.setScalar(was.size[k]); }); mats.forEach((o, k) => { if (was.tint[k]) o.m.color.copy(was.tint[k]); });
  wheel.updateMatrixWorld(true);
}
const roseR = () => hole * C.body;
function dustOn(road, v) {                       // một hạt bụi rơi vào đâu đó trong vòng của đường nó
  const a = Math.random() * TAU, k = roseR() * .52 * Math.sqrt(Math.random()), R = roseR() * .408, t = road * 60 * RAD;
  return v.set(Math.sin(t) * R + Math.cos(a) * k, .03, -Math.cos(t) * R + Math.sin(a) * k);
}
let turnTile = 0;
function drawCircles(dt, dark, grow, low) {
  // Đồ hiện ra trong vòng khi bụi của nó bay tới nơi, trễ hơn lúc biến mất ở ngoài
  for (const o of parts) { const goal = o.taken ? 1 - o.keep.value : 0, go = dt * (state === "playing" ? FAST / C.fly : 1 / 2.5); o.got = (o.got || 0) + Math.max(-go, Math.min(go, goal - (o.got || 0))); }
  for (let n = 0; n < 6; n++) {                  // mỗi khung hình chỉ chụp lại một vòng, cho nhẹ
    const i = turnTile = (turnTile + 1) % 6; if (!tiles[i]) continue;
    const now = parts.filter(o => o.road === i).map(o => Math.round(o.got * 24)).join(); if (now !== tiles[i].drawn) { tiles[i].drawn = now; drawTile(i); break; }
  }
  const u = centreU, share = parts.length ? parts.reduce((s, o) => s + (o.got || 0), 0) / parts.length : 0, live = state === "playing" && time > C.intro || state === "found";
  const L = roseR() * (calm ? 1 : 1 + low * .07) * grow;
  C.roads.forEach((_, i) => {
    const r0 = L * mix(.592, .62, share), off0 = L * .408, off = ((alien - i * 60) % 360 + 540) % 360 - 180, w = smooth(95, 25, Math.abs(off)) * reach;
    const a0 = (i * 60 - heading) * RAD, a = a0 + off * w * .8 * RAD, more = Math.max(0, 1.02 - off0 - r0) * w;
    u.uB.value[i].set(Math.sin(a0) * off0, -Math.cos(a0) * off0, r0); u.uC.value[i].set(Math.sin(a) * (off0 + more / 2), -Math.cos(a) * (off0 + more / 2), r0 + more / 2);
    u.uS.value[i].set(Math.max(smooth(.1, .7, weight(i)), w), hit ? w : 0);
  });
  u.uInk.value.set(...(dark > .45 ? [.95, .925, .863] : [.07, .07, .07])); u.uDark.value = smooth(.35, .6, dark); u.uShake.value = calm ? 0 : live ? .35 + low * 1.4 : .25; u.uCrack.value = calm || !live ? 0 : crack * C.crackle; u.uClock.value = clock; u.uSize.value = 1.3 * grow;
}

// ---------- Tên đường: viết cong trên vành la bàn, xoay cùng wheel. Đường đang ở ▼ thì đậm ----------
const DIAL = 1.13, dialU = { uTex: { value: null }, uOn: { value: [0, 0, 0, 0, 0, 0] }, uInk: { value: new THREE.Vector3() }, uShow: { value: 0 } };
const dial = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.ShaderMaterial({ uniforms: dialU, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: "varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(vP.x, .01, vP.y, 1.); }",
  fragmentShader: `uniform sampler2D uTex; uniform float uOn[6], uShow; uniform vec3 uInk; varying vec2 vP;
    void main() {
      if (abs(length(vP) - 1.17) > .13) discard;
      float k = mod(floor(atan(vP.x, -vP.y) / 1.04719755 + .5) + 6., 6.), on = 0.; for (int i = 0; i < 6; i++) if (abs(k - float(i)) < .5) on = uOn[i];
      gl_FragColor = vec4(uInk, texture2D(uTex, vec2(vP.x, -vP.y) / 2.6 + .5).a * mix(.34, 1., on) * uShow);
    }` }));
dial.frustumCulled = false; dial.renderOrder = 4; dial.visible = false; wheel.add(dial);
document.fonts.load('540 40px "Handjet Dots"', C.roads.join("")).catch(() => {}).then(() => {
  const size = Math.min(3072, renderer.capabilities.maxTextureSize), c = document.createElement("canvas"), x = c.getContext("2d"), unit = size / 2.6; c.width = c.height = size;
  x.font = `540 ${.118 * unit}px "Handjet Dots", Arial, sans-serif`; x.textAlign = "center"; x.fillStyle = "#fff"; x.translate(size / 2, size / 2);
  C.roads.forEach((name, i) => {
    const t = [...name.normalize("NFC")], full = x.measureText(t.join("")).width;
    t.forEach((ch, n) => {                       // đặt từng chữ cái theo cung tròn, giữ khoảng cách thật của font
      const at = x.measureText(t.slice(0, n + 1).join("")).width - x.measureText(ch).width / 2 - full / 2;
      x.save(); x.rotate(i * 60 * RAD + at * 1.02 / (DIAL * unit)); x.fillText(ch, 0, -DIAL * unit); x.restore();
    });
  });
  const tex = new THREE.CanvasTexture(c); tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); dialU.uTex.value = tex; dial.visible = true;
});
let dialShow = 1;
function drawDial(dt, dark) {
  dialShow = clamp(dialShow + (state === "found" || document.body.classList.contains("clean") ? -dt : dt) / .6);
  dialU.uShow.value = dialShow; C.roads.forEach((_, i) => { dialU.uOn.value[i] = smooth(.1, .7, weight(i)); }); dialU.uInk.value.set(...(dark > .45 ? [.95, .925, .863] : [.07, .07, .07]));
  const v = new THREE.Vector3(0, 0, -1.235).project(camera); $("mark").style.top = `${((1 - v.y) / 2 * H).toFixed(1)}px`;
}

// ---------- Nền: chính là tiếng alien, chạy từ giữa ra thành từng vòng chấm. Hồng = tiếng trầm, xanh = tiếng lạo xạo. Im thì trống ----------
const gr = $("grain"), gg = gr.getContext("2d"), mask = []; for (let i = 0; i < 65536; i++) mask.push(Math.random());
let grainAt = 0, heard = 0, heardAt = 0;
const PAST = 256, past = new Uint8Array(PAST * 4), pastTex = new THREE.DataTexture(past, PAST, 1); pastTex.wrapS = THREE.RepeatWrapping; pastTex.minFilter = pastTex.magFilter = THREE.LinearFilter; pastTex.needsUpdate = true;
const back = new THREE.Scene(), backU = { uPast: { value: pastTex }, uHead: { value: 0 }, uDark: { value: 0 }, uDir: { value: new THREE.Vector2() }, uCell: { value: .03 }, uFrom: { value: .5 }, uQuick: { value: 0 } };
{ const q = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShaderMaterial({ uniforms: backU, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: "varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(vP.x, 0., vP.y, 1.); }",
  fragmentShader: `
    uniform sampler2D uPast; uniform float uHead, uDark, uCell, uFrom, uQuick; uniform vec2 uDir; varying vec2 vP;
    void main() {
      float ring = floor(length(vP) / uCell) + .5, R = ring * uCell, n = floor(6.2831853 * ring), a = atan(vP.y, vP.x) / 6.2831853 * n + mod(floor(ring), 2.) * .5;
      float id = floor(a) + .5, th = (id - mod(floor(ring), 2.) * .5) / n * 6.2831853; vec2 at = vec2(cos(th), sin(th));
      if (R < uFrom || abs(R - 1.165) < .085) discard;          // chừa trống vành có tên đường
      float rnd = fract(sin(dot(vec2(mod(id, n), ring), vec2(127.1, 311.7))) * 43758.5453);
      vec4 p = texture2D(uPast, vec2((uHead - (R - uFrom) * ${(30 / .55).toFixed(2)} - .5) / ${PAST}., .5));          // xa tâm = lâu hơn
      float toward = .5 + .5 * dot(at, uDir), side = mix(.25, 1., toward * toward) * mix(.35, 1., uQuick);
      float low = p.r * step(.34, rnd), high = p.g * step(rnd, .62), D = max(low, high) * side * mix(.7, 1.15, fract(rnd * 17.3)) * smoothstep(3.6, 1.2, R);
      float r = min(.5, sqrt(D) * .46), aa = fwidth(length(vP)) / uCell, d = length(vP - at * R) / uCell; if (D < .012) discard;
      vec3 c = low >= high ? vec3(.86, .16, .74) : vec3(.42, .78, .16);
      gl_FragColor = vec4(c, (1. - smoothstep(r - aa, r + aa, d)) * mix(.5, .6, uDark));
    }` })); q.frustumCulled = false; back.add(q); }
renderer.autoClear = false;
function drawBack(now, dark) {
  const on = (state === "playing" ? smooth(0, 3, time - C.intro) : state === "found" ? 1 : 0) * (calm ? .5 : 1);
  heard += Math.min(.1, (now - heardAt) / 1000) * 30; heardAt = now;
  for (; backU.uHead.value < Math.floor(heard);) { const k = backU.uHead.value++ % PAST * 4; past[k] = 255 * clamp(bass ** 2 * on * 1.05); past[k + 1] = 255 * clamp(crack ** 1.6 * on); pastTex.needsUpdate = true; }
  const a = (alien - heading) * RAD, u = backU, unit = 2 * Math.tan(camera.fov * RAD / 2) * camera.position.length() / H;       // 1 pixel dài bao nhiêu
  u.uDark.value = dark; u.uQuick.value = quick; u.uDir.value.set(Math.sin(a), -Math.cos(a)); u.uCell.value = Math.max(3, C.dots) * unit; u.uFrom.value = roseR() * 1.06 * (state === "found" ? crumbs.material.uniforms.uGrow.value : 1);
  renderer.setClearColor(0, 0); renderer.clear(); if (C.dots > 0) renderer.render(back, camera);
}
function drawGrain(now, amount) {
  gr.style.opacity = amount; if (amount < .01 || now - grainAt < 80) return; grainAt = now;
  const im = gg.createImageData(gr.width, gr.height), s = Math.floor(Math.random() * 65536);
  for (let i = 0; i < im.data.length; i += 4) { const v = mask[(i / 4 * 7 + s) & 65535]; im.data[i] = im.data[i + 1] = im.data[i + 2] = v > .5 ? 255 : 0; im.data[i + 3] = Math.abs(v - .5) * 170; }
  gg.putImageData(im, 0, 0);
}
function resize() {
  W = innerWidth; H = innerHeight; renderer.setSize(W, H, false); camera.aspect = W / H;
  gr.width = Math.ceil(W / 2); gr.height = Math.ceil(H / 2);
}
addEventListener("resize", resize); resize();

const BG = [[239, 239, 239], [247, 247, 243], [18, 17, 17]];
function draw(now, dt) {
  const black = state === "found" && now - endAt > 4900;
  document.body.classList.toggle("dead", state === "found");
  const some = smooth(.08, .4, near), dark = smooth(.5, .9, near);
  const bg = BG[0].map((v, i) => Math.round(mix(mix(v, BG[1][i], some), BG[2][i], dark))), ink = dark > .45 ? "#f3ecdc" : "#111111";
  document.body.style.background = `rgb(${bg})`; document.body.style.setProperty("--bg", `rgb(${bg})`); document.body.style.color = ink;
  view.style.visibility = black ? "hidden" : ""; if (black) { drawGrain(now, 0); document.body.style.background = "#000"; return; }

  const stopped = state === "found" && now - endAt < 700;    // mọi thứ đứng im 0.7 giây
  if (!stopped) clock += dt * mix(.25, 1.6, near) * (calm ? .2 : 1);
  const alienLoud = A && !stopped ? loud(A.meter) : 0, roadLoud = A ? A.roads.map(r => loud(r.meter)) : [];
  wheel.rotation.y = heading * RAD; wheel.updateMatrixWorld(); unturn.value.makeRotationY(-heading * RAD);
  takeThings(now, dt);

  paper.value.setRGB(bg[0] / 255, bg[1] / 255, bg[2] / 255, THREE.SRGBColorSpace); facing.value = heading * RAD; fadeBy.value = C.focusFade;
  for (const o of things) {
    o.focus += (smooth(42, 16, gapOf(o.angle, heading)) - o.focus) * Math.min(1, dt * 12);   // đang ở ▼ thì nổi lên
    o.pale.value = C.focusFade * (1 - o.focus);
    let up = (roadLoud[o.road] || 0) * weight(o.road) * C.rhythm[0] * 3 * (state === "playing" || state === "ready" ? 1 : 0), big = 0;
    if (o.taken && !calm) { up += Math.random() * .035 * crack * C.crackle; big = -.05 * crack; }     // món đang vỡ giật theo tiếng
    if (hit && gapOf(o.angle, heading) < 40) { up += Math.random() * .03; big = -.06; }     // đồ ở chỗ bị chạm run lên
    o.jump += ((calm ? 0 : up) - o.jump) * Math.min(1, dt * 12); o.big = (o.big || 0) + (big - (o.big || 0)) * Math.min(1, dt * 10);
    o.node.position.y = o.base + o.jump + o.focus * .06; o.node.scale.setScalar((1 + o.big) * mix(1, C.focusSize, o.focus));
  }
  drawCrumbs(now, dt, alienLoud, dark);
  for (const o of mats) if (o.color) o.m.color.copy(o.color).multiplyScalar(mix(1, .5, dark));

  // Máy quay: nhìn thẳng mặt trước wheel, alien gần thì nghiêng đi một chút
  const el = mix(C.cameraHigh, C.cameraLow, smooth(.25, .95, near)) * RAD, vf = Math.tan(camera.fov * RAD / 2), hf = vf * camera.aspect;
  const dist = Math.max(1.06 / hf, 1 / (vf * .735)) + tall * .5;
  camera.up.set(0, 0, -1); camera.position.set(0, Math.sin(el) * dist, Math.cos(el) * dist); camera.lookAt(0, 0, 0);
  if (hit && !calm) { camera.position.x += (Math.random() - .5) * .035; camera.position.z += (Math.random() - .5) * .035; } camera.updateProjectionMatrix();
  camera.updateMatrixWorld(); drawDial(dt, dark); drawBack(now, dark); renderer.render(scene, camera);
  drawGrain(now, mix(C.grain[0], C.grain[1], smooth(.35, 1, near)));
}

// ==================== VÒNG LẶP ====================
let last = performance.now(), words = C.words.start;
function begin() {
  if (state !== "ready") return;
  clearCrumbs(); for (const o of parts) { o.taken = false; o.keep.value = 1; }
  state = "playing"; time = 0; touched = 0; reach = 0; document.body.classList.remove("help"); drift = 0; side = Math.random() < .5 ? -1 : 1; turnAt = 0; words = "";
}
function finish(how, now) {
  state = how; endAt = now; spin = 0; stopTrack(); words = how === "found" ? "" : C.words.lost;
  if (how === "found") setTimeout(() => { if (state === "found") playTrack(peak, 4); }, 700);
}
function reset() { stopTrack(); clearCrumbs(); state = "ready"; time = 0; words = C.words.start; }

function frame(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  if (state === "ready" && !grab && !calm && Math.abs(spin) < 1) turn(Math.cos(now / 1500) * 34 * dt);   // tự lắc: "xoay tôi đi"
  if (state === "playing" && !muted()) {
    const before = time;
    if (time < C.intro || track) time += dt * FAST;               // chưa tải xong track thì chờ
    if (before < C.intro && time >= C.intro) {
      if (track) { alien = heading + side * 130; playTrack(0); } else time = C.intro - .01;
    }
    if (time > C.intro) {
      const t = time - C.intro, p = clamp(t / C.attacks[C.attacks.length - 1][1]), on = attacking();
      const off = ((heading - alien) % 360 + 540) % 360 - 180;                    // mình lệch khỏi nó bao nhiêu độ
      if (Math.abs(off) > 12 && Math.abs(off) < 168) side = Math.sign(off);       // đuổi đường ngắn nhất, không giật qua giật lại
      const way = on ? Math.max(-1, Math.min(1, Math.abs(off) / 12)) * side : -side * C.restSpeed / C.alienSpeed[0];
      drift += (way * mix(C.alienSpeed[0], C.alienSpeed[1], p) - drift) * Math.min(1, dt * 2 * FAST);
      hit = on && reach > .6 && gapOf(alien, heading) < C.touch;
      if (hit) touched += dt * FAST;
      alien += drift * dt * FAST;
      if (t >= trackLength + 1.5) finish(parts.some(o => !o.taken) ? "lost" : "found", now);
    }
  }
  if (state === "found" && now - endAt > 5200) words = C.words.found;
  if (state === "found" && now - endAt > 10000 || state === "lost" && now - endAt > 7000) reset();
  if (!grab && Math.abs(spin) > 1) { turn(spin * dt); spin *= Math.exp(-dt * 3); }

  if (state !== "playing") hit = false;
  const grabbing = attacking() ? mix(.45, 1, smooth(140, 30, gapOf(alien, heading))) : 0;
  reach += (grabbing - reach) * Math.min(1, dt * (grabbing ? 1.6 : 2.5) * Math.sqrt(FAST));
  document.body.classList.toggle("won", state === "lost");
  document.body.classList.toggle("hit", hit); document.body.classList.toggle("on", state !== "ready"); document.body.classList.toggle("seen", state !== "ready" && time > C.intro);
  if (state === "playing") words = hit ? C.words.touch : attacking() && gapOf(alien, heading) < 110 ? C.words.near : "";
  $("left").textContent = state === "playing" && time > C.intro ? `${parts.filter(o => !o.taken).length} ${C.words.left}` : "";
  const goal = state === "playing" ? closeness() * arrived() * (attacking() ? 1 : .55) : state === "found" ? 1 : 0;
  near += (goal - near) * Math.min(1, dt * (state === "found" ? 3 : 2.2 / C.slow * Math.sqrt(FAST)));   // hình đổi chậm, mất vài giây
  quick += ((state === "playing" ? smooth(.06, .9, closeness()) * smooth(0, 3, time - C.intro) : state === "found" ? 1 : 0) - quick) * Math.min(1, dt * 9);
  listen(dt);
  if (A) updateAudio(now);
  draw(now, dt);
  view.setAttribute("aria-valuetext", place().map(i => C.roads[i]).join(" × "));
  const say = [words, muted() ? C.words.sound : ""].filter(Boolean).join("\n");
  if ($("status").textContent !== say) $("status").textContent = say;
  requestAnimationFrame(frame);
}

if (C.title) { document.querySelector("h1").textContent = C.title; document.title = C.title.replace(/\n/g, " "); }
// ==================== BẢNG HƯỚNG DẪN ====================
{
  const q = C.guide, add = (tag, text, to) => { const e = document.createElement(tag); e.textContent = text; to.appendChild(e); return e; };
  if (q) { const box = $("guide"); if (q.title) add("h2", q.title, box); q.lines.forEach(l => add("p", l, box)); } else $("guide").remove();
}

// ==================== XOAY ====================
function turn(deg) { heading += deg; view.setAttribute("aria-valuenow", Math.round(((heading % 360) + 360) % 360)); }
let grab = null, spin = 0;
view.onpointerdown = e => { grab = { x: e.clientX, t: performance.now(), side: e.clientY < H * .5 ? -1 : 1 }; spin = 0; view.setPointerCapture(e.pointerId); begin(); };
view.onpointermove = e => {
  if (!grab) return;
  const now = performance.now(), d = (e.clientX - grab.x) * grab.side * 130 / Math.min(W, H * 1.6);
  turn(d); spin = mix(spin, d / Math.max(.008, (now - grab.t) / 1000), .4); grab.x = e.clientX; grab.t = now;
};
view.onpointerup = view.onpointercancel = () => { if (grab && performance.now() - grab.t > 80) spin = 0; grab = null; };
view.addEventListener("wheel", e => { e.preventDefault(); begin(); turn((e.deltaY + e.deltaX) * .1); }, { passive: false });
addEventListener("keydown", e => {
  if (["ArrowLeft", "ArrowRight", "Enter", " "].includes(e.key)) begin();
  if (e.key === "ArrowLeft") turn(-4);
  if (e.key === "ArrowRight") turn(4);
  if (e.key === "r") reset();
  if (e.key === "g") document.body.classList.toggle("help");
  if (e.key === "h") document.body.classList.toggle("clean");
  if (e.key === "f") document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
});
requestAnimationFrame(frame);
