import { createStudio, ironbow } from './studio.js?v=2';

const $ = s => document.querySelector(s);
const TX = window.TXT, MATS = window.MATERIALS, HAIL = window.HAIL;
const qs = new URLSearchParams(location.search);
let lang = ['en', 'es'].includes(qs.get('lang')) ? qs.get('lang') : (localStorage.getItem('hailtight-lang') === 'es' ? 'es' : 'en');
const t = k => (TX[lang][k] !== undefined ? TX[lang][k] : TX.en[k]);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const usd = (n, d = 0) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtHour = h => { const H = Math.floor(h), m = Math.round((h - H) * 60), ap = H >= 12 ? 'PM' : 'AM'; return `${((H + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`; };

/* ======================= hero storm ======================= */
(function heroStorm() {
  const cv = $('#heroStorm'), g = cv.getContext('2d'), flashEl = $('#heroFlash'), hero = $('.hero');
  let W = 0, H = 0, dpr = 1, drops = [], pellets = [], bolt = null, nextBolt = 1.2, last = performance.now(), calm = 0, on = true;
  function size() {
    dpr = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    drops = Array.from({ length: Math.round(W * H / 2600) }, () => mk(true));
  }
  function mk(any) { return { x: Math.random() * (W + 200) - 100, y: any ? Math.random() * H : -20 - Math.random() * 80, v: 900 + Math.random() * 900, l: 10 + Math.random() * 22, w: Math.random() < 0.18 ? 2.4 : 1.1, a: 0.25 + Math.random() * 0.5 }; }
  function makeBolt() {
    const pts = [[W * (0.55 + Math.random() * 0.4), -10]];
    let x = pts[0][0], y = -10;
    const end = H * (0.45 + Math.random() * 0.25);
    while (y < end) { y += 18 + Math.random() * 30; x += (Math.random() - 0.5) * 60; pts.push([x, y]); }
    const branches = [];
    for (let b = 0; b < 3; b++) {
      const s = pts[2 + Math.floor(Math.random() * (pts.length - 3))]; const br = [s.slice()];
      let bx = s[0], by = s[1], dir = Math.random() < 0.5 ? -1 : 1;
      for (let k = 0; k < 6; k++) { by += 14 + Math.random() * 20; bx += dir * (10 + Math.random() * 26); br.push([bx, by]); }
      branches.push(br);
    }
    return { pts, branches, life: 0.32 };
  }
  function stroke(path, w, col) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); path.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (on) {
      const sc = Math.min(1, scrollY / (hero.offsetHeight * 0.8));
      calm = reduce ? 1 : sc;
      hero.style.setProperty('--calm', calm.toFixed(3));
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const density = 1 - calm * 0.95;
      g.lineCap = 'round';
      for (const d of drops) {
        d.y += d.v * dt; d.x -= d.v * dt * 0.18;
        if (d.y > H) {
          if (d.w > 2 && Math.random() < 0.5) pellets.push({ x: d.x, y: H - 4 - Math.random() * 60, vy: -120 - Math.random() * 160, vx: (Math.random() - 0.5) * 80, life: 0.7 });
          Object.assign(d, mk(false));
        }
        if (Math.random() > density) continue;
        g.strokeStyle = `rgba(225,235,245,${d.a * density})`; g.lineWidth = d.w;
        g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.x + d.l * 0.18, d.y - d.l); g.stroke();
      }
      g.fillStyle = 'rgba(240,246,252,.9)';
      pellets = pellets.filter(p => { p.life -= dt; p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.life > 0) { g.beginPath(); g.arc(p.x, p.y, 2.2, 0, 6.3); g.fill(); } return p.life > 0; });
      if (!reduce && calm < 0.6) {
        nextBolt -= dt;
        if (nextBolt <= 0) { bolt = makeBolt(); nextBolt = 2.6 + Math.random() * 4; flashEl.style.opacity = '0.75'; setTimeout(() => { flashEl.style.opacity = '0'; }, 90); setTimeout(() => { if (bolt) flashEl.style.opacity = '0.35'; setTimeout(() => { flashEl.style.opacity = '0'; }, 70); }, 180); }
      }
      if (bolt) {
        bolt.life -= dt;
        const a = Math.max(0, bolt.life / 0.32);
        g.shadowColor = 'rgba(190,170,255,.9)'; g.shadowBlur = 24;
        stroke(bolt.pts, 5, `rgba(200,185,255,${0.55 * a})`);
        stroke(bolt.pts, 2, `rgba(255,255,255,${a})`);
        bolt.branches.forEach(b => stroke(b, 1.2, `rgba(230,220,255,${0.8 * a})`));
        g.shadowBlur = 0;
        if (bolt.life <= 0) bolt = null;
      }
    }
    requestAnimationFrame(frame);
  }
  new ResizeObserver(size).observe(cv);
  new IntersectionObserver(es => { on = es[0].isIntersecting; }).observe(hero);
  size(); requestAnimationFrame(frame);
})();

/* ======================= studio ======================= */
const root = $('#studio');
let data = null, step = 0, matI = 0, colI = 0, hailI = 3, term = 120, toastTimer = 0, lastStorm = null;

function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 2200);
}

const studio = createStudio(root, {
  reduceMotion: reduce,
  onStatus(s) {
    if (s === 'ready') $('#loading').hidden = true;
    else if (s === 'noImagery') { $('#loading').hidden = true; toast(t('st.noImagery')); }
    else if (s === 'zoomHint') { if (!toastTimer || !$('#toast').classList.contains('on')) toast(t('v.zoomHint')); }
    else if (s === 'closed') setTimeout(() => goStep(1), reduce ? 0 : 400);
  },
  onChange(d) { data = d; render(); },
  onStorm(e) {
    if (e.phase === 'start') { $('#stormGo').disabled = true; $('#stormGo').textContent = t('h.running'); root.classList.add('storming'); }
    if (e.phase === 'flash') { root.classList.remove('flash'); void root.offsetWidth; root.classList.add('flash'); }
    if (e.phase === 'tick' || e.phase === 'end') stormNumbers(e);
    if (e.phase === 'end') {
      root.classList.remove('storming');
      $('#stormGo').disabled = false; $('#stormGo').textContent = t('h.again');
      lastStorm = e; verdict(e);
    }
  }
});

function stormNumbers(e) {
  $('#mHits').textContent = e.hits.toLocaleString('en-US');
  $('#mDmg').textContent = e.damaged.toLocaleString('en-US');
  const perSq = data && data.area ? e.damaged / (data.area / 100) : 0;
  $('#mSq').textContent = perSq.toFixed(1);
  e.perSq = perSq;
}
function verdict(e) {
  const v = $('#verdict');
  if (!e) { v.textContent = t('h.verdict0'); v.className = 'verdict'; $('#stormCompare').hidden = true; return; }
  const ps = e.perSq || 0;
  const key = e.damaged === 0 ? 'h.verdictOk' : ps >= 8 ? 'h.verdictClaim' : 'h.verdictLow';
  v.textContent = t(key);
  v.className = 'verdict ' + (key === 'h.verdictOk' ? 'ok' : key === 'h.verdictClaim' ? 'bad' : 'mid');
  $('#stormCompare').hidden = !(e.damaged > 0 && MATS[matI].id !== 'class4' && MATS[matI].id !== 'metal');
}

/* steps */
function buildSteps() {
  const ol = $('#steps'); ol.innerHTML = '';
  t('st.steps').forEach((name, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button'); b.type = 'button';
    b.innerHTML = `<span>${i + 1}</span>`; b.append(name);
    b.addEventListener('click', () => goStep(i));
    li.appendChild(b); ol.appendChild(li);
  });
  syncSteps();
}
function syncSteps() {
  const has = data && data.closed;
  [...$('#steps').querySelectorAll('button')].forEach((b, i) => {
    b.disabled = i > 0 && !has;
    if (i === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.pane[data-pane]').forEach(p => { p.hidden = +p.dataset.pane !== step; });
  $('#prev').disabled = step === 0;
  const nx = $('#next');
  nx.hidden = step === 4;
  nx.disabled = step === 0 ? !has : false;
  nx.textContent = step < 4 ? `${t('st.steps')[step + 1]} →` : '';
  $('#legend').hidden = step !== 4;
  root.dataset.step = step;
}
function goStep(i) {
  if (i > 0 && !(data && data.closed)) { $('#tErr').textContent = t('t.need'); return; }
  step = i; studio.setStep(i); syncSteps();
  if (i === 3 && !lastStorm) verdict(null);
}
$('#prev').addEventListener('click', () => goStep(Math.max(0, step - 1)));
$('#next').addEventListener('click', () => goStep(Math.min(4, step + 1)));

/* trace */
$('#tSample').addEventListener('click', () => { $('#tErr').textContent = ''; studio.sample(); });
$('#tUndo').addEventListener('click', () => studio.undo());
$('#tClear').addEventListener('click', () => { studio.clear(); lastStorm = null; });
$('#tFinish').addEventListener('click', () => { if (!studio.finish()) $('#tErr').textContent = t('t.need'); });

/* shape */
$('#pitch').addEventListener('input', e => { $('#pitchOut').textContent = `${e.target.value}/12 · ${Math.round(Math.atan(e.target.value / 12) * 180 / Math.PI)}°`; studio.setPitch(+e.target.value); });
$('#stories').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  [...$('#stories').children].forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  studio.setStories(+b.dataset.n);
});

/* materials */
function buildMats() {
  const box = $('#mats'); box.innerHTML = '';
  MATS.forEach((m, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mat';
    b.setAttribute('aria-pressed', String(i === matI));
    b.innerHTML = `<img src="img/mat-${m.photo}.jpg" alt="" width="64" height="64" loading="lazy"><span class="mn"></span><span class="mp"></span><span class="mh"></span>`;
    b.querySelector('.mn').textContent = m.name[lang];
    b.querySelector('.mp').textContent = `${usd(m.price, 2)}/sq ft · ${m.life} yr`;
    b.querySelector('.mh').textContent = `${t('m.hail')}: ${m.rating[lang]}`;
    if (m.heavy) b.classList.add('class4');
    b.addEventListener('click', () => { matI = i; colI = 0; applyMat(); });
    box.appendChild(b);
  });
  buildColors();
}
function buildColors() {
  const box = $('#colors'); box.innerHTML = '';
  MATS[matI].colors.forEach((c, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'col';
    b.style.setProperty('--c', c.hex); b.setAttribute('aria-pressed', String(i === colI));
    b.innerHTML = '<i aria-hidden="true"></i>'; b.append(c[lang]);
    b.addEventListener('click', () => { colI = i; applyMat(); });
    box.appendChild(b);
  });
}
function applyMat() {
  [...$('#mats').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === matI)));
  buildColors();
  studio.setMaterial(matI, colI);
  lastStorm = null;
  if (step === 3) { verdict(null); stormNumbers({ hits: 0, damaged: 0 }); }
}

/* storm */
function buildSizes() {
  const box = $('#hailSizes'); box.innerHTML = '';
  HAIL.forEach((h, i) => {
    const b = document.createElement('button'); b.type = 'button';
    b.setAttribute('aria-pressed', String(i === hailI));
    b.innerHTML = `<i style="--s:${8 + h.inch * 9}px" aria-hidden="true"></i><span></span><small>${h.inch}″</small>`;
    b.querySelector('span').textContent = t('sizes')[h.id];
    b.addEventListener('click', () => { hailI = i; [...box.children].forEach((x, k) => x.setAttribute('aria-pressed', String(k === i))); });
    box.appendChild(b);
  });
}
$('#stormGo').addEventListener('click', () => { if (!studio.isStorming()) { lastStorm = null; verdict(null); $('#verdict').textContent = ''; studio.startStorm(HAIL[hailI].inch); } });
$('#stormReset').addEventListener('click', () => { studio.clearDamage(); lastStorm = null; stormNumbers({ hits: 0, damaged: 0 }); verdict(null); $('#stormGo').textContent = t('h.start'); });
$('#stormCompare').addEventListener('click', () => {
  matI = MATS.findIndex(m => m.id === 'class4'); colI = 0; applyMat();
  setTimeout(() => studio.startStorm(HAIL[hailI].inch), reduce ? 0 : 1400);
});
$('#sound').addEventListener('change', e => studio.setSound(e.target.checked));

/* heat */
$('#hour').addEventListener('input', e => { $('#hourOut').textContent = fmtHour(+e.target.value); studio.setHour(+e.target.value); });

/* view */
$('#vTop').addEventListener('click', () => studio.topView());
$('#v3d').addEventListener('click', () => { if (studio.hasHouse()) studio.view3d(); });
$('#zIn').addEventListener('click', () => studio.zoom(0.7));
$('#zOut').addEventListener('click', () => studio.zoom(1.4));

/* render numbers */
let shotTimer = 0;
function render() {
  if (!data) return;
  $('#tCount').textContent = data.points ? `${t('t.points')(data.points)}${data.traceArea ? ` · ${Math.round(data.traceArea).toLocaleString('en-US')} sq ft` : ''}` : '';
  $('#tUndo').disabled = !data.points; $('#tClear').disabled = !data.points;
  $('#tFinish').disabled = data.closed || data.points < 3;
  if (data.points >= 1) $('#tErr').textContent = '';
  $('#hArea').textContent = data.area ? Math.round(data.area).toLocaleString('en-US') + ' ft²' : (data.traceArea ? Math.round(data.traceArea).toLocaleString('en-US') + ' ft²' : '—');
  $('#hSq').textContent = data.area ? (data.area / 100).toFixed(1) : '—';
  $('#hPitch').textContent = data.closed ? `${data.pitch}/12` : '—';
  $('#hFacets').textContent = data.facets || '—';
  if (data.thermal) {
    const th = data.thermal;
    $('#tRoof').textContent = `${Math.round(th.roofT)}°F`;
    $('#tAir').textContent = `${Math.round(th.air)}°F`;
    const rgb = ironbow((th.roofT - 70) / 110);
    $('#tRoof').style.color = `rgb(${rgb.join(',')})`;
    const diff = Math.round(th.roofT - th.best.t);
    const el = $('#cooler');
    if (diff >= 3) { el.innerHTML = ''; const b = document.createElement('button'); b.type = 'button'; b.className = 'link'; b.textContent = t('x.cooler')(th.best.name, diff); b.addEventListener('click', () => { matI = th.best.mi; colI = th.best.ci; buildMats(); studio.setMaterial(matI, colI); }); el.appendChild(b); }
    else el.textContent = t('x.coolest');
  }
  syncSteps();
  quote();
  if (data.closed) { clearTimeout(shotTimer); shotTimer = setTimeout(shoot, 1800); }
}

/* ======================= quote ======================= */
function shoot() { if (step === 4 || studio.isStorming()) return; const u = studio.snapshot(); if (u) $('#qShot').src = u; }
new IntersectionObserver(es => { if (es[0].isIntersecting && data && data.closed) shoot(); }, { threshold: 0.1 }).observe($('#quote'));
function quote() {
  const has = data && data.closed && data.area;
  $('#qEmpty').hidden = !!has; $('#qBody').hidden = !has;
  if (!has) { $('#qSummary').textContent = ''; return; }
  const M = MATS[data.mat], C = M.colors[data.color], A = data.area, items = t('q.items');
  const lines = [
    [items.material(`${M.name[lang]} · ${C[lang]}`), A * 1.12 * M.price * 0.62],
    [items.tear, A * 0.85], [items.under, A * 0.45],
    [items.edge, data.perim * 3.1], [items.ridge, data.hips * 6.5],
    [items.permit, 285], [items.dumpster, 495]
  ];
  const total = lines.reduce((s, l) => s + l[1], 0);
  const tb = $('#qTable tbody'); tb.innerHTML = '';
  lines.forEach(([name, v]) => { const tr = document.createElement('tr'); tr.innerHTML = '<th scope="row"></th><td></td>'; tr.firstChild.textContent = name; tr.lastChild.textContent = usd(Math.round(v)); tb.appendChild(tr); });
  countTo($('#qTotal'), Math.round(total));
  const r = 0.0899 / 12, mo = total * r / (1 - Math.pow(1 + r, -term));
  $('#qMonthly').textContent = usd(Math.round(mo));
  $('#qSummary').textContent = t('q.summary')(Math.round(A).toLocaleString('en-US'), (A / 100).toFixed(1), data.pitch, data.facets);
  const ded = Math.max(0, +$('#deductible').value || 0);
  $('#qPay').textContent = usd(Math.min(ded, total));
}
let countRaf = 0;
function countTo(el, v) {
  const from = +(el.dataset.v || 0); el.dataset.v = v;
  if (reduce || from === v) { el.textContent = usd(v); return; }
  cancelAnimationFrame(countRaf);
  const t0 = performance.now();
  const step = now => { const p = Math.min(1, (now - t0) / 700), e = 1 - Math.pow(1 - p, 3); el.textContent = usd(Math.round(from + (v - from) * e)); if (p < 1) countRaf = requestAnimationFrame(step); };
  countRaf = requestAnimationFrame(step);
}
$('#terms').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; term = +b.dataset.m; [...$('#terms').children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); quote(); });
$('#claim').addEventListener('change', e => { $('#deduct').hidden = !e.target.checked; quote(); });
$('#deductible').addEventListener('input', quote);

/* ======================= booking ======================= */
let pick = { day: null, slot: null };
function seeded(n) { let x = Math.sin(n) * 10000; return x - Math.floor(x); }
function buildDays() {
  const box = $('#days'); box.innerHTML = '';
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  let added = 0;
  for (let k = 1; added < 9; k++) {
    const d = new Date(d0); d.setDate(d0.getDate() + k);
    if (d.getDay() === 0) continue;
    added++;
    const b = document.createElement('button'); b.type = 'button'; b.dataset.k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    b.setAttribute('aria-pressed', String(pick.day === b.dataset.k));
    const loc = lang === 'es' ? 'es-US' : 'en-US';
    b.innerHTML = `<small>${d.toLocaleDateString(loc, { weekday: 'short' })}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString(loc, { month: 'short' })}</small>`;
    b.addEventListener('click', () => { pick.day = b.dataset.k; pick.slot = null; buildDays(); buildSlots(); $('#eSlot').textContent = ''; });
    box.appendChild(b);
  }
}
function buildSlots() {
  const box = $('#slots'); box.innerHTML = '';
  [8, 10, 12, 14, 16].forEach((h, i) => {
    const b = document.createElement('button'); b.type = 'button';
    const full = pick.day ? seeded(+pick.day.replace(/-/g, '') + i * 7) < 0.3 : false;
    b.disabled = !pick.day || full;
    b.setAttribute('aria-pressed', String(pick.slot === h));
    b.innerHTML = `${fmtHour(h)}${full ? ` <small>${t('b.full')}</small>` : ''}`;
    b.addEventListener('click', () => { pick.slot = h; buildSlots(); $('#eSlot').textContent = ''; });
    box.appendChild(b);
  });
}
const digits = v => v.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
const fmtPhone = v => { const d = digits(v); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : v; };
$('#bPhone').addEventListener('blur', e => { e.target.value = fmtPhone(e.target.value); });
function err(id, input, msg) { $(id).textContent = msg || ''; if (input) { if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); } }
[['#bName', '#eName'], ['#bPhone', '#ePhone'], ['#bEmail', '#eEmail'], ['#bAddr', '#eAddr']].forEach(([i, e]) => $(i).addEventListener('input', () => err(e, $(i), '')));
$('#book').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#bName'), phone = $('#bPhone'), email = $('#bEmail'), addr = $('#bAddr');
  phone.value = fmtPhone(phone.value);
  const bad = [];
  if (!pick.day || !pick.slot) { err('#eSlot', null, t('e.slot')); bad.push($('#days button')); } else err('#eSlot', null, '');
  if (name.value.trim().length < 2) { err('#eName', name, t('e.name')); bad.push(name); } else err('#eName', name, '');
  if (digits(phone.value).length !== 10) { err('#ePhone', phone, t('e.phone')); bad.push(phone); } else err('#ePhone', phone, '');
  if (email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) { err('#eEmail', email, t('e.email')); bad.push(email); } else err('#eEmail', email, '');
  if (addr.value.trim().length < 6) { err('#eAddr', addr, t('e.address')); bad.push(addr); } else err('#eAddr', addr, '');
  if (bad.length) { $('#eLeft').textContent = t('e.left')(bad.length); bad[0].focus(); return; }
  $('#eLeft').textContent = '';
  const d = new Date(pick.day + 'T12:00:00');
  const when = `${d.toLocaleDateString(lang === 'es' ? 'es-US' : 'en-US', { weekday: 'long', month: 'short', day: 'numeric' })}, ${fmtHour(pick.slot)}`;
  $('#dText').textContent = t('d.text')(name.value.trim(), when);
  $('#dCode').textContent = 'HT-' + Math.floor(10000 + Math.random() * 89999);
  $('#book').hidden = true; const dn = $('#done'); dn.hidden = false; dn.focus();
});
$('#dAgain').addEventListener('click', () => { $('#done').hidden = true; $('#book').hidden = false; $('#book').reset(); pick = { day: null, slot: null }; buildDays(); buildSlots(); $('#bName').focus(); });

/* ======================= materials table ======================= */
function buildTable() {
  const tb = $('#mTable'); tb.innerHTML = '';
  const head = document.createElement('tr');
  t('mat.cols').forEach(c => { const th = document.createElement('th'); th.scope = 'col'; th.textContent = c; head.appendChild(th); });
  const thead = document.createElement('thead'); thead.appendChild(head); tb.appendChild(thead);
  const body = document.createElement('tbody');
  MATS.forEach(m => {
    const hot = Math.round(101 + (1 - m.colors[0].r) * 80);
    const tr = document.createElement('tr');
    tr.innerHTML = `<th scope="row"><img src="img/mat-${m.photo}.jpg" alt="" width="48" height="48" loading="lazy"><span></span></th><td>${usd(m.price, 2)}/sq ft</td><td>${m.life} yr</td><td></td><td><span class="heat" style="--h:rgb(${ironbow((hot - 70) / 110).join(',')})">${hot}°F</span></td>`;
    tr.querySelector('th span').textContent = m.name[lang];
    tr.children[3].textContent = m.rating[lang];
    body.appendChild(tr);
  });
  tb.appendChild(body);
}

/* ======================= language ======================= */
function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i]').forEach(el => { const v = t(el.dataset.i); if (typeof v === 'string') el.textContent = v; });
  document.querySelectorAll('#langs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  $('#langs').setAttribute('aria-label', t('langs'));
  $('#scene').setAttribute('aria-label', t('canvas'));
  $('#zIn').setAttribute('aria-label', t('v.in')); $('#zOut').setAttribute('aria-label', t('v.out'));
  const f = $('#facts'); f.innerHTML = ''; t('hero.facts').forEach(x => { const li = document.createElement('li'); li.textContent = x; f.appendChild(li); });
  buildSteps(); buildMats(); buildSizes(); buildDays(); buildSlots(); buildTable();
  $('#stormGo').textContent = studio.isStorming() ? t('h.running') : t('h.start');
  verdict(lastStorm);
  studio.setLang(() => lang);
  render();
}
document.querySelectorAll('#langs button').forEach(b => b.addEventListener('click', () => { lang = b.dataset.lang; localStorage.setItem('hailtight-lang', lang); applyLang(); }));

applyLang();
$('#hourOut').textContent = fmtHour(15);
$('#pitchOut').textContent = '6/12 · 27°';
if (qs.get('demo') === 'sample') setTimeout(() => studio.sample(), 900);
