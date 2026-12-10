/* Plexus — low-poly wireframe scenes drawn with canvas: glowing nodes, thin links, faceted faces.
   Plexus.scene(canvas, {shape:'mountain'|'arrows', seed, progress, still})  → controller {set(progress), destroy()}
   Plexus.ambient(canvas) → drifting background network. */
const Plexus = (() => {
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const BLUE = '70,130,255', ICE = '207,229,255';

  function rng(seed) { let a = typeof seed === 'number' ? seed : [...String(seed)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261); return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const ease = t => 1 - Math.pow(1 - t, 3);

  /* Bowyer–Watson Delaunay triangulation → [[i,j,k], …] */
  function delaunay(P) {
    const n = P.length; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const d = Math.max(x1 - x0, y1 - y0) * 20, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const pts = P.concat([[mx - d, my - d], [mx, my + d], [mx + d, my - d]]);
    const tri = (a, b, c) => {
      const [ax, ay] = pts[a], [bx, by] = pts[b], [cx, cy] = pts[c], D = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)) || 1e-9;
      const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / D;
      const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / D;
      return { v: [a, b, c], x: ux, y: uy, r: (ax - ux) ** 2 + (ay - uy) ** 2 };
    };
    let T = [tri(n, n + 1, n + 2)];
    for (let i = 0; i < n; i++) {
      const [px, py] = pts[i], keep = [], edges = new Map();
      for (const t of T) {
        if ((px - t.x) ** 2 + (py - t.y) ** 2 < t.r) { for (let e = 0; e < 3; e++) { const a = t.v[e], b = t.v[(e + 1) % 3], k = a < b ? a + ',' + b : b + ',' + a; edges.set(k, edges.has(k) ? null : [a, b]); } }
        else keep.push(t);
      }
      for (const e of edges.values()) if (e) keep.push(tri(e[0], e[1], i));
      T = keep;
    }
    return T.filter(t => t.v.every(v => v < n)).map(t => t.v);
  }
  const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  function scatter(R, count, minD, test, box) {
    const out = []; let tries = 0;
    while (out.length < count && tries++ < count * 60) {
      const x = box[0] + R() * (box[2] - box[0]), y = box[1] + R() * (box[3] - box[1]);
      if (!test(x, y)) continue;
      if (out.some(p => (p[0] - x) ** 2 + (p[1] - y) ** 2 < minD * minD)) continue;
      out.push([x, y]);
    }
    return out;
  }

  /* ---------- shapes (pixel space) ---------- */
  function mountain(w, h, R) {
    const wide = w > h * 1.6;
    const X0 = wide ? w * .02 : -w * .05, X1 = wide ? w * .68 : w * 1.05, top = wide ? h * .14 : h * .52, base = h * 1.02;
    const peakX = X0 + (X1 - X0) * (.52 + R() * .1);
    const peaks = [[peakX, top], [X0 + (X1 - X0) * (.22 + R() * .08), top + (base - top) * (.38 + R() * .1)], [X0 + (X1 - X0) * (.84 + R() * .06), top + (base - top) * (.5 + R() * .1)]];
    const ridge = x => Math.min(...peaks.map(([px, py], i) => { const s = (base - py) / ((X1 - X0) * (i ? .26 : .44)); return py + Math.abs(x - px) * s; }), base);
    const sil = []; const step = (X1 - X0) / (wide ? 22 : 16);
    for (let x = X0; x <= X1 + 1; x += step) { const j = x === X0 || Math.abs(x - peakX) < step * .5 ? 0 : (R() - .5) * h * .035; sil.push([x, Math.min(base, ridge(x) + j)]); }
    peaks.forEach(p => sil.push([p[0], p[1]]));
    const S = x => { let best = base; for (let i = 0; i < sil.length; i++) for (let k = 0; k < sil.length; k++) { const [ax, ay] = sil[i], [bx, by] = sil[k]; if (ax <= x && bx >= x && bx > ax) { const y = ay + (by - ay) * (x - ax) / (bx - ax); if (bx - ax < step * 1.5) best = Math.min(best, y); } } return Math.min(best, ridge(x) + h * .03); };
    const area = (X1 - X0) * (base - top) * .5, n = Math.max(28, Math.min(150, area / 1800));
    const inner = scatter(R, n, Math.sqrt(area / n) * .55, (x, y) => y > S(x) + 6 && y < base - 2, [X0, top, X1, base]);
    const bottom = []; for (let x = X0; x <= X1; x += step * 1.3) bottom.push([x + (R() - .5) * step * .4, base]);
    const P = sil.concat(inner, bottom), tris = delaunay(P).filter(([a, b, c]) => { const cx = (P[a][0] + P[b][0] + P[c][0]) / 3, cy = (P[a][1] + P[b][1] + P[c][1]) / 3; return cy > S(cx) - 1; });
    // switchback trail from the foot to the summit
    const path = [], zig = wide ? 6 : 5;
    for (let k = 0; k <= zig; k++) {
      const y = base - (base - top) * (.1 + (k / zig) * .86); let l = X1, r = X0;
      for (let x = X0; x <= X1; x += 3) if (S(x) < y - 4) { l = Math.min(l, x); r = Math.max(r, x); }
      const amp = Math.min(Math.max(0, r - l) * .3, (X1 - X0) * .11) * (1 - k / zig * .7), x = Math.min(r - 8, Math.max(l + 8, peakX + (k % 2 ? amp : -amp)));
      path.push(k === zig ? [peakX, top + 2] : [x, y]);
    }
    return { P, tris, path, peak: [peakX, top], light: peakX, fadeFrom: h * .78, fadeTo: h * 1.02 };
  }
  function arrows(w, h, R) {
    const n = w < 500 ? 5 : 9, P = [], tris = [], heads = [];
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), center = 1 - Math.abs(f - .5) * 2, cx = w * (.12 + f * .76) + (R() - .5) * 8;
      const tall = h * (.25 + center * .55 + R() * .08), sw = Math.max(8, w * (.012 + center * .012)), hw = sw * 2.3, hh = sw * 2.4, y0 = h * 1.02, yt = y0 - tall;
      const poly = [[cx - sw, y0], [cx - sw, yt + hh], [cx - hw, yt + hh], [cx, yt], [cx + hw, yt + hh], [cx + sw, yt + hh], [cx + sw, y0]];
      const pts = poly.slice(); for (let y = yt + hh + 14; y < y0; y += 22 + R() * 10) pts.push([cx + (R() - .5) * sw * 1.6, y], [cx - sw, y + 5], [cx + sw, y - 5]);
      pts.push([cx, yt + hh * .55]);
      const off = P.length; P.push(...pts);
      delaunay(pts).forEach(([a, b, c]) => { const mx = (pts[a][0] + pts[b][0] + pts[c][0]) / 3, my = (pts[a][1] + pts[b][1] + pts[c][1]) / 3; if (inPoly(mx, my, poly)) tris.push([a + off, b + off, c + off]); });
      heads.push([cx, yt, i]);
    }
    return { P, tris, path: null, heads, light: w / 2, fadeFrom: h * .7, fadeTo: h * 1.02 };
  }

  /* ---------- a living scene ---------- */
  function scene(cv, opt = {}) {
    const g = cv.getContext('2d'), R0 = opt.seed ?? 7; let geo, nodes = [], edges = [], dust = [], W = 0, H = 0, raf = 0, t0 = performance.now(), progress = opt.progress ?? 0, shown = progress, visible = true, ptr = null, dead = false;
    const still = opt.still || RM;
    function build() {
      const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); if (!r.width || !r.height) return false;
      W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const R = rng(R0); geo = (opt.shape === 'arrows' ? arrows : mountain)(W, H, R);
      if (document.documentElement.dir !== 'rtl') { // text sits on the left in LTR, so the mountain moves right
        const f = p => { p[0] = W - p[0]; }; geo.P.forEach(f); geo.path?.forEach(f); if (geo.peak) f(geo.peak); geo.heads?.forEach(f); geo.light = W - geo.light;
      }
      nodes = geo.P.map(([x, y], i) => { const a = R() * Math.PI * 2, d = 60 + R() * Math.max(W, H) * .6; return { tx: x, ty: y, sx: opt.shape === 'arrows' ? x : x + Math.cos(a) * d, sy: opt.shape === 'arrows' ? y + H * .9 : y + Math.sin(a) * d * .6, x, y, ph: R() * 6.28, delay: opt.shape === 'arrows' ? (Math.abs(x - W / 2) / W) * 700 : R() * 500, tw: R() < .12 }; });
      const seen = new Set(); edges = [];
      for (const [a, b, c] of geo.tris) for (const [u, v] of [[a, b], [b, c], [c, a]]) { const k = u < v ? u + '_' + v : v + '_' + u; if (!seen.has(k)) { seen.add(k); edges.push([u, v]); } }
      dust = Array.from({ length: Math.round(W * H / 9000) + 8 }, () => ({ x: R() * W, y: R() * H, v: .1 + R() * .35, s: .5 + R() * 1.3, ph: R() * 6.28 }));
      return true;
    }
    const alphaAt = y => 1 - smooth(geo.fadeFrom, geo.fadeTo, y);
    function pathPoint(p) {
      const P = geo.path; let L = 0; const seg = []; for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); seg.push(l); L += l; }
      let want = L * p; for (let i = 1; i < P.length; i++) { if (want <= seg[i - 1]) { const f = want / seg[i - 1]; return { i, x: P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, y: P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f }; } want -= seg[i - 1]; }
      return { i: P.length, x: P.at(-1)[0], y: P.at(-1)[1] };
    }
    function frame(now) {
      if (dead) return; const t = now - t0;
      if (!geo && !build()) { raf = requestAnimationFrame(frame); return; }
      g.clearRect(0, 0, W, H);
      // haze
      const hz = g.createRadialGradient(geo.light, 0, 0, geo.light, 0, Math.max(W, H) * .8); hz.addColorStop(0, 'rgba(60,120,255,.20)'); hz.addColorStop(1, 'rgba(60,120,255,0)'); g.fillStyle = hz; g.fillRect(0, 0, W, H);
      let settled = true;
      for (const n of nodes) {
        const k = still ? 1 : ease(Math.min(1, Math.max(0, (t - n.delay) / 1500))); if (k < 1) settled = false;
        const br = still ? 0 : Math.sin(t / 1400 + n.ph) * 1.3;
        n.x = n.sx + (n.tx - n.sx) * k + br; n.y = n.sy + (n.ty - n.sy) * k + Math.cos(t / 1700 + n.ph) * 1.1 * (still ? 0 : 1); n.k = k;
        n.hot = ptr ? Math.max(0, 1 - Math.hypot(n.x - ptr[0], n.y - ptr[1]) / 110) : 0;
      }
      // arrows: the polygons themselves glow, with a soft blue band rising through them
      const arr = !!geo.heads, wy = arr ? H * (1.15 - ((t / 2600) % 1.5)) : 0;
      if (arr) {
        g.save(); g.globalCompositeOperation = 'lighter'; g.filter = 'blur(12px)'; g.fillStyle = 'rgba(70,130,255,.16)'; g.beginPath();
        for (const [a, b, c] of geo.tris) { const A = nodes[a], B = nodes[b], C = nodes[c]; g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.lineTo(C.x, C.y); g.closePath(); }
        g.fill(); g.restore();
      }
      // faces
      for (const [a, b, c] of geo.tris) {
        const A = nodes[a], B = nodes[b], C = nodes[c], cx = (A.x + B.x + C.x) / 3, cy = (A.y + B.y + C.y) / 3, k = Math.min(A.k, B.k, C.k);
        const lit = (cx > geo.light ? .55 : .3) + (1 - cy / H) * .5 + ((a * 7 + b * 13 + c) % 10) / 40;
        const band = arr && !still ? Math.max(0, 1 - Math.abs(cy - wy) / (H * .14)) * (.6 + ((a * 5 + c) % 7) / 14) : 0;
        g.fillStyle = band > .02 ? `rgba(110,170,255,${(.05 + lit * .16 + band * .32) * alphaAt(cy) * k})` : `rgba(${BLUE},${(.05 + lit * .16) * alphaAt(cy) * k})`; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.lineTo(C.x, C.y); g.closePath(); g.fill();
      }
      // links
      g.lineWidth = .7;
      for (const [u, v] of edges) { const A = nodes[u], B = nodes[v], y = (A.y + B.y) / 2, hot = Math.max(A.hot, B.hot, arr && !still ? Math.max(0, 1 - Math.abs(y - wy) / (H * .1)) * .7 : 0); g.strokeStyle = `rgba(${hot > .05 ? ICE : '120,175,255'},${(.18 + (1 - y / H) * .32 + hot * .5) * alphaAt(y) * Math.min(A.k, B.k)})`; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); }
      // nodes
      for (const n of nodes) { const a = alphaAt(n.y) * (.45 + (1 - n.y / H) * .55 + n.hot * .6) * (n.tw && !still ? .6 + .4 * Math.sin(t / 500 + n.ph) : 1); g.fillStyle = `rgba(${ICE},${a})`; g.beginPath(); g.arc(n.x, n.y, n.tw ? 1.8 : 1.15, 0, 6.28); g.fill(); }
      // trail + climber + flag
      if (geo.path) {
        shown += (progress - shown) * (still ? 1 : .06);
        const P = geo.path, at = pathPoint(Math.min(1, shown)), reveal = still ? 1 : smooth(1200, 2200, t);
        g.setLineDash([3, 5]); g.strokeStyle = `rgba(150,195,255,${.55 * reveal})`; g.lineWidth = 1.1; g.beginPath(); P.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.setLineDash([]);
        if (shown > .001) { g.strokeStyle = `rgba(${ICE},${.95 * reveal})`; g.lineWidth = 2; g.shadowColor = 'rgba(120,180,255,.9)'; g.shadowBlur = 10; g.beginPath(); g.moveTo(P[0][0], P[0][1]); for (let i = 1; i < at.i; i++) g.lineTo(P[i][0], P[i][1]); g.lineTo(at.x, at.y); g.stroke(); g.shadowBlur = 0; }
        P.forEach(([x, y], i) => { const on = i < at.i || shown >= .999; g.fillStyle = `rgba(${on ? ICE : BLUE},${(on ? .95 : .6) * reveal})`; g.beginPath(); g.arc(x, y, on ? 2.6 : 2, 0, 6.28); g.fill(); });
        const pulse = still ? 1 : 1 + Math.sin(t / 350) * .35;
        const glow = g.createRadialGradient(at.x, at.y, 0, at.x, at.y, 16 * pulse); glow.addColorStop(0, `rgba(${ICE},${.9 * reveal})`); glow.addColorStop(1, `rgba(${ICE},0)`); g.fillStyle = glow; g.beginPath(); g.arc(at.x, at.y, 16 * pulse, 0, 6.28); g.fill();
        g.fillStyle = `rgba(255,255,255,${reveal})`; g.beginPath(); g.arc(at.x, at.y, 3, 0, 6.28); g.fill();
        const [fx, fy] = geo.peak, fs = Math.max(10, H * .07), full = shown >= .999, fa = reveal * (full ? 1 : .55), wave = still ? 0 : Math.sin(t / 420) * fs * .08;
        g.strokeStyle = `rgba(${ICE},${fa})`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy - fs * 1.6); g.stroke();
        g.fillStyle = `rgba(${full ? ICE : '120,175,255'},${fa * (full ? .9 : .5)})`; g.beginPath(); g.moveTo(fx, fy - fs * 1.6); g.lineTo(fx + fs * 1.1, fy - fs * 1.25 + wave); g.lineTo(fx, fy - fs * .9); g.closePath(); g.fill();
      }
      // arrow tips flare
      if (false) for (const [x, y, i] of geo.heads) { const k = ease(Math.min(1, Math.max(0, (t - (Math.abs(x - W / 2) / W) * 700) / 1500))); const r = 22 + Math.sin(t / 300 + i) * 4, gy = y + H * .9 * (1 - k); const gr = g.createRadialGradient(x, gy, 0, x, gy, r); gr.addColorStop(0, `rgba(${ICE},${.85 * k})`); gr.addColorStop(1, `rgba(${ICE},0)`); g.fillStyle = gr; g.beginPath(); g.arc(x, gy, r, 0, 6.28); g.fill(); }
      // rising dust
      for (const d of dust) { if (!still) { d.y -= d.v; d.x += Math.sin(t / 2000 + d.ph) * .15; if (d.y < -4) { d.y = H + 4; d.x = Math.random() * W; } } g.fillStyle = `rgba(${ICE},${(.25 + .35 * Math.sin(t / 700 + d.ph) ** 2) * (1 - d.y / H * .6)})`; g.fillRect(d.x, d.y, d.s, d.s); }
      if (still) { raf = 0; return; }
      raf = visible && !document.hidden ? requestAnimationFrame(frame) : 0;
    }
    const kick = () => { if (!raf && !dead && visible && !document.hidden) raf = requestAnimationFrame(frame); };
    const ro = new ResizeObserver(() => { geo = null; if (still) { t0 = performance.now(); } kick(); }); ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }); io.observe(cv);
    const vis = () => kick(); document.addEventListener('visibilitychange', vis);
    if (!still) { cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); ptr = [e.clientX - r.left, e.clientY - r.top]; }); cv.addEventListener('pointerleave', () => ptr = null); }
    kick();
    return {
      set(p) { progress = Math.max(0, Math.min(1, p)); if (still) kick(); },
      destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', vis); },
    };
  }

  /* ---------- drifting background network ---------- */
  function ambient(cv) {
    const g = cv.getContext('2d'); let P = [], W, H, raf = 0;
    const size = () => { const dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); const n = Math.min(70, Math.round(W * H / 26000)); while (P.length < n) P.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .18, vy: -.05 - Math.random() * .15 }); P.length = n; };
    function frame() {
      g.clearRect(0, 0, W, H); const D = 130;
      for (const p of P) { if (!RM) { p.x += p.vx; p.y += p.vy; if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; } if (p.x < -10) p.x = W + 10; if (p.x > W + 10) p.x = -10; } }
      g.lineWidth = .6;
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j], d = Math.hypot(a.x - b.x, a.y - b.y); if (d < D) { g.strokeStyle = `rgba(110,165,255,${(1 - d / D) * .16})`; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); } }
      for (const p of P) { g.fillStyle = `rgba(${ICE},.35)`; g.fillRect(p.x - .7, p.y - .7, 1.4, 1.4); }
      raf = RM ? 0 : (document.hidden ? 0 : requestAnimationFrame(frame));
    }
    size(); addEventListener('resize', () => { size(); if (RM) frame(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !raf && !RM) raf = requestAnimationFrame(frame); });
    frame();
  }

  return { scene, ambient, RM };
})();
