/* Ganesh Fine Art - geometry engine: polygon booleans + outline morphing. Developer: Ganesh Raykar
   Rings are arrays of [x,y]; a shape is an array of rings filled with the even-odd rule. */
(function (root) {
  'use strict';
  const cross = (ax, ay, bx, by) => ax * by - ay * bx;

  function inside(p, rings) {
    let c = false;
    for (const r of rings) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
        if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c;
      }
    }
    return c;
  }

  function edgesOf(rings) {
    const out = [];
    for (const r of rings) {
      for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-9) out.push([a, b]);
      }
    }
    return out;
  }

  // split every edge of `E` at its crossings with edges of `F`
  function split(E, F) {
    const pieces = [];
    for (const [a, b] of E) {
      const rx = b[0] - a[0], ry = b[1] - a[1], rr = rx * rx + ry * ry, ts = [];
      const minx = Math.min(a[0], b[0]) - 1e-9, maxx = Math.max(a[0], b[0]) + 1e-9, miny = Math.min(a[1], b[1]) - 1e-9, maxy = Math.max(a[1], b[1]) + 1e-9;
      for (const [c, d] of F) {
        if (Math.max(c[0], d[0]) < minx || Math.min(c[0], d[0]) > maxx || Math.max(c[1], d[1]) < miny || Math.min(c[1], d[1]) > maxy) continue;
        const sx = d[0] - c[0], sy = d[1] - c[1], den = cross(rx, ry, sx, sy), qx = c[0] - a[0], qy = c[1] - a[1];
        if (Math.abs(den) > 1e-12 * Math.sqrt(rr * (sx * sx + sy * sy))) {
          const t = cross(qx, qy, sx, sy) / den, u = cross(qx, qy, rx, ry) / den;
          if (t > -1e-9 && t < 1 + 1e-9 && u > -1e-9 && u < 1 + 1e-9) ts.push(t);
        } else if (Math.abs(cross(qx, qy, rx, ry)) < 1e-9 * Math.sqrt(rr) * Math.sqrt(qx * qx + qy * qy + 1e-18) + 1e-9) {
          ts.push((qx * rx + qy * ry) / rr, ((d[0] - a[0]) * rx + (d[1] - a[1]) * ry) / rr);   // collinear overlap
        }
      }
      ts.push(0, 1);
      const u = [...new Set(ts.filter(t => t > -1e-12 && t < 1 + 1e-12).map(t => Math.min(1, Math.max(0, t))))].sort((p, q) => p - q);
      let prev = a;
      for (let k = 1; k < u.length; k++) {
        const t = u[k], pt = t === 1 ? b : [a[0] + rx * t, a[1] + ry * t];
        if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 1e-9) { pieces.push([prev, pt]); prev = pt; }
      }
    }
    return pieces;
  }

  const F = { union: (a, b) => a || b, intersect: (a, b) => a && b, sub: (a, b) => a && !b, xor: (a, b) => a !== b };
  const key = p => Math.round(p[0] * 1e4) + ',' + Math.round(p[1] * 1e4);

  function boolean(A, B, op) {
    const f = F[op];
    if (!A.length) return op === 'union' || op === 'xor' ? B.map(r => r.slice()) : [];
    if (!B.length) return op === 'intersect' ? [] : A.map(r => r.slice());
    const pieces = split(edgesOf(A), edgesOf(B)).concat(split(edgesOf(B), edgesOf(A)));
    let diag = 0;
    for (const r of A.concat(B)) for (const p of r) diag = Math.max(diag, Math.abs(p[0]), Math.abs(p[1]));
    const delta = Math.max(1e-6, diag * 1e-7), seen = new Set(), keep = [];
    for (const [a, b] of pieces) {
      const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
      if (len < delta * 4) continue;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, nx = -dy / len * delta, ny = dx / len * delta;
      const p1 = [mx + nx, my + ny], p2 = [mx - nx, my - ny];
      if (f(inside(p1, A), inside(p1, B)) === f(inside(p2, A), inside(p2, B))) continue;
      const ka = key(a), kb = key(b), k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
      if (seen.has(k)) continue; seen.add(k); keep.push([a, b, ka, kb]);
    }
    return simplify(chain(keep));
  }

  function chain(edges) {
    const adj = new Map();
    edges.forEach((e, i) => { for (const k of [e[2], e[3]]) { if (!adj.has(k)) adj.set(k, []); adj.get(k).push(i); } });
    const used = new Array(edges.length).fill(false), rings = [];
    for (let s = 0; s < edges.length; s++) {
      if (used[s]) continue; used[s] = true;
      const ring = [edges[s][0]], startKey = edges[s][2]; let curKey = edges[s][3], curPt = edges[s][1];
      while (curKey !== startKey) {
        ring.push(curPt);
        const nxt = (adj.get(curKey) || []).find(i => !used[i]);
        if (nxt === undefined) break;
        used[nxt] = true; const e = edges[nxt];
        if (e[2] === curKey) { curKey = e[3]; curPt = e[1]; } else { curKey = e[2]; curPt = e[0]; }
      }
      if (ring.length >= 3) rings.push(ring);
    }
    return rings;
  }

  function simplify(rings) {   // drop collinear vertices left by edge splitting
    return rings.map(r => {
      let pts = r.slice(), changed = true;
      while (changed && pts.length > 3) {
        changed = false;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
          const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1], l = Math.hypot(ux, uy) * Math.hypot(vx, vy);
          if (l > 0 && Math.abs(cross(ux, uy, vx, vy)) / l < 1e-9 && ux * vx + uy * vy > 0) { pts.splice(i, 1); changed = true; break; }
        }
      }
      return pts;
    }).filter(r => r.length >= 3);
  }

  const area = r => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

  // ---- morphing helpers (used by Blend) ----
  function resample(ring, N) {
    const n = ring.length, L = [0];
    for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; L.push(L[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const tot = L[n] || 1, out = []; let j = 0;
    for (let k = 0; k < N; k++) {
      const s = tot * k / N; while (j < n - 1 && L[j + 1] < s) j++;
      const a = ring[j], b = ring[(j + 1) % n], seg = (L[j + 1] - L[j]) || 1, t = (s - L[j]) / seg;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    return out;
  }
  function alignTo(ra, rb) {   // reorder/reverse rb so it matches ra with least total movement
    const N = ra.length; if (area(ra) * area(rb) < 0) rb = rb.slice().reverse();
    let best = 0, bd = Infinity;
    for (let s = 0; s < N; s++) { let d = 0; for (let i = 0; i < N; i++) { const p = ra[i], q = rb[(i + s) % N]; d += (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; } if (d < bd) { bd = d; best = s; } }
    return rb.map((_, i) => rb[(i + best) % N]);
  }

  const api = { boolean, area, resample, alignTo, inside };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GFAGeom = api;
})(typeof window !== 'undefined' ? window : globalThis);
