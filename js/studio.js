import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { makeRoofTexture, makeBrickTexture, makeDentTexture } from './textures.js?v=2';

/* ---------- satellite patch: Plano, TX, Esri World Imagery z19, 6×6 tiles ---------- */
const Z = 19, X0 = 121254, Y0 = 211096, N = 6, TS = 256, PX = N * TS;
const latOfY = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** Z)));
const MPP = 156543.03392 * Math.cos(latOfY(Y0 + N / 2)) / 2 ** Z;   // metres per pixel
const SIZE = PX * MPP;
const pxToWorld = (px, py) => [(px - PX / 2) * MPP, (py - PX / 2) * MPP];
const SAMPLE = [[846, 541], [936, 541], [936, 598], [846, 598]].map(p => pxToWorld(...p));

const M2FT = 3.28084, M2SQFT = 10.7639;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => 1 - Math.pow(1 - t, 3);
const easeBack = t => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

/* ---------- 2D geometry ---------- */
function hull(pts) {
  const p = pts.map(q => q.slice()).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-9) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 1e-9) up.pop(); up.push(q); }
  up.pop(); lo.pop();
  return lo.concat(up);
}
function areaOf(poly) { let s = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; }
function centroid(poly) { let x = 0, z = 0; poly.forEach(p => { x += p[0]; z += p[1]; }); return [x / poly.length, z / poly.length]; }
function clipHalf(poly, A, c) {          // keep A·p + c >= 0
  const out = [], f = p => A[0] * p[0] + A[1] * p[1] + c;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
function dist2seg(p, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz;
  const t = L ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L, 0, 1) : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}

/* Hip roof over a convex footprint: every eave edge is a plane rising inward at the pitch.
   The roof is the lowest of those planes, so each facet is the footprint clipped where its plane is lowest. */
function buildRoof(foot, pitch, wallH, over) {
  const s = pitch / 12, c = centroid(foot), n = foot.length;
  const edges = foot.map((a, i) => {
    const b = foot[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    let nrm = [-t[1], t[0]];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if ((c[0] - mid[0]) * nrm[0] + (c[1] - mid[1]) * nrm[1] < 0) nrm = [-nrm[0], -nrm[1]];
    return { a: [a[0] - nrm[0] * over, a[1] - nrm[1] * over], t, n: nrm, len };
  });
  // offset footprint: intersect consecutive offset lines
  const off = edges.map((e, i) => {
    const p = edges[(i - 1 + n) % n];
    const den = p.t[0] * e.t[1] - p.t[1] * e.t[0];
    if (Math.abs(den) < 1e-9) return e.a.slice();
    const k = ((e.a[0] - p.a[0]) * e.t[1] - (e.a[1] - p.a[1]) * e.t[0]) / den;
    return [p.a[0] + p.t[0] * k, p.a[1] + p.t[1] * k];
  });
  const base = wallH - s * over;
  const d = (e, p) => e.n[0] * (p[0] - e.a[0]) + e.n[1] * (p[1] - e.a[1]);
  const height = p => { let m = Infinity, k = -1; edges.forEach((e, i) => { const v = d(e, p); if (v < m) { m = v; k = i; } }); return { h: base + s * m, i: k, inside: m >= -1e-6 }; };
  const faces = [];
  edges.forEach((e, i) => {
    let poly = off.slice();
    edges.forEach((f, j) => {
      if (j === i) return;
      const A = [f.n[0] - e.n[0], f.n[1] - e.n[1]];
      if (Math.hypot(A[0], A[1]) < 1e-9) return;
      const cc = -(f.n[0] * f.a[0] + f.n[1] * f.a[1]) + (e.n[0] * e.a[0] + e.n[1] * e.a[1]);
      poly = clipHalf(poly, A, cc);
    });
    if (poly.length >= 3 && areaOf(poly) > 1e-3) faces.push({ i, poly });
  });
  const slopeK = Math.sqrt(1 + s * s);
  let area = 0, hips = 0, ridgeTop = base;
  faces.forEach(f => {
    area += areaOf(f.poly) * slopeK;
    const e = edges[f.i];
    f.poly.forEach((p, k) => {
      const q = f.poly[(k + 1) % f.poly.length];
      ridgeTop = Math.max(ridgeTop, base + s * d(e, p));
      if (Math.abs(d(e, p)) < 1e-4 && Math.abs(d(e, q)) < 1e-4) return;   // eave
      const dy = s * (d(e, q) - d(e, p));
      hips += Math.hypot(q[0] - p[0], q[1] - p[1], dy) / 2;
    });
  });
  return { edges, off, faces, base, s, height, area, hips, ridgeTop, eavePerim: off.reduce((a, p, k) => a + Math.hypot(off[(k + 1) % n][0] - p[0], off[(k + 1) % n][1] - p[1]), 0) };
}

/* ---------- thermal palette ---------- */
const IRON = [[0, [11, 6, 48]], [0.2, [74, 15, 138]], [0.4, [179, 32, 122]], [0.6, [240, 80, 42]], [0.8, [253, 178, 44]], [1, [255, 251, 214]]];
export function ironbow(t) {
  t = clamp(t, 0, 1);
  for (let k = 1; k < IRON.length; k++) {
    if (t <= IRON[k][0]) {
      const [t0, c0] = IRON[k - 1], [t1, c1] = IRON[k], f = (t - t0) / (t1 - t0);
      return c0.map((v, j) => Math.round(lerp(v, c1[j], f)));
    }
  }
  return IRON[IRON.length - 1][1];
}
const T_MIN = 70, T_MAX = 180;
const tempToT = F => (F - T_MIN) / (T_MAX - T_MIN);

/* ---------- sun (Plano, July 15) ---------- */
function sunAt(hour) {
  const lat = 33.05 * Math.PI / 180, dec = 21.5 * Math.PI / 180;
  const H = (hour - 13.5) * 15 * Math.PI / 180;           // solar noon ≈ 13:30 CDT
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
  let az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)); // from south, west positive
  // world: -z = north (image up), +x = east
  const dir = new THREE.Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  return { el, dir };
}
export const airTemp = hour => 80 + 21 * Math.max(0, Math.sin((hour - 6) / 20 * Math.PI)) ** 1.3;

/* ======================================================================= */
export function createStudio(root, { onChange, onStatus, onStorm, reduceMotion }) {
  const canvas = root.querySelector('canvas');
  const labels = root.querySelector('.labels');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const SKY = new THREE.Color('#bcd3e6');
  scene.background = SKY.clone();
  scene.fog = new THREE.FogExp2(SKY.clone(), 0.0045);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 2000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.screenSpacePanning = true;
  controls.maxDistance = 220; controls.minDistance = 8;
  controls.enableZoom = false;

  const hemi = new THREE.HemisphereLight('#dfeeff', '#5d5140', 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3dc', 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  /* ground with live Esri tiles */
  const satCanvas = document.createElement('canvas');
  satCanvas.width = satCanvas.height = PX;
  const sctx = satCanvas.getContext('2d');
  sctx.fillStyle = '#6f7a5c'; sctx.fillRect(0, 0, PX, PX);
  const satTex = new THREE.CanvasTexture(satCanvas);
  satTex.colorSpace = THREE.SRGBColorSpace;
  satTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const groundStd = new THREE.MeshStandardMaterial({ map: satTex, roughness: 1, metalness: 0 });
  const groundHeat = new THREE.ShaderMaterial({
    uniforms: { map: { value: satTex }, uHeat: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform sampler2D map; uniform float uHeat; varying vec2 vUv;
      vec3 iron(float t){
        vec3 c0=vec3(11.,6.,48.)/255., c1=vec3(74.,15.,138.)/255., c2=vec3(179.,32.,122.)/255., c3=vec3(240.,80.,42.)/255., c4=vec3(253.,178.,44.)/255., c5=vec3(255.,251.,214.)/255.;
        t=clamp(t,0.,1.);
        if(t<.2) return mix(c0,c1,t/.2); if(t<.4) return mix(c1,c2,(t-.2)/.2); if(t<.6) return mix(c2,c3,(t-.4)/.2); if(t<.8) return mix(c3,c4,(t-.6)/.2); return mix(c4,c5,(t-.8)/.2);
      }
      void main(){
        vec3 c = texture2D(map, vUv).rgb;
        float lum = dot(c, vec3(.299,.587,.114));
        float veg = clamp((c.g - max(c.r, c.b)) * 5.0 + 0.15 * step(0.02, c.g - c.b), 0., 1.);
        float water = clamp((c.b - c.r) * 4.0 - 0.15, 0., 1.);
        float t = 0.16 + pow(1.0 - lum, 1.4) * 0.62 - veg * 0.32 - water * 0.5;
        t = mix(0.08, t, uHeat);
        gl_FragColor = vec4(iron(t), 1.0);
      }`
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), groundStd);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  // a dark apron so the patch edge melts into the fog
  const apron = new THREE.Mesh(new THREE.RingGeometry(SIZE * 0.7, SIZE * 3, 64), new THREE.MeshBasicMaterial({ color: '#56604a' }));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.05;
  scene.add(apron);

  let loaded = 0, failed = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { sctx.drawImage(img, i * TS, j * TS); satTex.needsUpdate = true; done(); };
    img.onerror = () => { failed++; done(); };
    img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${Z}/${Y0 + j}/${X0 + i}`;
  }
  function done() { loaded++; if (loaded === N * N) onStatus(failed > N * N / 2 ? 'noImagery' : 'ready'); }

  /* ---------- trace layer ---------- */
  const trace = { pts: [], closed: false };
  const traceGroup = new THREE.Group(); scene.add(traceGroup);
  const lineMat = new LineMaterial({ color: 0xffd23f, linewidth: 3, depthTest: false, transparent: true });
  const previewMat = new LineMaterial({ color: 0xffd23f, linewidth: 2, dashed: true, dashSize: 0.6, gapSize: 0.4, depthTest: false, transparent: true, opacity: 0.85 });
  let traceLine = null, previewLine = null;
  const dotGeo = new THREE.CircleGeometry(0.42, 24); dotGeo.rotateX(-Math.PI / 2);
  const ringGeo = new THREE.RingGeometry(0.42, 0.62, 24); ringGeo.rotateX(-Math.PI / 2);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, depthTest: false });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x111111, depthTest: false });
  let hoverWorld = null;

  function redrawTrace() {
    traceGroup.clear();
    traceLine = previewLine = null;
    const P = trace.pts;
    P.forEach((p, k) => {
      const r = new THREE.Mesh(ringGeo, ringMat); r.position.set(p[0], 0.2, p[1]); r.renderOrder = 10;
      const d = new THREE.Mesh(dotGeo, k === 0 && !trace.closed ? new THREE.MeshBasicMaterial({ color: 0xff5b1f, depthTest: false }) : dotMat);
      d.position.set(p[0], 0.21, p[1]); d.renderOrder = 11;
      traceGroup.add(r, d);
    });
    if (P.length >= 2) {
      const arr = [];
      P.forEach(p => arr.push(p[0], 0.18, p[1]));
      if (trace.closed) arr.push(P[0][0], 0.18, P[0][1]);
      const g = new LineGeometry(); g.setPositions(arr);
      traceLine = new Line2(g, lineMat); traceLine.renderOrder = 9;
      traceGroup.add(traceLine);
    }
    updatePreview();
  }
  function updatePreview() {
    if (previewLine) { traceGroup.remove(previewLine); previewLine.geometry.dispose(); previewLine = null; }
    if (state.step !== 0 || trace.closed || !trace.pts.length || !hoverWorld) return;
    const a = trace.pts[trace.pts.length - 1];
    const g = new LineGeometry(); g.setPositions([a[0], 0.18, a[1], hoverWorld[0], 0.18, hoverWorld[1]]);
    previewLine = new Line2(g, previewMat); previewLine.computeLineDistances(); previewLine.renderOrder = 9;
    traceGroup.add(previewLine);
  }

  /* edge length labels (HTML) */
  let labelEls = [];
  function syncLabels() {
    const P = trace.pts, segs = [];
    const n = P.length;
    for (let k = 0; k < n - 1 + (trace.closed ? 1 : 0); k++) segs.push([P[k], P[(k + 1) % n]]);
    if (!trace.closed && n && hoverWorld && state.step === 0) segs.push([P[n - 1], hoverWorld, true]);
    while (labelEls.length < segs.length) { const el = document.createElement('span'); labels.appendChild(el); labelEls.push(el); }
    while (labelEls.length > segs.length) labelEls.pop().remove();
    const w = canvas.clientWidth, h = canvas.clientHeight, v = new THREE.Vector3();
    segs.forEach(([a, b, live], k) => {
      const el = labelEls[k];
      const ft = Math.hypot(b[0] - a[0], b[1] - a[1]) * M2FT;
      v.set((a[0] + b[0]) / 2, state.step === 0 ? 0.2 : (house ? house.wallH : 0) + 0.2, (a[1] + b[1]) / 2).project(camera);
      const show = v.z < 1 && ft > 2 && (state.step <= 1);
      el.style.display = show ? '' : 'none';
      if (!show) return;
      el.textContent = `${ft.toFixed(1)} ft`;
      el.className = live ? 'live' : '';
      el.style.transform = `translate(${(v.x + 1) / 2 * w}px, ${(1 - v.y) / 2 * h}px) translate(-50%,-50%)`;
    });
  }

  /* ---------- house ---------- */
  const state = { step: 0, pitch: 6, stories: 1, mat: 0, color: 0, hour: 15, thermal: false, storm: false, sound: true };
  let house = null;          // { group, roofMesh, roof, foot, wallH, ... }
  const texCache = new Map();
  function roofMaterial(mi, ci, clip) {
    const M = window.MATERIALS[mi], C = M.colors[ci], key = M.kind + C.id;
    if (!texCache.has(key)) {
      const t = makeRoofTexture(M.kind, C.hex);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      texCache.set(key, t);
    }
    const tex = texCache.get(key);
    return new THREE.MeshStandardMaterial({
      map: tex, roughness: M.kind === 'metal' ? 0.38 : (M.kind === 'clay' ? 0.75 : 0.88), metalness: M.kind === 'metal' ? 0.65 : 0,
      side: THREE.DoubleSide, clippingPlanes: clip ? [clip] : null, shadowSide: THREE.FrontSide
    });
  }
  const brickTex = makeBrickTexture(); brickTex.colorSpace = THREE.SRGBColorSpace;
  const wallMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.92 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#1a2330', roughness: 0.15, metalness: 0.3, emissive: new THREE.Color('#ffb15c'), emissiveIntensity: 0 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#efece4', roughness: 0.6 });
  const fasciaMat = new THREE.MeshStandardMaterial({ color: '#ece8df', roughness: 0.7 });
  const capMat = new THREE.LineBasicMaterial({ color: '#16181b' });

  function roofGeometry(roof) {
    const pos = [], uv = [];
    const K = Math.sqrt(1 + roof.s * roof.s);
    roof.faces.forEach(f => {
      const e = roof.edges[f.i];
      const vtx = f.poly.map(p => {
        const dd = e.n[0] * (p[0] - e.a[0]) + e.n[1] * (p[1] - e.a[1]);
        return { x: p[0], y: roof.base + roof.s * dd, z: p[1], u: e.t[0] * p[0] + e.t[1] * p[1], v: dd * K };
      });
      for (let k = 1; k < vtx.length - 1; k++) {
        let a = vtx[0], b = vtx[k], c = vtx[k + 1];
        // keep every facet facing up so lighting and the thermal view use the right normal
        const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
        if (ny < 0) { const t = b; b = c; c = t; }
        for (const q of [a, b, c]) { pos.push(q.x, q.y, q.z); uv.push(q.u, q.v); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }
  function capGeometry(roof) {
    const pos = [];
    roof.faces.forEach(f => {
      const e = roof.edges[f.i];
      const H = p => roof.base + roof.s * (e.n[0] * (p[0] - e.a[0]) + e.n[1] * (p[1] - e.a[1]));
      f.poly.forEach((p, k) => {
        const q = f.poly[(k + 1) % f.poly.length];
        if (Math.abs(H(p) - roof.base) < 1e-3 && Math.abs(H(q) - roof.base) < 1e-3) return;
        pos.push(p[0], H(p) + 0.03, p[1], q[0], H(q) + 0.03, q[1]);
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }

  function buildHouse(animate) {
    const old = house;
    if (old) { scene.remove(old.group); disposeGroup(old.group); }
    const foot = hull(trace.pts);
    if (foot.length < 3) { house = null; return; }
    const wallH = state.stories === 2 ? 5.8 : 3.0;
    const roof = buildRoof(foot, state.pitch, wallH, 0.45);
    const group = new THREE.Group();
    const walls = new THREE.Group();
    const c = centroid(foot);
    foot.forEach((a, i) => {
      const b = foot[(i + 1) % foot.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const g = new THREE.PlaneGeometry(L, wallH);
      const uvs = g.attributes.uv; for (let k = 0; k < uvs.count; k++) uvs.setXY(k, uvs.getX(k) * L / 2.4, uvs.getY(k) * wallH / 2.4);
      const m = new THREE.Mesh(g, wallMat);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      m.position.set(mid[0], wallH / 2, mid[1]);
      let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      m.rotation.y = -ang;
      // face outward
      const nrm = new THREE.Vector3(0, 0, 1).applyEuler(m.rotation);
      if ((c[0] - mid[0]) * nrm.x + (c[1] - mid[1]) * nrm.z > 0) m.rotation.y += Math.PI;
      m.castShadow = m.receiveShadow = true;
      walls.add(m);
      // windows
      const out = new THREE.Vector3(0, 0, 1).applyEuler(m.rotation);
      const count = Math.floor((L - 1.6) / 3.2);
      for (let s = 0; s < state.stories; s++) for (let k = 0; k < count; k++) {
        const along = (k + 0.5) / count - 0.5;
        const px = mid[0] + Math.cos(ang) * along * (L - 1.6), pz = mid[1] + Math.sin(ang) * along * (L - 1.6);
        const fr = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.55), frameMat);
        fr.rotation.copy(m.rotation); fr.position.set(px + out.x * 0.02, 1.55 + s * 2.8, pz + out.z * 0.02);
        const gl = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.35), glassMat);
        gl.rotation.copy(m.rotation); gl.position.set(px + out.x * 0.04, 1.55 + s * 2.8, pz + out.z * 0.04);
        walls.add(fr, gl);
      }
    });
    // fascia
    roof.off.forEach((a, i) => {
      const b = roof.off[(i + 1) % roof.off.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(L, 0.24), fasciaMat);
      f.position.set((a[0] + b[0]) / 2, roof.base - 0.1, (a[1] + b[1]) / 2);
      f.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      f.material.side = THREE.DoubleSide;
      walls.add(f);
    });
    const roofGroup = new THREE.Group();
    const rg = roofGeometry(roof);
    const roofMesh = new THREE.Mesh(rg, roofMaterial(state.mat, state.color));
    roofMesh.castShadow = roofMesh.receiveShadow = true;
    const caps = new THREE.LineSegments(capGeometry(roof), capMat);
    roofGroup.add(roofMesh, caps);
    group.add(walls, roofGroup);
    scene.add(group);
    house = { group, walls, roofGroup, roofMesh, roof, foot, wallH, rg };
    fitShadow();
    if (animate && !reduceMotion) {
      walls.scale.y = 0.001; roofGroup.position.y = 9; roofGroup.visible = false;
      tween(900, t => { walls.scale.y = Math.max(0.001, ease(t)); });
      setTimeout(() => { roofGroup.visible = true; tween(800, t => { roofGroup.position.y = 9 * (1 - easeBack(t)); }); }, 650);
    }
    setDents(); // clear dents
    emit();
  }
  function disposeGroup(g) { g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }

  function reroof(animate) {
    if (!house) return;
    const old = house.roofMesh;
    const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), house.roof.base - 0.3);
    const mesh = new THREE.Mesh(house.rg, roofMaterial(state.mat, state.color, animate && !reduceMotion ? clip : null));
    mesh.castShadow = mesh.receiveShadow = true;
    house.roofGroup.add(mesh);
    house.roofMesh = mesh;
    if (animate && !reduceMotion) {
      const from = house.roof.base - 0.3, to = house.roof.ridgeTop + 0.3;
      sweep.visible = true;
      tween(1300, t => {
        clip.constant = lerp(from, to, t);
        sweep.position.y = clip.constant; sweep.material.opacity = Math.sin(t * Math.PI) * 0.9;
      }, () => { house.roofGroup.remove(old); old.material.dispose(); mesh.material.clippingPlanes = null; mesh.material.needsUpdate = true; sweep.visible = false; });
      sweep.scale.setScalar(1);
      const c = centroid(house.foot); sweep.position.x = c[0]; sweep.position.z = c[1];
      const r = Math.max(...house.roof.off.map(p => Math.hypot(p[0] - c[0], p[1] - c[1])));
      sweep.scale.set(r, 1, r);
    } else {
      house.roofGroup.remove(old); old.material.dispose();
    }
    setDents();
    emit();
  }
  // glowing sweep ring that rides the clip plane while the new roof goes on
  const sweep = new THREE.Mesh(new THREE.RingGeometry(0.0, 1.0, 64), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  sweep.rotation.x = -Math.PI / 2; sweep.visible = false;
  const sweepHolder = new THREE.Group(); sweepHolder.add(sweep); scene.add(sweepHolder);
  sweep.geometry = new THREE.RingGeometry(0.96, 1.0, 96);

  function fitShadow() {
    const c = house ? centroid(house.foot) : [0, 0];
    const r = house ? Math.max(...house.roof.off.map(p => Math.hypot(p[0] - c[0], p[1] - c[1]))) + 18 : 40;
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 1; cam.far = 400;
    cam.updateProjectionMatrix();
    sun.target.position.set(c[0], 0, c[1]);
    setSun();
  }

  /* ---------- sun, sky, thermal ---------- */
  const skyDay = new THREE.Color('#bcd3e6'), skyDusk = new THREE.Color('#e9a77a'), skyNight = new THREE.Color('#1b2333'), skyStorm = new THREE.Color('#2a323b');
  let stormMix = 0, flash = 0;
  function setSun() {
    const { el, dir } = sunAt(state.hour);
    const tgt = sun.target.position;
    sun.position.copy(tgt).addScaledVector(dir, 150);
    const day = clamp(Math.sin(el) * 2.2, 0, 1);
    const dusk = clamp(1 - Math.abs(Math.sin(el) - 0.12) * 5, 0, 1) * (el > -0.05 ? 1 : 0);
    const sky = skyNight.clone().lerp(skyDay, day).lerp(skyDusk, dusk * 0.6).lerp(skyStorm, stormMix);
    if (state.thermal) sky.set('#07051a');
    scene.background.copy(sky).lerp(new THREE.Color('#ffffff'), flash * 0.5);
    scene.fog.color.copy(scene.background);
    scene.fog.density = 0.0045 + stormMix * 0.01;
    sun.intensity = (0.15 + 2.7 * day) * (1 - stormMix * 0.85);
    sun.color.set(dusk > 0.3 ? '#ffc58f' : '#fff3dc');
    hemi.intensity = (0.25 + 0.75 * day) * (1 - stormMix * 0.4) + flash * 3;
    glassMat.emissiveIntensity = clamp(1 - day * 1.6, 0, 1) * 0.9 + stormMix * 0.5;
    if (state.thermal) applyThermal();
  }
  function thermalNumbers() {
    const air = airTemp(state.hour);
    const { el, dir } = sunAt(state.hour);
    const sunF = Math.max(0, Math.sin(el)) ** 0.85;
    const C = window.MATERIALS[state.mat].colors[state.color];
    const roofT = air + (1 - C.r) * 80 * sunF;
    let best = null;
    window.MATERIALS.forEach((M, mi) => M.colors.forEach((cc, ci) => {
      const t = air + (1 - cc.r) * 80 * sunF;
      if (!best || t < best.t) best = { t, name: `${M.name[lang()]} · ${cc[lang()]}`, mi, ci };
    }));
    return { air, roofT, best, sunF, dir };
  }
  let lang = () => 'en';
  const heatMats = [];
  function applyThermal() {
    const nums = thermalNumbers();
    groundHeat.uniforms.uHeat.value = 0.25 + 0.75 * nums.sunF;
    if (!house) return nums;
    // per-facet temperature: sun-facing facets run a little hotter
    const C = window.MATERIALS[state.mat].colors[state.color];
    const pos = house.rg.attributes.position, nor = house.rg.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      const nd = Math.max(0, nor.getX(k) * nums.dir.x + nor.getY(k) * nums.dir.y + nor.getZ(k) * nums.dir.z);
      const T = nums.air + (1 - C.r) * 80 * nums.sunF * (0.72 + 0.28 * nd);
      const rgb = ironbow(tempToT(T));
      colors[k * 3] = rgb[0] / 255; colors[k * 3 + 1] = rgb[1] / 255; colors[k * 3 + 2] = rgb[2] / 255;
    }
    house.rg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const wallRgb = ironbow(tempToT(nums.air + 12 * nums.sunF));
    heatWall.color.setRGB(wallRgb[0] / 255, wallRgb[1] / 255, wallRgb[2] / 255, THREE.SRGBColorSpace);
    return nums;
  }
  const heatRoof = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  const heatWall = new THREE.MeshBasicMaterial({ toneMapped: false });
  const saved = new Map();
  function setThermal(on) {
    if (state.thermal === on) return;
    state.thermal = on;
    root.classList.toggle('thermal', on);
    ground.material = on ? groundHeat : groundStd;
    apron.material.color.set(on ? '#120a3a' : '#56604a');
    if (house) {
      if (on) {
        saved.set('roof', house.roofMesh.material);
        house.roofMesh.material = heatRoof;
        house.walls.traverse(o => { if (o.isMesh) { saved.set(o, o.material); o.material = heatWall; } });
      } else {
        if (saved.has('roof')) house.roofMesh.material = saved.get('roof');
        house.walls.traverse(o => { if (o.isMesh && saved.has(o)) o.material = saved.get(o); });
        saved.clear();
      }
    }
    dentMesh.visible = !on;
    renderer.toneMapping = on ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    setSun();
    emit();
  }

  /* ---------- hail ---------- */
  const MAXH = 1400;
  const hailGeo = new THREE.IcosahedronGeometry(1, 1);
  const hailMat = new THREE.MeshStandardMaterial({ color: '#f2f7fb', roughness: 0.25, metalness: 0, transparent: true, opacity: 0.95, emissive: '#9fb3c8', emissiveIntensity: 0.25 });
  const hailMesh = new THREE.InstancedMesh(hailGeo, hailMat, MAXH);
  hailMesh.count = 0; hailMesh.frustumCulled = false; hailMesh.castShadow = false;
  scene.add(hailMesh);
  const hail = [];
  const MAXD = 1200;
  const dentTex = { shingle: makeDentTexture('shingle'), metal: makeDentTexture('metal'), clay: makeDentTexture('clay'), slate: makeDentTexture('slate') };
  const dentMat = new THREE.MeshBasicMaterial({ map: dentTex.shingle, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const dentMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), dentMat, MAXD);
  dentMesh.count = 0; dentMesh.frustumCulled = false;
  scene.add(dentMesh);
  const splashGeo = new THREE.BufferGeometry();
  const SPL = 600, splashPos = new Float32Array(SPL * 3), splashVel = new Float32Array(SPL * 3), splashLife = new Float32Array(SPL);
  splashGeo.setAttribute('position', new THREE.BufferAttribute(splashPos, 3));
  const splash = new THREE.Points(splashGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.09, transparent: true, opacity: 0.9, depthWrite: false }));
  splash.frustumCulled = false; scene.add(splash);
  let splashHead = 0;
  let stormStats = { hits: 0, damaged: 0 }, stormT = 0, stormDur = 9, hailSize = 1.75, wind = [0, 0], nextFlash = 0;
  const dummy = new THREE.Object3D();

  function setDents() {
    dentMesh.count = 0; dentMesh.instanceMatrix.needsUpdate = true;
    const kind = window.MATERIALS[state.mat].kind;
    dentMat.map = dentTex[kind]; dentMat.needsUpdate = true;
    stormStats = { hits: 0, damaged: 0 };
  }
  function startStorm(sizeInch) {
    if (!house) return;
    hailSize = sizeInch;
    setDents();
    state.storm = true; stormT = 0;
    const a = Math.random() * TAU; wind = [Math.cos(a) * 4, Math.sin(a) * 4];
    nextFlash = 0.4;
    audio.start();
    onStorm({ phase: 'start' });
  }
  function spawnHail(n) {
    const c = centroid(house.foot);
    const r = Math.max(...house.roof.off.map(p => Math.hypot(p[0] - c[0], p[1] - c[1]))) + 5;
    for (let k = 0; k < n && hail.length < MAXH; k++) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * r;
      const rad = hailSize * 0.0254 / 2 * 3.2 * (0.7 + Math.random() * 0.5);
      hail.push({ x: c[0] + Math.cos(a) * d - wind[0] * 1.2, y: 26 + Math.random() * 10, z: c[1] + Math.sin(a) * d - wind[1] * 1.2,
        vx: wind[0] + (Math.random() - 0.5), vy: -(22 + Math.random() * 6), vz: wind[1] + (Math.random() - 0.5), r: rad, bounces: 0, rest: 0, counted: false });
    }
  }
  function addSplash(x, y, z, k = 6) {
    for (let i = 0; i < k; i++) {
      const j = splashHead++ % SPL;
      splashPos[j * 3] = x; splashPos[j * 3 + 1] = y; splashPos[j * 3 + 2] = z;
      const a = Math.random() * TAU, s = 1 + Math.random() * 2.5;
      splashVel[j * 3] = Math.cos(a) * s; splashVel[j * 3 + 1] = 1.5 + Math.random() * 2.5; splashVel[j * 3 + 2] = Math.sin(a) * s;
      splashLife[j] = 0.5 + Math.random() * 0.4;
    }
  }
  function damageChance() {
    const thr = window.MATERIALS[state.mat].hail;
    return clamp((hailSize - thr * 0.8) / (thr * 0.5), 0, 1);
  }
  function stepHail(dt) {
    if (state.storm) {
      stormT += dt;
      if (stormT < stormDur) spawnHail(Math.round(dt * (90 + 140 * Math.min(1, stormT / 2))));
      stormMix = Math.min(1, stormMix + dt * 1.2);
      if (stormT > nextFlash && stormT < stormDur) { flash = 1; nextFlash = stormT + 1.5 + Math.random() * 2.8; audio.thunder(0.3 + Math.random() * 0.9); onStorm({ phase: 'flash' }); }
      if (stormT >= stormDur && !hail.length) { state.storm = false; audio.stop(); onStorm({ phase: 'end', ...stormStats }); }
    } else stormMix = Math.max(0, stormMix - dt * 0.6);
    flash = Math.max(0, flash - dt * 6);
    if (stormMix > 0 || flash > 0) setSun();
    const roof = house && house.roof, chance = damageChance(), kind = window.MATERIALS[state.mat].kind;
    let ticks = 0;
    for (let k = hail.length - 1; k >= 0; k--) {
      const h = hail[k];
      if (h.rest > 0) { h.rest -= dt; if (h.rest <= 0) hail.splice(k, 1); continue; }
      h.vy -= 9.8 * dt;
      h.x += h.vx * dt; h.y += h.vy * dt; h.z += h.vz * dt;
      let hit = false;
      if (roof) {
        const q = roof.height([h.x, h.z]);
        if (q.inside && h.y - h.r <= q.h && h.vy < 0) {
          hit = true;
          const e = roof.edges[q.i];
          const nrm = new THREE.Vector3(-roof.s * e.n[0], 1, -roof.s * e.n[1]).normalize();
          h.y = q.h + h.r;
          if (!h.counted) {
            h.counted = true; stormStats.hits++;
            if (Math.random() < chance && dentMesh.count < MAXD) {
              stormStats.damaged++;
              dummy.position.set(h.x, q.h + 0.012, h.z);
              dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nrm);
              dummy.rotateZ(Math.random() * TAU);
              const sz = hailSize * 0.0254 * (kind === 'clay' ? 6 : 4.2) * (0.8 + Math.random() * 0.4);
              dummy.scale.set(sz, sz, 1);
              dummy.updateMatrix();
              dentMesh.setMatrixAt(dentMesh.count++, dummy.matrix);
              dentMesh.instanceMatrix.needsUpdate = true;
            }
            if (ticks++ < 4) audio.tick(kind);
            addSplash(h.x, q.h + 0.05, h.z, 4);
          }
          const v = new THREE.Vector3(h.vx, h.vy, h.vz);
          v.reflect(nrm).multiplyScalar(0.28);
          h.vx = v.x + (Math.random() - 0.5) * 0.8; h.vy = v.y; h.vz = v.z + (Math.random() - 0.5) * 0.8;
          h.bounces++;
          if (h.bounces > 3) { hail.splice(k, 1); continue; }
        }
      }
      if (!hit && h.y - h.r <= 0) {
        if (Math.abs(h.vy) > 3 && h.bounces < 2) { h.y = h.r; h.vy = -h.vy * 0.25; h.vx *= 0.5; h.vz *= 0.5; h.bounces++; addSplash(h.x, 0.05, h.z, 2); }
        else { h.y = h.r * 0.6; h.vx = h.vy = h.vz = 0; h.rest = 4 + Math.random() * 3; }
      }
    }
    hailMesh.count = hail.length;
    hail.forEach((h, k) => {
      const s = h.rest > 0 ? h.r * Math.min(1, h.rest / 1.5) : h.r;
      dummy.position.set(h.x, h.y, h.z); dummy.quaternion.identity(); dummy.scale.setScalar(Math.max(0.0001, s));
      dummy.updateMatrix(); hailMesh.setMatrixAt(k, dummy.matrix);
    });
    hailMesh.instanceMatrix.needsUpdate = true;
    for (let j = 0; j < SPL; j++) {
      if (splashLife[j] <= 0) { splashPos[j * 3 + 1] = -100; continue; }
      splashLife[j] -= dt;
      splashVel[j * 3 + 1] -= 9.8 * dt;
      splashPos[j * 3] += splashVel[j * 3] * dt; splashPos[j * 3 + 1] += splashVel[j * 3 + 1] * dt; splashPos[j * 3 + 2] += splashVel[j * 3 + 2] * dt;
    }
    splashGeo.attributes.position.needsUpdate = true;
    if (state.storm && stormStats.hits) onStorm({ phase: 'tick', ...stormStats });
  }

  /* ---------- audio: synthesized hail, roar, thunder ---------- */
  const audio = (() => {
    let ac = null, noise = null, roar = null, last = 0;
    const ensure = () => {
      if (ac) return true;
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      ac = new AC();
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return true;
    };
    const src = () => { const s = ac.createBufferSource(); s.buffer = noise; return s; };
    return {
      start() {
        if (!state.sound || !ensure()) return;
        ac.resume();
        const s = src(); s.loop = true;
        const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.4;
        const g = ac.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.09, ac.currentTime + 1.2);
        s.connect(f).connect(g).connect(ac.destination); s.start();
        roar = { s, g };
      },
      stop() {
        if (!roar) return;
        roar.g.gain.cancelScheduledValues(ac.currentTime);
        roar.g.gain.setValueAtTime(roar.g.gain.value, ac.currentTime);
        roar.g.gain.linearRampToValueAtTime(0, ac.currentTime + 1.5);
        roar.s.stop(ac.currentTime + 1.6); roar = null;
      },
      tick(kind) {
        if (!state.sound || !ac) return;
        const now = ac.currentTime; if (now - last < 0.012) return; last = now;
        const s = src();
        const f = ac.createBiquadFilter(); f.type = 'bandpass';
        f.frequency.value = kind === 'metal' ? 3800 + Math.random() * 2500 : kind === 'clay' ? 1600 + Math.random() * 900 : 900 + Math.random() * 900;
        f.Q.value = kind === 'metal' ? 9 : 2.5;
        const g = ac.createGain();
        const v = (kind === 'metal' ? 0.32 : 0.2) * (0.4 + Math.random() * 0.6) * Math.min(1.6, hailSize);
        g.gain.setValueAtTime(v, now); g.gain.exponentialRampToValueAtTime(0.0001, now + (kind === 'metal' ? 0.14 : 0.05));
        s.connect(f).connect(g).connect(ac.destination);
        s.start(now, Math.random() * 1.5, 0.16);
      },
      thunder(delay) {
        if (!state.sound || !ac) return;
        const now = ac.currentTime + delay;
        const s = src();
        const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.9, now + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
        s.connect(f).connect(g).connect(ac.destination); s.start(now, 0, 2.7);
      },
      mute() { if (roar) this.stop(); }
    };
  })();

  /* ---------- camera moves ---------- */
  const tweens = [];
  function tween(ms, fn, end) { tweens.push({ t0: performance.now(), ms, fn, end }); }
  function flyTo(pos, target, ms = 1400, end) {
    if (reduceMotion) ms = 1;
    const p0 = camera.position.clone(), t0 = controls.target.clone();
    tween(ms, t => { const e = ease(t); camera.position.lerpVectors(p0, pos, e); controls.target.lerpVectors(t0, target, e); }, end);
  }
  function setControlMode(top) {
    controls.enableRotate = !top;
    controls.mouseButtons = top ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN } : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    controls.touches = top ? { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN } : { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.maxPolarAngle = top ? 0.02 : 1.42;
  }
  let viewTop = true;
  function topView(ms) {
    viewTop = true;
    setControlMode(false);           // let the camera swing over the top, then lock it
    const c = house ? centroid(house.foot) : (trace.pts.length ? centroid(trace.pts) : centroid(SAMPLE));
    flyTo(new THREE.Vector3(c[0], 62, c[1] + 0.01), new THREE.Vector3(c[0], 0, c[1]), ms, () => { if (viewTop) setControlMode(true); });
  }
  function view3d(ms) {
    viewTop = false; setControlMode(false);
    const c = house ? centroid(house.foot) : [0, 0];
    const r = house ? Math.max(...house.roof.off.map(p => Math.hypot(p[0] - c[0], p[1] - c[1]))) : 15;
    const d = Math.max(26, r * 2.7) * Math.max(1, 1.25 / camera.aspect);
    flyTo(new THREE.Vector3(c[0] + d * 0.72, d * 0.55, c[1] + d * 0.78), new THREE.Vector3(c[0], house ? house.wallH * 0.6 : 0, c[1]), ms);
  }

  /* ---------- input ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitV = new THREE.Vector3();
  function worldAt(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(plane, hitV) ? [hitV.x, hitV.z] : null;
  }
  function screenOf(p) { const v = new THREE.Vector3(p[0], 0, p[1]).project(camera); return [(v.x + 1) / 2 * canvas.clientWidth, (1 - v.y) / 2 * canvas.clientHeight]; }
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; if (e.pointerType === 'touch') controls.enableZoom = true; });
  canvas.addEventListener('pointermove', e => {
    if (state.step !== 0 || trace.closed) { hoverWorld = null; return; }
    hoverWorld = worldAt(e);
    if (trace.pts.length >= 3 && hoverWorld) {
      const r = canvas.getBoundingClientRect(), s = screenOf(trace.pts[0]);
      if (Math.hypot(e.clientX - r.left - s[0], e.clientY - r.top - s[1]) < 16) hoverWorld = trace.pts[0].slice();
    }
    updatePreview();
  });
  canvas.addEventListener('pointerleave', () => { hoverWorld = null; updatePreview(); });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
    down = null;
    if (state.step !== 0 || trace.closed || e.button !== 0) return;
    const p = worldAt(e); if (!p) return;
    if (trace.pts.length >= 3) {
      const r = canvas.getBoundingClientRect(), s = screenOf(trace.pts[0]);
      if (Math.hypot(e.clientX - r.left - s[0], e.clientY - r.top - s[1]) < 16) { closeTrace(); return; }
    }
    if (Math.abs(p[0]) > SIZE / 2 - 2 || Math.abs(p[1]) > SIZE / 2 - 2) return;
    trace.pts.push(p);
    redrawTrace(); emit();
  });
  // page scroll keeps working over the canvas; Ctrl/Cmd + wheel zooms
  canvas.addEventListener('wheel', e => {
    controls.enableZoom = e.ctrlKey || e.metaKey;
    if (!controls.enableZoom) onStatus('zoomHint');
  }, { capture: true, passive: true });

  function closeTrace() {
    if (trace.pts.length < 3) return false;
    trace.closed = true; hoverWorld = null;
    redrawTrace();
    buildHouse(true);
    onStatus('closed');
    return true;
  }

  /* ---------- emit numbers to the page ---------- */
  function emit() {
    const r = house && house.roof;
    const traceArea = trace.pts.length >= 3 ? areaOf(trace.pts) * M2SQFT : 0;
    const M = window.MATERIALS[state.mat];
    onChange({
      points: trace.pts.length, closed: trace.closed, traceArea,
      area: r ? r.area * M2SQFT : 0, perim: r ? r.eavePerim * M2FT : 0, hips: r ? r.hips * M2FT : 0,
      facets: r ? r.faces.length : 0, pitch: state.pitch, stories: state.stories,
      mat: state.mat, color: state.color, material: M, thermal: state.thermal ? thermalNumbers() : null
    });
  }

  /* ---------- loop ---------- */
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const res = new THREE.Vector2(w, h);
    lineMat.resolution.copy(res); previewMat.resolution.copy(res);
  }
  new ResizeObserver(resize).observe(canvas);
  let last = performance.now(), visible = true;
  new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0 }).observe(canvas);
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    for (let k = tweens.length - 1; k >= 0; k--) {
      const tw = tweens[k], t = Math.min(1, (now - tw.t0) / tw.ms);
      tw.fn(t);
      if (t >= 1) { tweens.splice(k, 1); tw.end && tw.end(); }
    }
    if (visible) {
      if (house || hail.length) stepHail(dt);
      controls.update();
      syncLabels();
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  }
  resize();
  setControlMode(true);
  const c0 = centroid(SAMPLE);
  camera.position.set(c0[0], 62, c0[1] + 0.01); controls.target.set(c0[0], 0, c0[1]);
  fitShadow();
  requestAnimationFrame(frame);

  /* ---------- public API ---------- */
  return {
    setLang(fn) { lang = fn; emit(); },
    setStep(s) {
      const prev = state.step; state.step = s;
      traceGroup.visible = s === 0 || !house;
      if (s !== 4) setThermal(false);
      if (s === 0) {
        if (trace.closed) { /* keep house, allow re-trace via Clear */ }
        topView();
      } else if (house && (prev === 0 || viewTop)) view3d();
      if (s === 4) setThermal(true);
      hoverWorld = null; updatePreview(); emit();
    },
    sample() {
      trace.pts = SAMPLE.map(p => p.slice()); trace.closed = false;
      if (house) { scene.remove(house.group); disposeGroup(house.group); house = null; }
      redrawTrace(); topView(700);
      setTimeout(() => closeTrace(), reduceMotion ? 0 : 750);
    },
    undo() {
      if (trace.closed) { trace.closed = false; if (house) { scene.remove(house.group); disposeGroup(house.group); house = null; } }
      else trace.pts.pop();
      redrawTrace(); emit();
    },
    clear() {
      trace.pts = []; trace.closed = false;
      if (house) { scene.remove(house.group); disposeGroup(house.group); house = null; }
      hail.length = 0; setDents(); redrawTrace(); emit();
    },
    finish: closeTrace,
    setPitch(p) { state.pitch = p; if (house) { buildHouse(false); if (state.thermal) applyThermal(); } emit(); },
    setStories(n) { state.stories = n; if (house) { buildHouse(true); view3d(900); } emit(); },
    setMaterial(mi, ci, animate = true) {
      if (state.mat === mi && state.color === ci) return;
      state.mat = mi; state.color = ci;
      if (state.thermal) {
        if (house) { const m = roofMaterial(mi, ci); saved.set('roof', m); const old = house.roofMesh; old.material = heatRoof; }
        setDents(); applyThermal(); emit(); return;
      }
      reroof(animate);
    },
    startStorm, isStorming: () => state.storm,
    clearDamage() { setDents(); emit(); },
    setSound(on) { state.sound = on; if (!on) audio.mute(); },
    setHour(h) { state.hour = h; setSun(); emit(); },
    zoom(f) {
      const dir = camera.position.clone().sub(controls.target);
      const len = clamp(dir.length() * f, controls.minDistance, controls.maxDistance);
      flyTo(controls.target.clone().add(dir.setLength(len)), controls.target.clone(), 350);
    },
    topView: () => topView(), view3d: () => view3d(),
    hasHouse: () => !!house, isTop: () => viewTop,
    snapshot() {
      if (!house) return null;
      // a fixed three-quarter shot, rendered on demand so it never reads a stale buffer
      const c = centroid(house.foot), r = Math.max(...house.roof.off.map(p => Math.hypot(p[0] - c[0], p[1] - c[1])));
      const d = Math.max(26, r * 2.5), cam = camera.clone();
      cam.aspect = 16 / 10; cam.position.set(c[0] + d * 0.72, d * 0.5, c[1] + d * 0.78); cam.lookAt(c[0], house.wallH * 0.6, c[1]); cam.updateProjectionMatrix();

      renderer.setSize(960, 600, false);
      renderer.render(scene, cam);
      const url = canvas.toDataURL('image/jpeg', 0.88);
      renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
      renderer.render(scene, camera);
      return url;
    }
  };
}
