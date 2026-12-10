/* Ganesh Fine Art - vector design editor. Developer: Ganesh Raykar */
(() => {
'use strict';
const NS = 'http://www.w3.org/2000/svg';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const el = (n, a = {}, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };

// ---------- state ----------
const stage = $('#stage'), view = $('#view'), art = $('#art'), ui = $('#ui'), gdefs = $('#gdefs'), pageEl = $('#page'), gridEl = $('#grid'), wrap = $('#canvas-wrap');
let doc = { page: { w: 1200, h: 800, bg: '#ffffff' }, objects: [] };
let sel = [];                       // selected top-level ids
let tool = 'select';
let cur = { fill: '#00a6a6', stroke: '#0b2f2f', sw: 2 };
let V = { tx: 40, ty: 40, z: 1 };
let snapOn = false, gridOn = false;
let clip = null, hist = [], redo = [], uidN = 0, drag = null, pen = null, spaceDown = false;
const ptrs = new Map();
const HK = {};                      // extension hooks (node edit, shaping, CMYK)
const uid = () => 'o' + (++uidN) + Math.floor(Math.random() * 1e4).toString(36);
const clone = o => JSON.parse(JSON.stringify(o));
const byId = id => doc.objects.find(o => o.id === id);
const selObjs = () => sel.map(byId).filter(Boolean);
function findObj(id, list = doc.objects) { for (const o of list) { if (o.id === id) return o; if (o.children) { const r = findObj(id, o.children); if (r) return r; } } return null; }
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); }
const snap = v => snapOn ? Math.round(v / 10) * 10 : v;

// ---------- object factory ----------
function mk(type, x, y, w, h, extra = {}) {
  return Object.assign({
    id: uid(), type, x, y, w: Math.max(1, w), h: Math.max(1, h), rot: 0, fx: 1, fy: 1,
    fill: cur.fill, fillOn: true, grad: false, fill2: '#1565c0', gangle: 45,
    stroke: cur.stroke, strokeOn: true, sw: cur.sw, dash: '', op: 100, r: 0, hidden: false, locked: false
  }, extra);
}
function mkPath(abs, extra = {}) {
  const xs = abs.map(p => p[0]), ys = abs.map(p => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0);
  return mk('path', x0, y0, w, h, Object.assign({ pts: abs.map(p => [(p[0] - x0) / w, (p[1] - y0) / h]), smooth: false, closed: false, fillOn: false }, extra));
}
const NAMES = { rect: 'Rectangle', ellipse: 'Ellipse', polygon: 'Polygon', path: 'Curve', text: 'Text', image: 'Image', group: 'Group' };

// ---------- rendering ----------
const xform = o => {
  const cx = o.w / 2, cy = o.h / 2;
  return `translate(${o.x} ${o.y}) rotate(${o.rot || 0} ${cx} ${cy}) translate(${cx} ${cy}) scale(${o.fx || 1} ${o.fy || 1}) translate(${-cx} ${-cy})`;
};
function gradDef(o) {
  const a = (o.gangle || 0) * Math.PI / 180, dx = Math.cos(a) / 2, dy = Math.sin(a) / 2;
  const g = el('linearGradient', { id: 'g_' + o.id, x1: .5 - dx, y1: .5 - dy, x2: .5 + dx, y2: .5 + dy }, gdefs);
  el('stop', { offset: 0, 'stop-color': o.fill }, g); el('stop', { offset: 1, 'stop-color': o.fill2 }, g);
}
function style(e, o) {
  e.setAttribute('fill', o.fillOn ? (o.grad ? `url(#g_${o.id})` : o.fill) : 'none');
  e.setAttribute('stroke', o.strokeOn && o.sw > 0 ? o.stroke : 'none');
  e.setAttribute('stroke-width', o.sw);
  e.setAttribute('stroke-linejoin', 'round'); e.setAttribute('stroke-linecap', 'round');
  if (o.dash) e.setAttribute('stroke-dasharray', o.dash);
}
function subD(s, w, h) {
  const N = s.nodes, n = N.length; if (n < 2) return '';
  const q = p => (p[0] * w) + ' ' + (p[1] * h);
  let d = 'M' + q(N[0].p);
  const segs = s.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = N[i], b = N[(i + 1) % n];
    d += (!a.o && !b.i) ? 'L' + q(b.p) : 'C' + q(a.o || a.p) + ' ' + q(b.i || b.p) + ' ' + q(b.p);
  }
  return d + (s.closed ? 'Z' : '');
}
function pathD(o) {
  if (o.subs) return o.subs.map(s => subD(s, o.w, o.h)).join('');
  const P = o.pts.map(p => [p[0] * o.w, p[1] * o.h]), n = P.length;
  if (n < 2) return '';
  if (!o.smooth || n < 3) return 'M' + P.map(p => p.join(' ')).join('L') + (o.closed ? 'Z' : '');
  const g = i => o.closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))];
  let d = `M${P[0][0]} ${P[0][1]}`;
  const segs = o.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    d += `C${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]} ${p2[1]}`;
  }
  return d + (o.closed ? 'Z' : '');
}
function polyPts(o) {
  const n = Math.max(3, o.sides | 0 || 5), pts = [], steps = o.star ? n * 2 : n;
  for (let i = 0; i < steps; i++) {
    const a = -Math.PI / 2 + i * 2 * Math.PI / steps, r = o.star && i % 2 ? (o.inner || .45) * .5 : .5;
    pts.push(`${(.5 + Math.cos(a) * r) * o.w},${(.5 + Math.sin(a) * r) * o.h}`);
  }
  return pts.join(' ');
}
function content(o) {
  let e;
  switch (o.type) {
    case 'rect': e = el('rect', { width: o.w, height: o.h, rx: Math.min(o.r || 0, o.w / 2, o.h / 2) }); break;
    case 'ellipse': e = el('ellipse', { cx: o.w / 2, cy: o.h / 2, rx: o.w / 2, ry: o.h / 2 }); break;
    case 'polygon': e = el('polygon', { points: polyPts(o) }); break;
    case 'path': e = el('path', { d: pathD(o) }); if (o.subs) e.setAttribute('fill-rule', 'evenodd'); break;
    case 'image': e = el('image', { width: o.w, height: o.h, preserveAspectRatio: 'none' }); e.setAttribute('href', o.href); return e;
    case 'text': {
      e = el('text', { 'font-family': o.ff || 'Arial', 'font-size': o.fs || 48, 'font-weight': o.bold ? 700 : 400, 'font-style': o.italic ? 'italic' : 'normal', 'data-tid': o.id });
      (o.text || ' ').split('\n').forEach((ln, i) => { const t = el('tspan', { x: 0, y: (i + 1) * (o.fs || 48) * 1.2 }, e); t.textContent = ln || ' '; });
      if (o.tx !== undefined) e.setAttribute('transform', `translate(${o.tx} ${o.ty})`);
      break;
    }
    case 'group': {
      e = el('g', { transform: `scale(${o.w / o.base.w} ${o.h / o.base.h})` });
      o.children.forEach(c => { const g = el('g', { transform: xform(c) }, e); g.appendChild(content(c)); });
      return e;
    }
  }
  style(e, o); return e;
}
function defsFor(o) { if (o.grad) gradDef(o); (o.children || []).forEach(defsFor); }
function buildNode(o) {
  const g = el('g', { 'data-id': o.id, transform: xform(o), opacity: o.op / 100 });
  if (o.hidden) g.setAttribute('display', 'none');
  if (o.locked) g.setAttribute('pointer-events', 'none');
  g.appendChild(content(o)); return g;
}
function render() {
  gdefs.innerHTML = ''; art.innerHTML = '';
  pageEl.setAttribute('width', doc.page.w); pageEl.setAttribute('height', doc.page.h); pageEl.setAttribute('fill', doc.page.bg);
  gridEl.setAttribute('width', doc.page.w); gridEl.setAttribute('height', doc.page.h);
  doc.objects.forEach(o => { defsFor(o); art.appendChild(buildNode(o)); });
  // measure text
  $$('#art text[data-tid]').forEach(t => {
    const o = findObj(t.dataset.tid); if (!o) return;
    let bb; try { bb = t.getBBox(); } catch (e) { return; }
    if (!bb.width) return;
    t.setAttribute('transform', `translate(${-bb.x} ${-bb.y})`);
    o.tx = -bb.x; o.ty = -bb.y;
    if (Math.abs(o.w - bb.width) > .5 || Math.abs(o.h - bb.height) > .5) {
      o.w = bb.width; o.h = bb.height;
      const top = byId(o.id); if (top) { const g = art.querySelector(`[data-id="${o.id}"]`); if (g) g.setAttribute('transform', xform(o)); }
    }
  });
  drawUI(); renderLayers(); syncPanel();
}

// ---------- selection overlay ----------
const HANDLES = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
function drawUI() {
  ui.innerHTML = '';
  if (HK.drawUI && HK.drawUI()) return;
  const objs = selObjs(); if (!objs.length) return;
  const k = 1 / V.z;
  if (objs.length === 1) {
    const o = objs[0], g = el('g', { transform: `translate(${o.x + o.w / 2} ${o.y + o.h / 2}) rotate(${o.rot || 0})` }, ui);
    el('rect', { x: -o.w / 2, y: -o.h / 2, width: o.w, height: o.h, fill: 'none', stroke: '#00a6a6', 'stroke-width': 1.5 * k, 'stroke-dasharray': `${5 * k} ${4 * k}` }, g);
    if (o.locked) return;
    const s = 6 * k;
    HANDLES.forEach(h => {
      if (o.type === 'text' && h[0] && !h[1]) return;
      const r = el('rect', { x: h[0] * o.w / 2 - s, y: h[1] * o.h / 2 - s, width: s * 2, height: s * 2, class: 'handle', 'stroke-width': 1.5 * k, 'data-h': h.join(',') }, g);
      r.style.cursor = 'nwse-resize';
    });
    el('line', { x1: 0, y1: -o.h / 2, x2: 0, y2: -o.h / 2 - 24 * k, stroke: '#00c853', 'stroke-width': 1.5 * k }, g);
    el('circle', { cx: 0, cy: -o.h / 2 - 24 * k, r: 7 * k, class: 'rotate', 'stroke-width': 1.5 * k, 'data-h': 'rot' }, g);
  } else {
    objs.forEach(o => { const b = aabb(o); el('rect', { x: b.x, y: b.y, width: b.w, height: b.h, fill: 'none', stroke: '#00a6a6', 'stroke-width': 1.2 * k, 'stroke-dasharray': `${4 * k} ${3 * k}` }, ui); });
    const b = bbox(objs); el('rect', { x: b.x, y: b.y, width: b.w, height: b.h, fill: 'none', stroke: '#00c853', 'stroke-width': 1.5 * k }, ui);
  }
}
function aabb(o) {
  const a = (o.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const x = i * o.w / 2, y = j * o.h / 2; return [cx + x * c - y * s, cy + x * s + y * c]; });
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
function bbox(objs) {
  const bs = objs.map(aabb), x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y));
  return { x, y, w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y };
}

// ---------- history / persistence ----------
const state = () => JSON.stringify({ v: 1, page: doc.page, objects: doc.objects });
function commit() {
  hist.push(state()); if (hist.length > 40) hist.shift(); redo = [];
  try { localStorage.setItem('gfa-autosave', hist[hist.length - 1]); } catch (e) { }
}
function load(s, keepHist) {
  const d = typeof s === 'string' ? JSON.parse(s) : s;
  doc = { page: d.page, objects: d.objects }; sel = [];
  uidN += 1000; render(); syncPage();
}
function undo() { if (hist.length < 2) return; redo.push(hist.pop()); load(hist[hist.length - 1]); }
function redoF() { if (!redo.length) return; const s = redo.pop(); hist.push(s); load(s); }

// ---------- view ----------
function applyView() { view.setAttribute('transform', `translate(${V.tx} ${V.ty}) scale(${V.z})`); $('#z-label').textContent = Math.round(V.z * 100) + '%'; drawUI(); }
function zoomAt(f, cx, cy) {
  const z = Math.max(.05, Math.min(32, V.z * f)), r = z / V.z;
  V.tx = cx - (cx - V.tx) * r; V.ty = cy - (cy - V.ty) * r; V.z = z; applyView();
}
function fit() {
  const r = wrap.getBoundingClientRect(), z = Math.min((r.width - 60) / doc.page.w, (r.height - 60) / doc.page.h);
  V.z = Math.max(.05, z); V.tx = (r.width - doc.page.w * V.z) / 2; V.ty = (r.height - doc.page.h * V.z) / 2; applyView();
}
function world(e) { const r = stage.getBoundingClientRect(); return [(e.clientX - r.left - V.tx) / V.z, (e.clientY - r.top - V.ty) / V.z]; }

// ---------- tools ----------
function setTool(t) {
  tool = t; $$('#tools button').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  stage.classList.toggle('crosshair', !['select', 'hand', 'eraser', 'eyedropper', 'node'].includes(t));
  stage.classList.toggle('hand', t === 'hand');
  if (t !== 'pen') cancelPen();
  if (HK.tool) HK.tool(t);
  $('#s-info').textContent = { pen: 'Pen: click to add points, double-click / Enter to finish, Esc to cancel', select: 'Select: click, drag to marquee, Shift to add' }[t] || t;
}
$$('#tools button').forEach(b => b.onclick = () => setTool(b.dataset.tool));

function finishCreate(o) { doc.objects.push(o); sel = [o.id]; setTool('select'); render(); commit(); }
function cancelPen() { pen = null; ui.querySelectorAll('.penprev').forEach(n => n.remove()); }
function drawPen(mx, my) {
  ui.innerHTML = ''; if (!pen) return;
  const pts = pen.pts.concat(mx !== undefined ? [[mx, my]] : []);
  const e = el('path', { d: 'M' + pts.map(p => p.join(' ')).join('L'), fill: 'none', stroke: '#00c853', 'stroke-width': 2 / V.z, class: 'penprev' }, ui);
  pen.pts.forEach(p => el('circle', { cx: p[0], cy: p[1], r: 4 / V.z, fill: '#fff', stroke: '#00a6a6', 'stroke-width': 1 / V.z }, ui));
}
function finishPen(close) {
  if (!pen) return; const pts = pen.pts; cancelPen();
  if (pts.length < 2) { render(); return; }
  finishCreate(mkPath(pts, { smooth: false, closed: !!close, fillOn: !!close }));
}
function simplify(pts, d) { const out = [pts[0]]; for (const p of pts) { const l = out[out.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) >= d) out.push(p); } const l = pts[pts.length - 1]; if (out[out.length - 1] !== l) out.push(l); return out; }

// ---------- pointer handling ----------
stage.addEventListener('pointerdown', e => {
  stage.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 2) { drag = { type: 'pinch', d: pdist(), c: pmid() }; return; }
  const [x, y] = world(e), h = e.target.dataset && e.target.dataset.h;
  const pan = tool === 'hand' || spaceDown || e.button === 1;
  if (pan) { drag = { type: 'pan', sx: e.clientX, sy: e.clientY, tx: V.tx, ty: V.ty }; return; }

  if (HK.down && HK.down(e, x, y)) return;
  if (tool === 'select') {
    if (h) {
      const o = selObjs()[0];
      drag = { type: h === 'rot' ? 'rotate' : 'resize', h: h === 'rot' ? null : h.split(',').map(Number), o, o0: clone(o) };
      return;
    }
    const tg = e.target.closest && e.target.closest('[data-id]');
    if (tg && art.contains(tg)) {
      const id = tg.dataset.id;
      if (e.shiftKey) { sel = sel.includes(id) ? sel.filter(s => s !== id) : sel.concat(id); }
      else if (!sel.includes(id)) sel = [id];
      drag = { type: 'move', sx: x, sy: y, orig: selObjs().map(o => [o, o.x, o.y]), moved: false };
      drawUI(); renderLayers(); syncPanel();
    } else {
      if (!e.shiftKey) sel = [];
      drag = { type: 'marquee', sx: x, sy: y, base: sel.slice() }; drawUI(); renderLayers(); syncPanel();
    }
    return;
  }
  if (tool === 'eraser') {
    const tg = e.target.closest && e.target.closest('[data-id]');
    if (tg && art.contains(tg)) { doc.objects = doc.objects.filter(o => o.id !== tg.dataset.id); sel = []; render(); commit(); }
    return;
  }
  if (tool === 'eyedropper') {
    const tg = e.target.closest && e.target.closest('[data-id]');
    if (tg && art.contains(tg)) {
      const o = byId(tg.dataset.id);
      cur = { fill: o.fill, stroke: o.stroke, sw: o.sw };
      selObjs().forEach(s => { s.fill = o.fill; s.stroke = o.stroke; s.sw = o.sw; s.fillOn = o.fillOn; s.strokeOn = o.strokeOn; });
      render(); commit(); toast('Style picked: ' + o.fill);
    }
    return;
  }
  if (tool === 'pen') {
    const p = [snap(x), snap(y)];
    if (!pen) pen = { pts: [p] };
    else {
      const f = pen.pts[0];
      if (pen.pts.length > 2 && Math.hypot(p[0] - f[0], p[1] - f[1]) < 10 / V.z) { finishPen(true); return; }
      pen.pts.push(p);
    }
    drawPen(); return;
  }
  if (tool === 'text') {
    const o = mk('text', snap(x), snap(y), 10, 10, { text: 'Text', ff: 'Arial', fs: 48, bold: false, italic: false, fill: cur.fill, strokeOn: false });
    finishCreate(o); $('#d-text').open = true; setTimeout(() => { const t = $('#p-text'); t.focus(); t.select(); }, 30); return;
  }
  if (tool === 'pencil') { drag = { type: 'pencil', pts: [[x, y]] }; return; }
  // shape creation
  drag = { type: 'create', sx: snap(x), sy: snap(y), o: null };
});
stage.addEventListener('pointermove', e => {
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  const [x, y] = world(e); $('#s-coords').textContent = Math.round(x) + ', ' + Math.round(y);
  if (tool === 'pen' && pen && !drag) drawPen(snap(x), snap(y));
  if (!drag) return;
  const d = drag;
  if (d.type === 'ext') { if (d.move) d.move(e, x, y); return; }
  if (d.type === 'pinch') {
    if (ptrs.size < 2) return;
    const nd = pdist(), c = pmid(), r = stage.getBoundingClientRect();
    zoomAt(nd / d.d, c[0] - r.left, c[1] - r.top);
    V.tx += c[0] - d.c[0]; V.ty += c[1] - d.c[1]; d.d = nd; d.c = c; applyView(); return;
  }
  if (d.type === 'pan') { V.tx = d.tx + e.clientX - d.sx; V.ty = d.ty + e.clientY - d.sy; applyView(); return; }
  if (d.type === 'move') {
    let dx = x - d.sx, dy = y - d.sy; if (Math.abs(dx) + Math.abs(dy) > 2 / V.z) d.moved = true;
    d.orig.forEach(([o, ox, oy]) => { if (o.locked) return; o.x = snap(ox + dx); o.y = snap(oy + dy); const g = art.querySelector(`[data-id="${o.id}"]`); if (g) g.setAttribute('transform', xform(o)); });
    drawUI(); syncPos(); return;
  }
  if (d.type === 'marquee') {
    const x0 = Math.min(d.sx, x), y0 = Math.min(d.sy, y), w = Math.abs(x - d.sx), h = Math.abs(y - d.sy);
    drawUI(); el('rect', { x: x0, y: y0, width: w, height: h, fill: '#00a6a620', stroke: '#00a6a6', 'stroke-width': 1 / V.z }, ui);
    d.box = { x: x0, y: y0, w, h }; return;
  }
  if (d.type === 'rotate') {
    const o = d.o, a = Math.atan2(y - (o.y + o.h / 2), x - (o.x + o.w / 2)) * 180 / Math.PI + 90;
    o.rot = Math.round(e.shiftKey ? Math.round(a / 15) * 15 : a); refreshObj(o); return;
  }
  if (d.type === 'resize') {
    const o = d.o, o0 = d.o0, [sx, sy] = d.h, a = (o0.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const R = (u, v) => [u * c - v * s, u * s + v * c];
    const cx0 = o0.x + o0.w / 2, cy0 = o0.y + o0.h / 2, [ax, ay] = R(-sx * o0.w / 2, -sy * o0.h / 2), anc = [cx0 + ax, cy0 + ay];
    const px = x - anc[0], py = y - anc[1], lx = px * c + py * s, ly = -px * s + py * c;
    let nw = sx ? Math.max(1, sx * lx) : o0.w, nh = sy ? Math.max(1, sy * ly) : o0.h;
    if ((e.shiftKey || o.type === 'text') && sx && sy) { const k = Math.max(nw / o0.w, nh / o0.h); nw = o0.w * k; nh = o0.h * k; }
    const [ox, oy] = R(sx * nw / 2, sy * nh / 2), cx = anc[0] + ox, cy = anc[1] + oy;
    o.w = nw; o.h = nh; o.x = cx - nw / 2; o.y = cy - nh / 2;
    if (o.type === 'text') { o.fs = Math.max(4, o0.fs * nh / o0.h); }
    render(); return;
  }
  if (d.type === 'pencil') {
    d.pts.push([x, y]); ui.innerHTML = '';
    el('path', { d: 'M' + d.pts.map(p => p.join(' ')).join('L'), fill: 'none', stroke: cur.stroke, 'stroke-width': cur.sw / 1, 'stroke-linecap': 'round' }, ui); return;
  }
  if (d.type === 'create') {
    let x1 = snap(x), y1 = snap(y), x0 = d.sx, y0 = d.sy;
    if (tool === 'line') {
      if (e.shiftKey) { if (Math.abs(x1 - x0) > Math.abs(y1 - y0)) y1 = y0; else x1 = x0; }
      if (Math.hypot(x1 - x0, y1 - y0) < 2) return;
      d.o = d.o || mkPath([[x0, y0], [x1, y1]]);
      Object.assign(d.o, mkPath([[x0, y0], [x1, y1]], { id: d.o.id }));
      d.o.fillOn = false; drawTemp(d.o); return;
    }
    if (e.shiftKey) { const m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + m * Math.sign(x1 - x0 || 1); y1 = y0 + m * Math.sign(y1 - y0 || 1); }
    const bx = Math.min(x0, x1), by = Math.min(y0, y1), bw = Math.abs(x1 - x0), bh = Math.abs(y1 - y0);
    if (!d.o) {
      const kind = tool === 'rect' ? 'rect' : tool === 'ellipse' ? 'ellipse' : 'polygon';
      d.o = mk(kind, bx, by, bw, bh, tool === 'polygon' ? { sides: 6 } : tool === 'star' ? { sides: 5, star: true, inner: .45 } : {});
    }
    Object.assign(d.o, { x: bx, y: by, w: Math.max(1, bw), h: Math.max(1, bh) }); drawTemp(d.o);
  }
});
function drawTemp(o) { ui.innerHTML = ''; defsFor(o); const g = el('g', { transform: xform(o) }, ui); g.appendChild(content(o)); }
function pdist() { const [a, b] = [...ptrs.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; }
function pmid() { const [a, b] = [...ptrs.values()]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
function endPtr(e) {
  ptrs.delete(e.pointerId); const d = drag; if (!d) return;
  if (d.type === 'pinch') { if (ptrs.size < 2) drag = null; return; }
  drag = null;
  if (d.type === 'ext') { if (d.up) d.up(e); return; }
  if (d.type === 'move') { if (d.moved) { render(); commit(); } else { drawUI(); } }
  else if (d.type === 'resize' || d.type === 'rotate') { render(); commit(); }
  else if (d.type === 'marquee') {
    if (d.box && (d.box.w > 2 || d.box.h > 2)) {
      const b = d.box; const hit = doc.objects.filter(o => { if (o.hidden || o.locked) return false; const a = aabb(o); return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }).map(o => o.id);
      sel = [...new Set(d.base.concat(hit))];
    }
    render();
  }
  else if (d.type === 'pencil') {
    ui.innerHTML = '';
    if (d.pts.length > 2) finishCreate(mkPath(simplify(d.pts, 3 / V.z), { smooth: true }));
  }
  else if (d.type === 'create') {
    ui.innerHTML = '';
    let o = d.o;
    if (!o || (o.w < 3 && o.h < 3 && tool !== 'line')) { // tap: default size
      if (tool === 'line') return;
      const kind = tool === 'rect' ? 'rect' : tool === 'ellipse' ? 'ellipse' : 'polygon';
      o = mk(kind, d.sx - 60, d.sy - 60, 120, 120, tool === 'polygon' ? { sides: 6 } : tool === 'star' ? { sides: 5, star: true, inner: .45 } : {});
    }
    finishCreate(o);
  }
}
stage.addEventListener('pointerup', endPtr); stage.addEventListener('pointercancel', endPtr);
stage.addEventListener('dblclick', e => {
  if (HK.dbl && HK.dbl(e)) return;
  if (tool === 'pen') { if (pen && pen.pts.length > 1) pen.pts.pop(); finishPen(false); return; }
  if (tool === 'select') { const tg = e.target.closest && e.target.closest('[data-id]'); if (tg) { const o = byId(tg.dataset.id); if (o && o.type === 'text') { $('#d-text').open = true; $('#p-text').focus(); } } }
});
stage.addEventListener('wheel', e => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top); }, { passive: false });

function refreshObj(o) { const g = art.querySelector(`[data-id="${o.id}"]`); if (g) g.setAttribute('transform', xform(o)); drawUI(); syncPos(); }

// ---------- panel ----------
const FIELDS = [['#p-x', 'x', 'n'], ['#p-y', 'y', 'n'], ['#p-w', 'w', 'n'], ['#p-h', 'h', 'n'], ['#p-rot', 'rot', 'n'],
['#p-fill', 'fill', 's'], ['#p-fillOn', 'fillOn', 'b'], ['#p-grad', 'grad', 'b'], ['#p-fill2', 'fill2', 's'], ['#p-gangle', 'gangle', 'n'],
['#p-stroke', 'stroke', 's'], ['#p-strokeOn', 'strokeOn', 'b'], ['#p-sw', 'sw', 'n'], ['#p-dash', 'dash', 's'], ['#p-op', 'op', 'n'],
['#p-r', 'r', 'n'], ['#p-sides', 'sides', 'n'], ['#p-star', 'star', 'b'], ['#p-inner', 'inner', 'n'], ['#p-smooth', 'smooth', 'b'], ['#p-closed', 'closed', 'b'],
['#p-text', 'text', 's'], ['#p-ff', 'ff', 's'], ['#p-fs', 'fs', 'n'], ['#p-bold', 'bold', 'b'], ['#p-italic', 'italic', 'b']];
let syncing = false;
function syncPos() { const o = selObjs()[0]; if (!o) return; syncing = true; $('#p-x').value = Math.round(o.x); $('#p-y').value = Math.round(o.y); $('#p-w').value = Math.round(o.w); $('#p-h').value = Math.round(o.h); $('#p-rot').value = Math.round(o.rot || 0); syncing = false; }
function syncPanel() {
  syncing = true; const o = selObjs()[0];
  FIELDS.forEach(([s, k, t]) => { const i = $(s); i.disabled = !o; if (!o) return; const v = o[k]; if (t === 'b') i.checked = !!v; else if (v !== undefined) i.value = typeof v === 'number' ? Math.round(v * 100) / 100 : v; });
  $('#d-shape').style.display = o && (['rect', 'polygon'].includes(o.type) || (o.type === 'path' && !o.subs)) ? '' : 'none';
  $('#d-text').style.display = o && o.type === 'text' ? '' : 'none';
  $$('#d-shape .row').forEach(r => { const f = r.querySelector('input'); const id = f && f.id; r.style.display = !o ? '' : (o.type === 'rect' ? id === 'p-r' : o.type === 'polygon' ? ['p-sides', 'p-star'].includes(id) : id === 'p-smooth'); });
  if (o && o.type === 'polygon') $$('#d-shape .row').forEach(r => { if (r.querySelector('#p-star')) r.style.display = ''; });
  if (HK.sync) HK.sync(o);
  syncing = false;
}
FIELDS.forEach(([s, k, t]) => {
  const i = $(s);
  i.addEventListener('input', () => {
    if (syncing) return;
    const v = t === 'b' ? i.checked : t === 'n' ? parseFloat(i.value) : i.value;
    if (t === 'n' && isNaN(v)) return;
    const os = selObjs(); if (!os.length) return;
    os.forEach(o => {
      if (['w', 'h'].includes(k) && o.type === 'text') return;
      o[k] = (k === 'w' || k === 'h') ? Math.max(1, v) : v;
      if (k === 'fill' && !o.fillOn) o.fillOn = true;
      if (k === 'stroke' && !o.strokeOn) o.strokeOn = true;
    });
    if (k === 'fill') cur.fill = v; if (k === 'stroke') cur.stroke = v; if (k === 'sw') cur.sw = v;
    render();
  });
  i.addEventListener('change', () => { if (!syncing && selObjs().length) commit(); });
});
function syncPage() { $('#pg-w').value = doc.page.w; $('#pg-h').value = doc.page.h; $('#pg-bg').value = doc.page.bg; }
['#pg-w', '#pg-h'].forEach(s => $(s).addEventListener('change', () => { doc.page.w = Math.max(16, +$('#pg-w').value || 16); doc.page.h = Math.max(16, +$('#pg-h').value || 16); render(); fit(); commit(); }));
$('#pg-bg').addEventListener('input', e => { doc.page.bg = e.target.value; render(); });
$('#pg-bg').addEventListener('change', commit);
$('#pg-preset').onchange = e => { if (!e.target.value) return; const [w, h] = e.target.value.split('x').map(Number); doc.page.w = w; doc.page.h = h; syncPage(); render(); fit(); commit(); };
$('#pg-swap').onclick = () => { [doc.page.w, doc.page.h] = [doc.page.h, doc.page.w]; syncPage(); render(); fit(); commit(); };

function renderLayers() {
  const ul = $('#layers'); ul.innerHTML = '';
  [...doc.objects].reverse().forEach(o => {
    const li = document.createElement('li'); li.className = sel.includes(o.id) ? 'sel' : '';
    li.innerHTML = `<span>${o.name || NAMES[o.type] || o.type}${o.type === 'text' ? ': ' + (o.text || '').slice(0, 14) : ''}</span>`;
    const eye = document.createElement('button'); eye.textContent = o.hidden ? '◌' : '\u{1F441}'; eye.title = 'Show / hide';
    const lock = document.createElement('button'); lock.textContent = o.locked ? '\u{1F512}' : '\u{1F513}'; lock.title = 'Lock / unlock';
    eye.onclick = ev => { ev.stopPropagation(); o.hidden = !o.hidden; render(); commit(); };
    lock.onclick = ev => { ev.stopPropagation(); o.locked = !o.locked; render(); commit(); };
    li.onclick = ev => { sel = ev.shiftKey ? [...new Set(sel.concat(o.id))] : [o.id]; render(); };
    li.append(eye, lock); ul.appendChild(li);
  });
}

// ---------- arrange / actions ----------
function remap(o) { o.id = uid(); (o.children || []).forEach(remap); return o; }
function act(a) {
  const os = selObjs(), list = doc.objects;
  const need = () => os.length || (toast('Select an object first'), false);
  switch (a) {
    case 'selall': sel = list.filter(o => !o.hidden && !o.locked).map(o => o.id); render(); return;
    case 'clip': pasteClip(); return;
    case 'front': if (!need()) return; doc.objects = list.filter(o => !sel.includes(o.id)).concat(list.filter(o => sel.includes(o.id))); break;
    case 'back': if (!need()) return; doc.objects = list.filter(o => sel.includes(o.id)).concat(list.filter(o => !sel.includes(o.id))); break;
    case 'fwd': if (!need()) return; for (let i = list.length - 2; i >= 0; i--) if (sel.includes(list[i].id) && !sel.includes(list[i + 1].id)) [list[i], list[i + 1]] = [list[i + 1], list[i]]; break;
    case 'bwd': if (!need()) return; for (let i = 1; i < list.length; i++) if (sel.includes(list[i].id) && !sel.includes(list[i - 1].id)) [list[i], list[i - 1]] = [list[i - 1], list[i]]; break;
    case 'del': if (!need()) return; doc.objects = list.filter(o => !sel.includes(o.id)); sel = []; break;
    case 'dup': { if (!need()) return; const cp = os.map(o => { const c = remap(clone(o)); c.x += 20; c.y += 20; return c; }); doc.objects.push(...cp); sel = cp.map(c => c.id); break; }
    case 'flipx': if (!need()) return; os.forEach(o => o.fx = -(o.fx || 1)); break;
    case 'flipy': if (!need()) return; os.forEach(o => o.fy = -(o.fy || 1)); break;
    case 'group': {
      if (os.length < 2) return toast('Select two or more objects');
      groupObjs(list.filter(o => sel.includes(o.id))); break;
    }
    case 'ungroup': {
      const gs = os.filter(o => o.type === 'group'); if (!gs.length) return toast('Select a group');
      const out = [];
      gs.forEach(g => {
        const sx = g.w / g.base.w, sy = g.h / g.base.h, a = (g.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), gx = g.x + g.w / 2, gy = g.y + g.h / 2;
        g.children.forEach(k => {
          let ux = ((k.x + k.w / 2) * sx - g.w / 2) * (g.fx || 1), uy = ((k.y + k.h / 2) * sy - g.h / 2) * (g.fy || 1);
          const cx = gx + ux * c - uy * s, cy = gy + ux * s + uy * c;
          k.w *= sx; k.h *= sy; k.x = cx - k.w / 2; k.y = cy - k.h / 2; k.rot = (k.rot || 0) * ((g.fx || 1) * (g.fy || 1)) + (g.rot || 0);
          k.fx = (k.fx || 1) * (g.fx || 1); k.fy = (k.fy || 1) * (g.fy || 1); if (k.type === 'text') k.fs *= sy; if (k.children) { /* nested group stays scaled by base */ }
          out.push(k);
        });
      });
      const at = Math.max(...gs.map(g => doc.objects.indexOf(g)));
      doc.objects = doc.objects.filter(o => !gs.includes(o)); doc.objects.splice(Math.min(at, doc.objects.length), 0, ...out); sel = out.map(o => o.id); break;
    }
    default: if (a.startsWith('al-') || a.startsWith('dist-')) { if (!need()) return; align(a, os); break; } return;
  }
  render(); commit();
}
function groupObjs(ordered) {     // ordered = top-level objects in z-order
  const list = doc.objects, b = bbox(ordered), at = list.indexOf(ordered[ordered.length - 1]) - ordered.length + 1;
  const kids = ordered.map(o => { const c = clone(o); c.x -= b.x; c.y -= b.y; return c; });
  const g = mk('group', b.x, b.y, b.w, b.h, { children: kids, base: { w: b.w, h: b.h }, fillOn: false, strokeOn: false });
  doc.objects = list.filter(o => !ordered.includes(o)); doc.objects.splice(Math.max(0, Math.min(at, doc.objects.length)), 0, g); sel = [g.id];
  return g;
}
function align(a, os) {
  const B = os.length > 1 ? bbox(os) : { x: 0, y: 0, w: doc.page.w, h: doc.page.h };
  if (a.startsWith('dist-')) {
    if (os.length < 3) return toast('Select 3+ objects to distribute');
    const hz = a === 'dist-h', s = [...os].sort((p, q) => hz ? aabb(p).x - aabb(q).x : aabb(p).y - aabb(q).y);
    const tot = s.reduce((t, o) => t + (hz ? aabb(o).w : aabb(o).h), 0), gap = ((hz ? B.w : B.h) - tot) / (s.length - 1);
    let pos = hz ? B.x : B.y; s.forEach(o => { const b = aabb(o); if (hz) { o.x += pos - b.x; pos += b.w + gap; } else { o.y += pos - b.y; pos += b.h + gap; } }); return;
  }
  os.forEach(o => {
    const b = aabb(o);
    if (a === 'al-l') o.x += B.x - b.x; if (a === 'al-r') o.x += B.x + B.w - b.x - b.w; if (a === 'al-c') o.x += B.x + B.w / 2 - b.x - b.w / 2;
    if (a === 'al-t') o.y += B.y - b.y; if (a === 'al-b') o.y += B.y + B.h - b.y - b.h; if (a === 'al-m') o.y += B.y + B.h / 2 - b.y - b.h / 2;
  });
}
$$('#panel [data-act]').forEach(b => b.onclick = () => act(b.dataset.act));
function copy(cut) { const os = selObjs(); if (!os.length) return; clip = clone(os); if (cut) act('del'); toast(cut ? 'Cut' : 'Copied'); }
function pasteClip() { if (!clip) return toast('Nothing copied'); const cp = clone(clip).map(o => { remap(o); o.x += 20; o.y += 20; return o; }); clip = clone(cp); doc.objects.push(...cp); sel = cp.map(o => o.id); render(); commit(); }

// ---------- top bar ----------
$('#b-new').onclick = () => { if (doc.objects.length && !confirm('Start a new design? Unsaved work will be lost.')) return; doc = { page: { w: 1200, h: 800, bg: '#ffffff' }, objects: [] }; sel = []; hist = []; render(); syncPage(); fit(); commit(); };
$('#b-undo').onclick = undo; $('#b-redo').onclick = redoF;
$('#b-zin').onclick = () => { const r = stage.getBoundingClientRect(); zoomAt(1.25, r.width / 2, r.height / 2); };
$('#b-zout').onclick = () => { const r = stage.getBoundingClientRect(); zoomAt(.8, r.width / 2, r.height / 2); };
$('#z-label').onclick = fit;
$('#b-grid').onclick = e => { gridOn = !gridOn; gridEl.setAttribute('display', gridOn ? 'inline' : 'none'); e.target.classList.toggle('on', gridOn); };
$('#b-snap').onclick = e => { snapOn = !snapOn; e.target.classList.toggle('on', snapOn); };
$('#b-panel').onclick = () => $('#panel').classList.toggle('open');
$('#b-save').onclick = saveProject; $('#b-export').onclick = () => $('#exp-modal').hidden = false;
$('#b-open').onclick = () => $('#f-open').click(); $('#b-import').onclick = () => $('#f-import').click();
$('#f-open').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { load(await f.text()); hist = []; commit(); fit(); toast('Opened ' + f.name); } catch (x) { toast('Not a valid .gfa file'); } e.target.value = ''; };
$('#f-import').onchange = e => {
  const f = e.target.files[0]; if (!f) return; const rd = new FileReader();
  rd.onload = () => { const im = new Image(); im.onload = () => {
    const k = Math.min(1, doc.page.w * .6 / im.naturalWidth, doc.page.h * .6 / im.naturalHeight), w = im.naturalWidth * k || 300, h = im.naturalHeight * k || 300;
    const o = mk('image', (doc.page.w - w) / 2, (doc.page.h - h) / 2, w, h, { href: rd.result, fillOn: false, strokeOn: false }); doc.objects.push(o); sel = [o.id]; render(); commit();
  }; im.onerror = () => toast('Could not read that image'); im.src = rd.result; };
  rd.readAsDataURL(f); e.target.value = '';
};

// ---------- export ----------
const baseName = () => 'GaneshFineArt-' + new Date().toISOString().slice(0, 10);
async function deliver(blob, name) {
  const C = window.Capacitor;
  if (C && C.isNativePlatform && C.isNativePlatform()) {
    try {
      const FS = C.registerPlugin('Filesystem'), Share = C.registerPlugin('Share');
      const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(',')[1]); fr.readAsDataURL(blob); });
      const w = await FS.writeFile({ path: name, data: b64, directory: 'DOCUMENTS', recursive: true }).catch(() => FS.writeFile({ path: name, data: b64, directory: 'CACHE' }));
      await Share.share({ title: name, url: w.uri, dialogTitle: 'Save or share ' + name });
      return;
    } catch (x) { toast('Save failed: ' + (x.message || x)); return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function saveProject() { deliver(new Blob([state()], { type: 'application/json' }), baseName() + '.gfa'); toast('Project saved'); }
function svgString(transparent) {
  const { w, h, bg } = doc.page, svg = el('svg', { xmlns: NS, 'xmlns:xlink': 'http://www.w3.org/1999/xlink', width: w, height: h, viewBox: `0 0 ${w} ${h}` });
  const d = el('defs', {}, svg); d.innerHTML = gdefs.innerHTML;
  if (!transparent) el('rect', { width: w, height: h, fill: bg }, svg);
  const g = el('g', {}, svg); g.innerHTML = art.innerHTML;
  g.querySelectorAll('[data-id]').forEach(n => { n.removeAttribute('data-id'); n.removeAttribute('pointer-events'); });
  g.querySelectorAll('[display="none"]').forEach(n => n.remove());
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(svg);
}
function toCanvas(scale, transparent, flatten) {
  return new Promise((res, rej) => {
    const s = svgString(transparent), im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = Math.round(doc.page.w * scale); c.height = Math.round(doc.page.h * scale);
      const x = c.getContext('2d'); if (flatten) { x.fillStyle = doc.page.bg; x.fillRect(0, 0, c.width, c.height); }
      x.drawImage(im, 0, 0, c.width, c.height); res(c);
    };
    im.onerror = () => rej(new Error('render failed')); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
  });
}
const blobOf = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
function bmpBlob(c) {
  const w = c.width, h = c.height, x = c.getContext('2d'), px = x.getImageData(0, 0, w, h).data, row = (w * 3 + 3) & ~3, size = 54 + row * h, buf = new ArrayBuffer(size), v = new DataView(buf);
  v.setUint8(0, 66); v.setUint8(1, 77); v.setUint32(2, size, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * h, true); v.setInt32(38, 2835, true); v.setInt32(42, 2835, true);
  const u = new Uint8Array(buf);
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) { const i = (yy * w + xx) * 4, o = 54 + (h - 1 - yy) * row + xx * 3; u[o] = px[i + 2]; u[o + 1] = px[i + 1]; u[o + 2] = px[i]; }
  return new Blob([buf], { type: 'image/bmp' });
}
async function icoBlob() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), src = await toCanvas(2, true, false);
  const k = Math.min(256 / src.width, 256 / src.height); x.drawImage(src, (256 - src.width * k) / 2, (256 - src.height * k) / 2, src.width * k, src.height * k);
  const png = new Uint8Array(await (await blobOf(c, 'image/png')).arrayBuffer()), hd = new DataView(new ArrayBuffer(22));
  hd.setUint16(2, 1, true); hd.setUint16(4, 1, true); hd.setUint8(6, 0); hd.setUint8(7, 0); hd.setUint16(10, 1, true); hd.setUint16(12, 32, true); hd.setUint32(14, png.length, true); hd.setUint32(18, 22, true);
  return new Blob([hd.buffer, png], { type: 'image/x-icon' });
}
async function pdfBlob(q) {
  if (window.gfa && window.gfa.pdf) { const u8 = await window.gfa.pdf(svgString(false), doc.page.w, doc.page.h); return new Blob([u8], { type: 'application/pdf' }); }
  const c = await toCanvas(3, false, true), jpg = new Uint8Array(await (await blobOf(c, 'image/jpeg', q)).arrayBuffer());
  const W = doc.page.w * .75, H = doc.page.h * .75, enc = new TextEncoder(), parts = [], off = [];
  let len = 0; const push = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };
  push('%PDF-1.4\n');
  const obj = (n, body) => { off[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  off[4] = len; push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); push(jpg); push('\nendstream\nendobj\n');
  const cs = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`; obj(5, `<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`);
  const xr = len; let x = 'xref\n0 6\n0000000000 65535 f \n'; for (let i = 1; i <= 5; i++) x += String(off[i]).padStart(10, '0') + ' 00000 n \n';
  push(x + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
$('#exp-cancel').onclick = () => $('#exp-modal').hidden = true;
$('#exp-go').onclick = async () => {
  const fmt = $('#exp-fmt').value, sc = +$('#exp-scale').value, q = +$('#exp-q').value / 100, tr = $('#exp-transp').checked, base = baseName();
  $('#exp-modal').hidden = true; toast('Exporting ' + fmt.toUpperCase() + '...');
  try {
    let blob, ext = fmt;
    if (fmt === 'svg') blob = new Blob([svgString(tr)], { type: 'image/svg+xml' });
    else if (fmt === 'gfa') { saveProject(); return; }
    else if (fmt === 'pdf') blob = await pdfBlob(q);
    else if (fmt === 'ico') blob = await icoBlob();
    else if (fmt === 'bmp') blob = bmpBlob(await toCanvas(sc, false, true));
    else if (HK.exportFmt && HK.exportFmt[fmt]) { const r = await HK.exportFmt[fmt](sc, q, tr); blob = r.blob; ext = r.ext; }
    else {
      const mime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif' }[fmt];
      const c = await toCanvas(sc, tr && fmt !== 'jpg', fmt === 'jpg' || !tr);
      blob = await blobOf(c, mime, q);
      if (blob && blob.type !== mime) { toast(fmt.toUpperCase() + ' is not supported on this device - saved as PNG'); ext = 'png'; }
    }
    if (!blob) throw new Error('empty'); await deliver(blob, `${base}.${ext}`); toast('Exported ' + ext.toUpperCase());
  } catch (x) { toast('Export failed: ' + (x.message || x)); }
};

// ---------- keyboard ----------
window.addEventListener('keydown', e => {
  const tag = (e.target.tagName || '').toLowerCase(), typing = ['input', 'textarea', 'select'].includes(tag);
  const m = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (!typing && HK.key && HK.key(e)) { e.preventDefault(); return; }
  if (e.key === ' ' && !typing) { spaceDown = true; e.preventDefault(); return; }
  if (m && !typing) {
    const map = { z: () => e.shiftKey ? redoF() : undo(), y: redoF, c: () => copy(), x: () => copy(true), v: pasteClip, d: () => act('dup'), a: () => act('selall'), g: () => act(e.shiftKey ? 'ungroup' : 'group'), s: saveProject, e: () => $('#exp-modal').hidden = false, n: () => $('#b-new').click(), o: () => $('#b-open').click() };
    if (map[k]) { e.preventDefault(); map[k](); } return;
  }
  if (typing) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { act('del'); return; }
  if (e.key === 'Enter' && pen) { finishPen(false); return; }
  if (e.key === 'Escape') { cancelPen(); sel = []; render(); $('#exp-modal').hidden = true; return; }
  if (e.key.startsWith('Arrow') && sel.length) {
    e.preventDefault(); const s = e.shiftKey ? 10 : 1;
    selObjs().forEach(o => { if (e.key === 'ArrowLeft') o.x -= s; if (e.key === 'ArrowRight') o.x += s; if (e.key === 'ArrowUp') o.y -= s; if (e.key === 'ArrowDown') o.y += s; });
    render(); clearTimeout(act.t); act.t = setTimeout(commit, 400); return;
  }
  if (k === ']') return act('fwd'); if (k === '[') return act('bwd');
  const T = { v: 'select', r: 'rect', e: 'ellipse', y: 'polygon', s: 'star', l: 'line', p: 'pen', b: 'pencil', t: 'text', i: 'eyedropper', x: 'eraser', h: 'hand', n: 'node' };
  if (T[k]) setTool(T[k]);
});
window.addEventListener('keyup', e => { if (e.key === ' ') spaceDown = false; });
window.addEventListener('resize', () => applyView());

// ---------- boot ----------
function boot() {
  let saved = null; try { saved = localStorage.getItem('gfa-autosave'); } catch (e) { }
  if (saved) { try { load(saved); } catch (e) { saved = null; } }
  if (!saved) {
    // welcome artwork
    const bg = mk('rect', 0, 0, 1200, 800, { fill: '#0b2f2f', fill2: '#1565c0', grad: true, gangle: 40, strokeOn: false, name: 'Background' });
    const c1 = mk('ellipse', 700, 120, 360, 360, { fill: '#00c853', strokeOn: false, op: 85 });
    const st = mk('polygon', 330, 260, 300, 300, { sides: 5, star: true, inner: .45, fill: '#ffffff', fill2: '#00c853', grad: true, strokeOn: false });
    const tx = mk('text', 240, 600, 10, 10, { text: 'Ganesh Fine Art', ff: 'Georgia', fs: 90, bold: true, italic: false, fill: '#ffffff', strokeOn: false });
    doc.objects = [bg, c1, st, tx];
  }
  render(); syncPage(); fit(); hist = []; commit(); setTool('select');
}
window.addEventListener('load', boot);
window.GFA = {
  HK, ui, art, stage, el, mk, uid, clone, byId, selObjs, aabb, bbox, xform, render, commit, drawUI, toast, setTool, snap, groupObjs, act, toCanvas, baseName, NAMES,
  get doc() { return doc; }, get sel() { return sel; }, set sel(v) { sel = v; }, get tool() { return tool; }, get V() { return V; }, get drag() { return drag; }, set drag(v) { drag = v; }, world
};
})();
