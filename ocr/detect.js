// Find measuring-tape number sequences in OCR words.
// words: [{n, x, y, h}] (centre in image px, h = text height px)
// returns [{a:{x,y}, b:{x,y}, va, vb, ppc, nums:[...], pts:[{x,y}]}]
(function (g) {
  function fit(ws, dx, dy) {
    // least squares of projection t vs n
    const ox = ws[0].x, oy = ws[0].y;
    let sn = 0, st = 0, snn = 0, snt = 0, sp = 0;
    const m = ws.length;
    for (const w of ws) {
      const t = (w.x - ox) * dx + (w.y - oy) * dy, p = -(w.x - ox) * dy + (w.y - oy) * dx;
      sn += w.n; st += t; snn += w.n * w.n; snt += w.n * t; sp += p;
    }
    const den = m * snn - sn * sn;
    if (!den) return null;
    const k = (m * snt - sn * st) / den, c = (st - k * sn) / m, pm = sp / m;
    const at = n => ({ x: ox + dx * (c + k * n) - dy * pm, y: oy + dy * (c + k * n) + dx * pm });
    return { k, at };
  }
  function detectTapes(words) {
    let ws = [];
    // keep one word per (n, position): the same number may be read in several rotations
    for (const w of words) {
      if (!Number.isFinite(w.n) || w.n < 0 || w.n > 500) continue;
      if (ws.some(o => o.n === w.n && Math.hypot(o.x - w.x, o.y - w.y) < Math.max(o.h, w.h, 8))) continue;
      ws.push(w);
    }
    const groups = [];
    for (let round = 0; round < 2 && ws.length >= 5; round++) {
      let best = null;
      for (let i = 0; i < ws.length; i++) for (let j = 0; j < ws.length; j++) {
        const A = ws[i], B = ws[j], dn = B.n - A.n;
        if (dn < 1 || dn > 30) continue;
        const d = Math.hypot(B.x - A.x, B.y - A.y);
        if (d < 4) continue;
        const ppc = d / dn, dx = (B.x - A.x) / d, dy = (B.y - A.y) / d;
        const hh = (A.h + B.h) / 2;
        if (ppc < hh * 0.6) continue; // numbers can't be closer than their own size
        const inl = [], seen = new Set();
        for (const W of ws) {
          const vx = W.x - A.x, vy = W.y - A.y;
          const t = vx * dx + vy * dy, p = Math.abs(-vx * dy + vy * dx);
          if (p > Math.max(hh * 0.7, ppc * 0.3)) continue;
          if (Math.abs(t - (W.n - A.n) * ppc) > ppc * 0.22) continue;
          if (seen.has(W.n)) continue;
          seen.add(W.n); inl.push(W);
        }
        if (inl.length >= 5 && inl.length / (Math.max(...inl.map(w => w.n)) - Math.min(...inl.map(w => w.n)) + 1) >= 0.5 && (!best || inl.length > best.inl.length || (inl.length === best.inl.length && dn > best.dn)))
          best = { inl, dx, dy, dn };
      }
      if (!best) break;
      const inl = best.inl.sort((a, b) => a.n - b.n);
      const f = fit(inl, best.dx, best.dy);
      if (!f || f.k <= 0) break;
      const va = inl[0].n, vb = inl[inl.length - 1].n;
      groups.push({ a: f.at(va), b: f.at(vb), va, vb, ppc: f.k, dx: best.dx, dy: best.dy, nums: inl.map(w => w.n), pts: inl.map(w => ({ x: w.x, y: w.y })) });
      ws = ws.filter(w => !inl.includes(w));
    }
    // drop inch scales running parallel to a cm scale (spacing ratio ~2.54)
    return groups.filter(G => !groups.some(H => H !== G && Math.abs(G.dx * H.dx + G.dy * H.dy) > 0.95 && G.ppc / H.ppc > 2.3 && G.ppc / H.ppc < 2.8));
  }
  g.detectTapes = detectTapes;
  if (typeof module !== 'undefined') module.exports = detectTapes;
})(typeof window !== 'undefined' ? window : globalThis);
