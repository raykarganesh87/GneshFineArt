/* Ganesh Fine Art - advanced tools: node editing, boolean shaping, blends, CMYK. Developer: Ganesh Raykar */
(() => {
'use strict';
const G = window.GFA, Geom = window.GFAGeom, HK = G.HK, el = G.el;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const KAPPA = 0.5522847498;
const CURVE_TYPES = ['rect', 'ellipse', 'polygon', 'path'];
const isCurve = o => !!o && CURVE_TYPES.includes(o.type);
const zOrder = os => os.slice().sort((a, b) => G.doc.objects.indexOf(a) - G.doc.objects.indexOf(b));
const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];

// ---------------------------------------------------------------- geometry: object -> editable curves
function polyNorm(o) {
  const n = Math.max(3, o.sides | 0 || 5), steps = o.star ? n * 2 : n, pts = [];
  for (let i = 0; i < steps; i++) {
    const a = -Math.PI / 2 + i * 2 * Math.PI / steps, r = o.star && i % 2 ? (o.inner || .45) * .5 : .5;
    pts.push([.5 + Math.cos(a) * r, .5 + Math.sin(a) * r]);
  }
  return pts;
}
const N = (p, i, o, t) => ({ p, i: i || null, o: o || null, t: t || 'cusp' });
function legacyToSubs(o) {
  const P = o.pts, n = P.length, closed = !!o.closed;
  const nodes = P.map(p => N([p[0], p[1]]));
  if (o.smooth && n >= 3) {
    const g = i => closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))], segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
      nodes[i].o = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      nodes[(i + 1) % n].i = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    }
    nodes.forEach(nd => nd.t = 'smooth');
  }
  return [{ closed, nodes }];
}
function toSubs(o) {
  switch (o.type) {
    case 'path': return o.subs ? JSON.parse(JSON.stringify(o.subs)) : legacyToSubs(o);
    case 'ellipse': { const k = KAPPA / 2;
      return [{ closed: true, nodes: [N([.5, 0], [.5 - k, 0], [.5 + k, 0], 'sym'), N([1, .5], [1, .5 - k], [1, .5 + k], 'sym'), N([.5, 1], [.5 + k, 1], [.5 - k, 1], 'sym'), N([0, .5], [0, .5 + k], [0, .5 - k], 'sym')] }]; }
    case 'polygon': return [{ closed: true, nodes: polyNorm(o).map(p => N(p)) }];
    case 'rect': {
      const rx = Math.min(o.r || 0, o.w / 2, o.h / 2) / o.w, ry = Math.min(o.r || 0, o.w / 2, o.h / 2) / o.h;
      if (rx <= 0 || ry <= 0) return [{ closed: true, nodes: [N([0, 0]), N([1, 0]), N([1, 1]), N([0, 1])] }];
      const kx = rx * KAPPA, ky = ry * KAPPA;
      const n = [N([rx, 0], [rx - kx, 0]), N([1 - rx, 0], null, [1 - rx + kx, 0]), N([1, ry], [1, ry - ky]), N([1, 1 - ry], null, [1, 1 - ry + ky]),
        N([1 - rx, 1], [1 - rx + kx, 1]), N([rx, 1], null, [rx - kx, 1]), N([0, 1 - ry], [0, 1 - ry + ky]), N([0, ry], null, [0, ry - ky])];
      return [{ closed: true, nodes: n }];
    }
  }
  return null;
}
function ensureSubs(o) {
  if (o.type === 'path' && o.subs) return true;
  const s = toSubs(o); if (!s) return false;
  o.subs = s; o.type = 'path';
  ['pts', 'smooth', 'closed', 'r', 'sides', 'star', 'inner'].forEach(k => delete o[k]);
  return true;
}

// ---------------------------------------------------------------- coordinate helpers (local <-> world)
function L2W(o, x, y) {
  const a = (o.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), ux = (x - o.w / 2) * (o.fx || 1), uy = (y - o.h / 2) * (o.fy || 1);
  return [o.x + o.w / 2 + ux * c - uy * s, o.y + o.h / 2 + ux * s + uy * c];
}
function W2L(o, X, Y) {
  const a = (o.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = X - (o.x + o.w / 2), dy = Y - (o.y + o.h / 2);
  return [(dx * c + dy * s) * (o.fx || 1) + o.w / 2, (-dx * s + dy * c) * (o.fy || 1) + o.h / 2];
}
const toW = (o, p) => p && L2W(o, p[0] * o.w, p[1] * o.h);
function worldSubs(o) {
  const subs = toSubs(o);
  return subs.map(s => ({ closed: s.closed, nodes: s.nodes.map(n => ({ t: n.t, p: toW(o, n.p), i: toW(o, n.i), o: toW(o, n.o) })) }));
}
const bez = (a, b, c, d, t) => { const u = 1 - t; return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]; };
function flattenSub(s, steps) {
  const Nn = s.nodes, n = Nn.length, segs = s.closed ? n : n - 1, out = [Nn[0].p.slice()];
  for (let i = 0; i < segs; i++) {
    const a = Nn[i], b = Nn[(i + 1) % n];
    if (!a.o && !b.i) out.push(b.p.slice());
    else for (let k = 1; k <= steps; k++) out.push(bez(a.p, a.o || a.p, b.i || b.p, b.p, k / steps));
  }
  if (s.closed && out.length > 1) out.pop();
  return out;
}
function fromWorldSubs(ws) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  ws.forEach(s => flattenSub(s, 14).forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }));
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0), nm = p => p && [(p[0] - x0) / w, (p[1] - y0) / h];
  return { x: x0, y: y0, w, h, subs: ws.map(s => ({ closed: s.closed, nodes: s.nodes.map(n => ({ t: n.t || 'cusp', p: nm(n.p), i: nm(n.i), o: nm(n.o) })) })) };
}
const STYLE = ['fill', 'fill2', 'grad', 'gangle', 'fillOn', 'stroke', 'strokeOn', 'sw', 'dash', 'op'];
function makeShape(ws, from, extra) {
  const r = fromWorldSubs(ws), st = {};
  STYLE.forEach(k => st[k] = from[k]);
  return G.mk('path', r.x, r.y, r.w, r.h, Object.assign(st, { subs: r.subs }, extra || {}));
}
function bake(o) { const r = fromWorldSubs(worldSubs(o)); Object.assign(o, { x: r.x, y: r.y, w: r.w, h: r.h, subs: r.subs, rot: 0, fx: 1, fy: 1 }); }
const ringsOf = o => isCurve(o) ? worldSubs(o).map(s => flattenSub(s, 20)).filter(r => r.length >= 3) : null;
const ringsToWorldSubs = rings => rings.map(r => ({ closed: true, nodes: r.map(p => ({ t: 'cusp', p, i: null, o: null })) }));

// ---------------------------------------------------------------- convert / shaping
function toCurves() {
  const os = G.selObjs(); let n = 0, skipped = 0;
  os.forEach(o => { if (o.type === 'path' && o.subs) return; if (ensureSubs(o)) n++; else skipped++; });
  if (!n && !skipped) return G.toast('Select an object first');
  G.render(); if (n) G.commit();
  G.toast(n ? `Converted ${n} object(s) to curves` + (skipped ? ` (${skipped} text/image/group skipped)` : '') : (skipped ? 'Text, images and groups cannot be converted to curves' : 'Already curves'));
}
function replaceObjects(removeIds, insertObj, atId) {
  const list = G.doc.objects, idx = list.findIndex(o => o.id === atId);
  const out = []; list.forEach((o, i) => { if (i === idx && insertObj) out.push(insertObj); if (!removeIds.includes(o.id)) out.push(o); });
  G.doc.objects = out; if (insertObj) G.sel = [insertObj.id];
}
function boolOp(kind) {
  const os = zOrder(G.selObjs());
  if (kind === 'break') return breakApart(os);
  if (os.length < 2) return G.toast('Select two or more objects');
  if (os.some(o => !isCurve(o))) return G.toast('Shaping works on shapes and curves (convert text/groups first)');
  const bottom = os[0], top = os[os.length - 1], R = os.map(ringsOf), ids = os.map(o => o.id);
  if (kind === 'combine') {
    replaceObjects(ids, makeShape(os.flatMap(worldSubs), bottom), top.id);
  } else if (kind === 'weld' || kind === 'intersect' || kind === 'exclude') {
    const op = kind === 'weld' ? 'union' : kind === 'exclude' ? 'xor' : 'intersect';
    let rings = R[0]; for (let k = 1; k < R.length; k++) rings = Geom.boolean(rings, R[k], op);
    if (!rings.length) return G.toast(kind === 'intersect' ? 'The shapes do not overlap' : 'Nothing left after the operation');
    replaceObjects(ids, makeShape(ringsToWorldSubs(rings), bottom, { fillOn: true }), top.id);
  } else if (kind === 'trim') {
    const cut = R[R.length - 1], map = new Map();
    os.slice(0, -1).forEach((o, k) => { const rings = Geom.boolean(R[k], cut, 'sub'); map.set(o.id, rings.length ? makeShape(ringsToWorldSubs(rings), o, { fillOn: true }) : null); });
    G.doc.objects = G.doc.objects.flatMap(o => map.has(o.id) ? (map.get(o.id) ? [map.get(o.id)] : []) : [o]);
    G.sel = [top.id];
  } else if (kind === 'front-back' || kind === 'back-front') {
    if (os.length !== 2) return G.toast('Select exactly two objects');
    const front = kind === 'front-back', rings = Geom.boolean(front ? R[1] : R[0], front ? R[0] : R[1], 'sub');
    if (!rings.length) return G.toast('Nothing left after the operation');
    replaceObjects(ids, makeShape(ringsToWorldSubs(rings), front ? top : bottom, { fillOn: true }), top.id);
  }
  G.render(); G.commit();
}
function breakApart(os) {
  const out = []; let n = 0;
  os.forEach(o => {
    if (!isCurve(o)) return;
    const ws = worldSubs(o);
    if (ws.length < 2) return;
    const parts = ws.map(s => makeShape([s], o)); n++;
    out.push([o, parts]);
  });
  if (!n) return G.toast('Select a combined/compound curve to break apart');
  const sel = [];
  out.forEach(([o, parts]) => { const i = G.doc.objects.indexOf(o); G.doc.objects.splice(i, 1, ...parts); sel.push(...parts.map(p => p.id)); });
  G.sel = sel; G.render(); G.commit();
}

// ---------------------------------------------------------------- blend
const hex2rgb = h => { h = (h || '#000000').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgb2hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const lerp = (a, b, t) => a + (b - a) * t;
const lerpCol = (a, b, t) => { const x = hex2rgb(a), y = hex2rgb(b); return rgb2hex(x.map((v, i) => lerp(v, y[i], t))); };
function blend() {
  const os = zOrder(G.selObjs());
  if (os.length !== 2) return G.toast('Select exactly two objects to blend');
  const [A, B] = os, steps = Math.max(1, Math.min(100, parseInt($('#bl-steps').value) || 5));
  const same = A.type === B.type && ['rect', 'ellipse', 'polygon'].includes(A.type) && (A.type !== 'polygon' || ((A.sides | 0) === (B.sides | 0) && !!A.star === !!B.star));
  if (!same && (!isCurve(A) || !isCurve(B))) return G.toast('Blend works on shapes and curves');
  let ra, rb;
  if (!same) {
    const big = rs => rs.reduce((m, r) => Math.abs(Geom.area(r)) >= Math.abs(Geom.area(m)) ? r : m, rs[0]);
    ra = Geom.resample(big(ringsOf(A)), 96); rb = Geom.alignTo(ra, Geom.resample(big(ringsOf(B)), 96));
  }
  const mid = [];
  for (let k = 1; k <= steps; k++) {
    const t = k / (steps + 1); let o;
    if (same) {
      o = G.clone(A); o.id = G.uid();
      ['x', 'y', 'w', 'h', 'sw', 'op', 'r', 'inner', 'gangle'].forEach(p => { if (A[p] !== undefined && B[p] !== undefined) o[p] = lerp(A[p], B[p], t); });
      let dr = ((B.rot || 0) - (A.rot || 0)) % 360; if (dr > 180) dr -= 360; if (dr < -180) dr += 360; o.rot = (A.rot || 0) + dr * t;
    } else {
      const pts = ra.map((p, i) => [lerp(p[0], rb[i][0], t), lerp(p[1], rb[i][1], t)]);
      o = makeShape(ringsToWorldSubs([pts]), A, { fillOn: A.fillOn || B.fillOn, strokeOn: A.strokeOn || B.strokeOn });
      o.sw = lerp(A.sw, B.sw, t); o.op = lerp(A.op, B.op, t);
    }
    o.fill = lerpCol(A.fill, B.fill, t); o.fill2 = lerpCol(A.fill2, B.fill2, t); o.stroke = lerpCol(A.stroke, B.stroke, t);
    o.name = 'Blend step ' + k; mid.push(o);
  }
  // put the intermediate steps between A and B, then group everything
  const list = G.doc.objects, ia = list.indexOf(A);
  list.splice(ia + 1, 0, ...mid);
  const g = G.groupObjs(zOrder([A, ...mid, B]));
  g.name = `Blend (${steps} steps)`;
  G.render(); G.commit(); G.toast(`Blended with ${steps} steps - Ungroup to edit the steps`);
}

// ---------------------------------------------------------------- node editing
let ns = [];     // selected nodes as "s,i"
const nodeObj = () => { const o = G.selObjs()[0]; return G.selObjs().length === 1 && o && o.type === 'path' && o.subs ? o : null; };
const parseKey = k => k.split(',').map(Number);

HK.tool = t => {
  ns = [];
  if (t !== 'node') return;
  let changed = false;
  G.selObjs().forEach(o => { if (isCurve(o) && !(o.type === 'path' && o.subs)) { ensureSubs(o); changed = true; } });
  G.render(); if (changed) G.commit();
};
HK.drawUI = () => {
  if (G.tool !== 'node') return false;
  const o = G.selObjs()[0];
  if (!o || G.selObjs().length !== 1) return false;
  if (isCurve(o) && !o.subs) { ensureSubs(o); setTimeout(() => G.commit(), 0); }
  if (!(o.type === 'path' && o.subs)) return false;
  const ui = G.ui, k = 1 / G.V.z, s5 = 5 * k;
  const g = el('g', { transform: G.xform(o) }, ui);
  el('path', { d: o.subs.map(s => subD(s, o.w, o.h)).join(''), fill: 'none', stroke: '#00c853', 'stroke-width': 1.5 * k }, g);
  o.subs.forEach((s, si) => s.nodes.forEach((n, ni) => {
    const key = si + ',' + ni, sel = ns.includes(key), P = toW(o, n.p);
    if (sel) [['i', n.i], ['o', n.o]].forEach(([w, h]) => {
      if (!h) return; const H = toW(o, h);
      el('line', { x1: P[0], y1: P[1], x2: H[0], y2: H[1], stroke: '#00a6a6', 'stroke-width': 1 * k }, ui);
      el('circle', { cx: H[0], cy: H[1], r: 4 * k, fill: '#00a6a6', stroke: '#fff', 'stroke-width': 1 * k, class: 'nd', 'data-hd': `${si},${ni},${w}` }, ui);
    });
    el('rect', { x: P[0] - s5, y: P[1] - s5, width: s5 * 2, height: s5 * 2, fill: sel ? '#00c853' : '#fff', stroke: '#0b2f2f', 'stroke-width': 1.2 * k, class: 'nd', 'data-nd': key, transform: n.t === 'smooth' || n.t === 'sym' ? `rotate(45 ${P[0]} ${P[1]})` : '' }, ui);
  }));
  return true;
};
function subD(s, w, h) {   // same maths as the renderer
  const Nn = s.nodes, n = Nn.length; if (n < 2) return '';
  const q = p => (p[0] * w) + ' ' + (p[1] * h); let d = 'M' + q(Nn[0].p);
  for (let i = 0; i < (s.closed ? n : n - 1); i++) { const a = Nn[i], b = Nn[(i + 1) % n]; d += (!a.o && !b.i) ? 'L' + q(b.p) : 'C' + q(a.o || a.p) + ' ' + q(b.i || b.p) + ' ' + q(b.p); }
  return d + (s.closed ? 'Z' : '');
}

let lastDown = { t: 0, x: 0, y: 0 };
HK.down = (e, x, y) => {
  if (G.tool !== 'node') return false;
  const now = performance.now(), isDbl = now - lastDown.t < 400 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 8;
  lastDown = { t: isDbl ? 0 : now, x: e.clientX, y: e.clientY };
  if (isDbl && nodeDbl(e, x, y)) return true;
  const t = e.target, d = t.dataset || {}, o = nodeObj();
  if (d.nd && o) {
    if (e.shiftKey) ns = ns.includes(d.nd) ? ns.filter(k => k !== d.nd) : ns.concat(d.nd); else if (!ns.includes(d.nd)) ns = [d.nd];
    G.render(); dragNodes(o, x, y); return true;
  }
  if (d.hd && o) { dragHandle(o, d.hd.split(','), x, y); return true; }
  const tg = t.closest && t.closest('[data-id]');
  if (tg && G.art.contains(tg)) {
    const id = tg.dataset.id, ob = G.byId(id);
    if (!(G.sel.length === 1 && G.sel[0] === id)) { G.sel = [id]; ns = []; if (isCurve(ob) && !ob.subs) { ensureSubs(ob); G.commit(); } }
    else if (!e.shiftKey) ns = [];
    G.render(); return true;
  }
  // empty space: marquee-select nodes
  if (!o) { G.sel = []; ns = []; G.render(); return true; }
  const base = e.shiftKey ? ns.slice() : [];
  G.drag = {
    type: 'ext',
    move(ev, mx, my) {
      const x0 = Math.min(x, mx), y0 = Math.min(y, my), w = Math.abs(mx - x), h = Math.abs(my - y);
      ns = base.slice();
      o.subs.forEach((s, si) => s.nodes.forEach((n, ni) => { const P = toW(o, n.p); if (P[0] >= x0 && P[0] <= x0 + w && P[1] >= y0 && P[1] <= y0 + h && !ns.includes(si + ',' + ni)) ns.push(si + ',' + ni); }));
      G.drawUI(); el('rect', { x: x0, y: y0, width: w, height: h, fill: '#00a6a620', stroke: '#00a6a6', 'stroke-width': 1 / G.V.z }, G.ui);
    },
    up() { G.render(); }
  };
  return true;
};
function dragNodes(o, x, y) {
  const start = W2L(o, x, y), snap = ns.map(k => { const [s, i] = parseKey(k), n = o.subs[s].nodes[i]; return { n, p: n.p.slice(), i: n.i && n.i.slice(), o: n.o && n.o.slice() }; });
  let moved = false;
  G.drag = {
    type: 'ext',
    move(ev, mx, my) {
      const c = W2L(o, mx, my), dx = (c[0] - start[0]) / o.w, dy = (c[1] - start[1]) / o.h;
      if (Math.abs(c[0] - start[0]) + Math.abs(c[1] - start[1]) > 1 / G.V.z) moved = true; if (!moved) return;
      snap.forEach(s => { s.n.p = [s.p[0] + dx, s.p[1] + dy]; if (s.i) s.n.i = [s.i[0] + dx, s.i[1] + dy]; if (s.o) s.n.o = [s.o[0] + dx, s.o[1] + dy]; });
      G.render();
    },
    up() { if (moved) { bake(o); G.render(); G.commit(); } }
  };
}
function dragHandle(o, [si, ni, which], x, y) {
  const n = o.subs[+si].nodes[+ni]; let moved = false;
  G.drag = {
    type: 'ext',
    move(ev, mx, my) {
      moved = true; const c = W2L(o, mx, my); n[which] = [c[0] / o.w, c[1] / o.h];
      if (n.t === 'smooth' || n.t === 'sym') {
        const other = which === 'i' ? 'o' : 'i', v = [(n[which][0] - n.p[0]) * o.w, (n[which][1] - n.p[1]) * o.h], vl = Math.hypot(v[0], v[1]) || 1e-9;
        if (n[other]) {
          const ol = n.t === 'sym' ? vl : Math.hypot((n[other][0] - n.p[0]) * o.w, (n[other][1] - n.p[1]) * o.h);
          n[other] = [n.p[0] - v[0] / vl * ol / o.w, n.p[1] - v[1] / vl * ol / o.h];
        }
      }
      G.render();
    },
    up() { if (moved) { bake(o); G.render(); G.commit(); } }
  };
}
function splitSeg(sub, i, t) {
  const n = sub.nodes.length, a = sub.nodes[i], b = sub.nodes[(i + 1) % n], L = (p, q) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  let q;
  if (!a.o && !b.i) q = N(L(a.p, b.p));
  else {
    const c1 = a.o || a.p, c2 = b.i || b.p, p01 = L(a.p, c1), p12 = L(c1, c2), p23 = L(c2, b.p), p012 = L(p01, p12), p123 = L(p12, p23), m = L(p012, p123);
    a.o = p01; b.i = p23; q = N(m, p012, p123, 'smooth');
  }
  sub.nodes.splice(i + 1, 0, q); return q;
}
function nodeAction(a) {
  const o = nodeObj(); if (!o) return G.toast('Use the Node tool (N) on a curve first');
  if (!ns.length && a !== 'close') return G.toast('Select one or more nodes first');
  const bySub = {}; ns.forEach(k => { const [s, i] = parseKey(k); (bySub[s] = bySub[s] || []).push(i); });
  const subs = Object.keys(bySub).map(Number);
  if (a === 'add') {
    const newKeys = [];
    subs.forEach(s => {
      const sub = o.subs[s], idx = [...new Set(bySub[s])].sort((p, q) => q - p), made = [];
      idx.forEach(i => { let j = i; if (!sub.closed && i >= sub.nodes.length - 1) j = i - 1; if (j < 0) return; splitSeg(sub, j, .5); made.push(j + 1); });
      made.sort((p, q) => p - q).forEach((pos, k) => newKeys.push(s + ',' + (pos + k)));
    });
    ns = newKeys;
  } else if (a === 'del') {
    subs.forEach(s => { const sub = o.subs[s]; [...new Set(bySub[s])].sort((p, q) => q - p).forEach(i => sub.nodes.splice(i, 1)); });
    o.subs = o.subs.filter(s => s.nodes.length >= 2); ns = [];
    if (!o.subs.length) { G.act('del'); return; }
  } else if (a === 'cusp') {
    ns.forEach(k => { const [s, i] = parseKey(k); o.subs[s].nodes[i].t = 'cusp'; });
  } else if (a === 'smooth' || a === 'sym') {
    ns.forEach(k => {
      const [s, i] = parseKey(k), sub = o.subs[s], n = sub.nodes[i], m = sub.nodes.length;
      n.t = a;
      const prev = sub.nodes[sub.closed ? (i - 1 + m) % m : Math.max(0, i - 1)], next = sub.nodes[sub.closed ? (i + 1) % m : Math.min(m - 1, i + 1)];
      if (n.i && n.o) {
        const v = [(n.o[0] - n.p[0]) * o.w, (n.o[1] - n.p[1]) * o.h], vl = Math.hypot(v[0], v[1]) || 1e-9, il = a === 'sym' ? vl : Math.hypot((n.i[0] - n.p[0]) * o.w, (n.i[1] - n.p[1]) * o.h);
        n.i = [n.p[0] - v[0] / vl * il / o.w, n.p[1] - v[1] / vl * il / o.h];
      } else {
        const tg = sub2(next.p, prev.p), k3 = 1 / 6;
        n.o = [n.p[0] + tg[0] * k3, n.p[1] + tg[1] * k3]; n.i = [n.p[0] - tg[0] * k3, n.p[1] - tg[1] * k3];
      }
    });
  } else if (a === 'line' || a === 'curve') {
    ns.forEach(k => {
      const [s, i] = parseKey(k), sub = o.subs[s], m = sub.nodes.length; if (!sub.closed && i >= m - 1) return;
      const A = sub.nodes[i], B = sub.nodes[(i + 1) % m];
      if (a === 'line') { A.o = null; B.i = null; } else if (!A.o && !B.i) { const d = sub2(B.p, A.p); A.o = [A.p[0] + d[0] / 3, A.p[1] + d[1] / 3]; B.i = [B.p[0] - d[0] / 3, B.p[1] - d[1] / 3]; }
    });
  } else if (a === 'close') {
    const which = subs.length ? subs : o.subs.map((_, i) => i);
    which.forEach(s => { o.subs[s].closed = !o.subs[s].closed; });
  }
  bake(o); G.render(); G.commit();
}
$$('[data-nact]').forEach(b => b.onclick = () => nodeAction(b.dataset.nact));
$$('[data-bool]').forEach(b => b.onclick = () => boolOp(b.dataset.bool));
$('#b-tocurves').onclick = toCurves; $('#b-blend').onclick = blend;

HK.dbl = () => G.tool === 'node';     // handled in HK.down (works for touch too)
function nodeDbl(e, wx, wy) {
  const o = nodeObj(), d = e.target.dataset || {}; if (!o) return false;
  if (d.nd) { G.drag = null; ns = [d.nd]; nodeAction('del'); return true; }
  let best = null;
  o.subs.forEach((s, si) => {
    const n = s.nodes.length;
    for (let i = 0; i < (s.closed ? n : n - 1); i++) {
      const a = s.nodes[i], b = s.nodes[(i + 1) % n], A = toW(o, a.p), B = toW(o, b.p), C1 = toW(o, a.o || a.p), C2 = toW(o, b.i || b.p);
      for (let k = 0; k <= 40; k++) { const t = k / 40, p = bez(A, C1, C2, B, t), dist = Math.hypot(p[0] - wx, p[1] - wy); if (!best || dist < best.d) best = { d: dist, s: si, i, t }; }
    }
  });
  if (best && best.d < 14 / G.V.z && best.t > 0 && best.t < 1) {
    splitSeg(o.subs[best.s], best.i, best.t); ns = [best.s + ',' + (best.i + 1)]; bake(o); G.render(); G.commit(); return true;
  }
  return false;
}
HK.key = e => {
  const m = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (m && k === 'q') { toCurves(); return true; }
  if (m && k === 'l') { boolOp('combine'); return true; }
  if (m && k === 'k') { boolOp('break'); return true; }
  if (G.tool === 'node') {
    if ((e.key === 'Delete' || e.key === 'Backspace') && ns.length) { nodeAction('del'); return true; }
    if (m && k === 'a') { const o = nodeObj(); if (o) { ns = []; o.subs.forEach((s, si) => s.nodes.forEach((_, ni) => ns.push(si + ',' + ni))); G.render(); } return true; }
  }
  return false;
};

// ---------------------------------------------------------------- CMYK
const rgb2cmyk = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255; const k = 1 - Math.max(r, g, b);
  if (k >= 1) return [0, 0, 0, 100];
  return [(1 - r - k) / (1 - k) * 100, (1 - g - k) / (1 - k) * 100, (1 - b - k) / (1 - k) * 100, k * 100].map(Math.round);
};
const cmyk2rgb = ([c, m, y, k]) => [255 * (1 - c / 100) * (1 - k / 100), 255 * (1 - m / 100) * (1 - k / 100), 255 * (1 - y / 100) * (1 - k / 100)];
const CM = ['c', 'm', 'y', 'k'].map(x => $('#cm-' + x));
HK.sync = o => {
  CM.forEach(i => i.disabled = !o); if (!o) { $('#cm-hex').textContent = '—'; return; }
  const hex = o[$('#cm-target').value] || '#000000'; $('#cm-hex').textContent = hex.toUpperCase();
  if (CM.includes(document.activeElement)) return;
  rgb2cmyk(hex2rgb(hex)).forEach((v, i) => CM[i].value = v);
};
CM.forEach(i => {
  i.addEventListener('input', () => {
    const os = G.selObjs(); if (!os.length) return;
    const v = CM.map(x => Math.max(0, Math.min(100, parseFloat(x.value) || 0))), hex = rgb2hex(cmyk2rgb(v)), prop = $('#cm-target').value;
    os.forEach(o => { o[prop] = hex; if (prop === 'fill') o.fillOn = true; else o.strokeOn = true; });
    G.render(); $('#cm-hex').textContent = hex.toUpperCase();
  });
  i.addEventListener('change', () => { if (G.selObjs().length) G.commit(); });
});
$('#cm-target').onchange = () => HK.sync(G.selObjs()[0]);

// ---- CMYK export (TIFF and PDF with DeviceCMYK image data)
function canvasToCMYK(c) {
  const w = c.width, h = c.height, px = c.getContext('2d').getImageData(0, 0, w, h).data, out = new Uint8Array(w * h * 4);
  for (let i = 0, j = 0; i < px.length; i += 4, j += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2], k = 255 - Math.max(r, g, b);
    if (k === 255) { out[j + 3] = 255; continue; }
    const d = 255 - k; out[j] = Math.round((255 - r - k) / d * 255); out[j + 1] = Math.round((255 - g - k) / d * 255); out[j + 2] = Math.round((255 - b - k) / d * 255); out[j + 3] = k;
  }
  return out;
}
function tiffCMYK(w, h, data) {
  const entries = 13, ifdSize = 2 + entries * 12 + 4, off = 8 + ifdSize, bps = off, xr = off + 8, yr = off + 16, pix = off + 24;
  const buf = new ArrayBuffer(pix + data.length), v = new DataView(buf), u = new Uint8Array(buf);
  v.setUint16(0, 0x4949, true); v.setUint16(2, 42, true); v.setUint32(4, 8, true); v.setUint16(8, entries, true);
  let p = 10; const ent = (tag, type, count, val) => { v.setUint16(p, tag, true); v.setUint16(p + 2, type, true); v.setUint32(p + 4, count, true); if (type === 3 && count === 1) v.setUint16(p + 8, val, true); else v.setUint32(p + 8, val, true); p += 12; };
  ent(256, 4, 1, w); ent(257, 4, 1, h); ent(258, 3, 4, bps); ent(259, 3, 1, 1); ent(262, 3, 1, 5); ent(273, 4, 1, pix); ent(277, 3, 1, 4); ent(278, 4, 1, h);
  ent(279, 4, 1, data.length); ent(282, 5, 1, xr); ent(283, 5, 1, yr); ent(296, 3, 1, 2); ent(332, 3, 1, 1);
  v.setUint32(p, 0, true);
  for (let i = 0; i < 4; i++) v.setUint16(bps + i * 2, 8, true);
  v.setUint32(xr, 96, true); v.setUint32(xr + 4, 1, true); v.setUint32(yr, 96, true); v.setUint32(yr + 4, 1, true);
  u.set(data, pix); return new Blob([buf], { type: 'image/tiff' });
}
async function deflate(u8) {
  if (typeof CompressionStream === 'undefined') return null;
  const cs = new CompressionStream('deflate'), w = cs.writable.getWriter(); w.write(u8); w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}
async function pdfCMYK(sc) {
  let s = Math.max(1, Math.min(sc, 3)); const W = G.doc.page.w, H = G.doc.page.h;
  const raw0 = typeof CompressionStream === 'undefined';       // no compression available -> keep the file small
  if (raw0) s = 1; while (W * H * s * s > 12e6 && s > 1) s--;
  const c = await G.toCanvas(s, false, true), raw = canvasToCMYK(c), z = await deflate(raw), body = z || raw;
  const enc = new TextEncoder(), parts = [], off = []; let len = 0;
  const push = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };
  const pw = W * .75, ph = H * .75;
  push('%PDF-1.4\n'); const obj = (n, b) => { off[n] = len; push(`${n} 0 obj\n${b}\nendobj\n`); };
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  off[4] = len; push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceCMYK /BitsPerComponent 8${z ? ' /Filter /FlateDecode' : ''} /Length ${body.length} >>\nstream\n`); push(body); push('\nendstream\nendobj\n');
  const cs = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`; obj(5, `<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`);
  const xr = len; let x = 'xref\n0 6\n0000000000 65535 f \n'; for (let i = 1; i <= 5; i++) x += String(off[i]).padStart(10, '0') + ' 00000 n \n';
  push(x + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
HK.exportFmt = {
  tiff: async sc => { const c = await G.toCanvas(Math.min(sc, 3), false, true); return { blob: tiffCMYK(c.width, c.height, canvasToCMYK(c)), ext: 'tif' }; },
  pdfcmyk: async sc => ({ blob: await pdfCMYK(sc), ext: 'pdf' })
};

window.GFA.adv = { boolOp, blend, toCurves, nodeAction, rgb2cmyk, cmyk2rgb, get nodeSel() { return ns; } };
})();
