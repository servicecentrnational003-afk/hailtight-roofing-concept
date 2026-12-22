import * as THREE from 'three';

/* All roof textures cover 2 m × 2 m of roof (u along the eave, v up the slope). */
const PX = 1024, M = 2;
const k = PX / M;                    // pixels per metre

function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const rgb = (c, f = 1, add = 0) => `rgb(${c.map(v => Math.max(0, Math.min(255, Math.round(v * f + add)))).join(',')})`;

function canvas() { const c = document.createElement('canvas'); c.width = c.height = PX; return [c, c.getContext('2d')]; }
function grain(g, r, n, alpha) {
  for (let i = 0; i < n; i++) {
    const v = r() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${alpha * r()})`;
    g.fillRect(r() * PX, r() * PX, 1 + r() * 2, 1 + r() * 2);
  }
}
function finish(c) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / M, 1 / M);
  return t;
}

export function makeRoofTexture(kind, hex) {
  const [c, g] = canvas(), r = rng(hex.length * 977 + kind.length * 31), base = hexRgb(hex);
  if (kind === 'shingle') {
    const exp = 0.143 * k;                               // 5 5/8" exposure
    g.fillStyle = rgb(base, 0.7); g.fillRect(0, 0, PX, PX);
    for (let row = 0, y = PX; y > -exp; row++, y -= exp) {
      let x = -(row % 2) * 0.17 * k - r() * 40;
      while (x < PX) {
        const w = (0.16 + r() * 0.24) * k, f = 0.82 + r() * 0.32;
        g.fillStyle = rgb(base, f); g.fillRect(x, y - exp, w - 2, exp);
        // laminated second layer: darker shadow band at the butt
        g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x, y - exp * 0.22, w - 2, exp * 0.22);
        x += w;
      }
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, y - 2, PX, 3);
      g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, y - exp, PX, 2);
    }
    grain(g, r, 90000, 0.22);
  } else if (kind === 'metal') {
    const pan = 0.406 * k;                               // 16" panels
    for (let x = 0; x < PX; x += pan) {
      const grd = g.createLinearGradient(x, 0, x + pan, 0);
      grd.addColorStop(0, rgb(base, 0.78)); grd.addColorStop(0.08, rgb(base, 1.12)); grd.addColorStop(0.5, rgb(base, 0.98)); grd.addColorStop(0.92, rgb(base, 0.9)); grd.addColorStop(1, rgb(base, 0.7));
      g.fillStyle = grd; g.fillRect(x, 0, pan, PX);
      // the raised seam
      g.fillStyle = rgb(base, 1.35, 10); g.fillRect(x - 3, 0, 4, PX);
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x + 1, 0, 5, PX);
      // stiffening ribs
      for (const f of [0.33, 0.66]) { g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + pan * f, 0, 2, PX); g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x + pan * f + 2, 0, 2, PX); }
    }
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.03})`; g.fillRect(r() * PX, 0, 1 + r() * 3, PX); }
  } else if (kind === 'clay') {
    const row = 0.33 * k, w = 0.25 * k;
    g.fillStyle = rgb(base, 0.45); g.fillRect(0, 0, PX, PX);
    for (let j = 0, y = PX; y > -row; j++, y -= row) {
      for (let x = (j % 2) * 0; x < PX + w; x += w) {
        const f = 0.8 + r() * 0.35, tone = [base[0] * f + r() * 18, base[1] * f, base[2] * f - r() * 10];
        const grd = g.createLinearGradient(x, 0, x + w, 0);
        grd.addColorStop(0, rgb(tone, 0.55)); grd.addColorStop(0.3, rgb(tone, 1.15)); grd.addColorStop(0.55, rgb(tone, 1.0)); grd.addColorStop(0.75, rgb(tone, 0.62)); grd.addColorStop(1, rgb(tone, 0.42));
        g.fillStyle = grd;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - row * 1.08); g.lineTo(x + w, y - row * 1.08); g.lineTo(x + w, y);
        g.quadraticCurveTo(x + w * 0.5, y + row * 0.12, x, y); g.fill();
      }
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y - row * 1.08, PX, 6);
    }
    grain(g, r, 60000, 0.16);
  } else {  // slate
    const exp = 0.18 * k;
    g.fillStyle = rgb(base, 0.5); g.fillRect(0, 0, PX, PX);
    for (let j = 0, y = PX; y > -exp; j++, y -= exp) {
      let x = -(j % 2) * 0.15 * k;
      while (x < PX) {
        const w = 0.3 * k * (0.92 + r() * 0.16), f = 0.78 + r() * 0.4;
        const tint = [base[0] * f + (r() - 0.5) * 14, base[1] * f + (r() - 0.5) * 10, base[2] * f + (r() - 0.5) * 16];
        g.fillStyle = rgb(tint);
        g.beginPath();
        g.moveTo(x + 2, y - exp); g.lineTo(x + w - 3, y - exp);
        g.lineTo(x + w - 3 + (r() - 0.5) * 4, y - 3); g.lineTo(x + 2 + (r() - 0.5) * 4, y - 2 - r() * 4); g.fill();
        g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(x + 2, y - exp, w - 5, 3);
        x += w;
      }
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, y - 3, PX, 4);
    }
    grain(g, r, 70000, 0.14);
  }
  return finish(c);
}

export function makeBrickTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'), r = rng(42);
  g.fillStyle = '#cfc3ae'; g.fillRect(0, 0, 512, 512);
  const bh = 512 / 36, bw = bh * 3.2;             // texture covers 2.4 m
  for (let j = 0; j * bh < 512; j++) {
    for (let x = -(j % 2) * bw / 2; x < 512; x += bw) {
      const f = 0.85 + r() * 0.3;
      g.fillStyle = `rgb(${Math.round(156 * f)},${Math.round(92 * f)},${Math.round(70 * f)})`;
      g.fillRect(x + 1, j * bh + 1, bw - 2, bh - 2);
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function makeDentTexture(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = rng(kind.length * 13);
  if (kind === 'metal') {
    let grd = g.createRadialGradient(56, 56, 2, 64, 64, 60);
    grd.addColorStop(0, 'rgba(255,255,255,.75)'); grd.addColorStop(0.35, 'rgba(255,255,255,.15)'); grd.addColorStop(0.6, 'rgba(0,0,0,.45)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  } else if (kind === 'clay' || kind === 'slate') {
    g.strokeStyle = 'rgba(15,8,5,.85)'; g.lineWidth = 2.2; g.lineCap = 'round';
    for (let a = 0; a < 5; a++) {
      let x = 64, y = 64, ang = a / 5 * Math.PI * 2 + r();
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 5; s++) { ang += (r() - 0.5) * 0.9; x += Math.cos(ang) * 11; y += Math.sin(ang) * 11; g.lineTo(x, y); }
      g.stroke();
    }
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 18); grd.addColorStop(0, 'rgba(20,10,5,.7)'); grd.addColorStop(1, 'rgba(20,10,5,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  } else {
    // shingle bruise: granules knocked off, dark asphalt showing, lighter rim
    let grd = g.createRadialGradient(64, 64, 0, 64, 64, 62);
    grd.addColorStop(0, 'rgba(8,8,8,.95)'); grd.addColorStop(0.45, 'rgba(10,10,10,.8)'); grd.addColorStop(0.62, 'rgba(200,190,170,.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(190,180,160,${r() * 0.5})`; const a = r() * 6.28, d = 30 + r() * 30; g.fillRect(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2, 2); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
