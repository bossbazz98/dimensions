// AR measuring with WebXR hit-test (Android Chrome + Google Play Services for AR).
// Needs no ruler: the phone's motion tracking measures real distances in metres.
(function () {
  const $ = id => document.getElementById(id);
  const ui = $('arUI'), cv = $('arCv'), cx = cv.getContext('2d');
  const NAME = { w: 'กว้าง', l: 'ยาว', h: 'สูง' };
  const COL = { w: '#ff5a1f', l: '#1e88e5', h: '#2e9d4e' };
  let session = null, refSpace = null, hitSource = null, gl = null;
  let mode = 'w', pts = { w: [], l: [], h: [] }, cur = null, hitOk = false, viewer = null, lastView = null;

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cm = (a, b) => len(sub(a, b)) * 100;
  const fmt = n => (Math.round(n * 10) / 10).toFixed(1);
  const edges = () => (window.dimApp && window.dimApp.flat() ? ['w', 'l'] : ['w', 'l', 'h']);

  async function check() {
    const btn = $('arStart'), note = $('arNote');
    let ok = false;
    try { ok = !!(navigator.xr && window.isSecureContext && await navigator.xr.isSessionSupported('immersive-ar')); } catch (e) { }
    if (ok) {
      btn.hidden = false;
      note.textContent = 'แม่นสุด: วัดจากการเคลื่อนไหวของกล้อง คลาดเคลื่อนราว 0.5–2 cm ถ้าวัดใกล้ๆ (30–100 cm) ในที่มีแสงพอ ใช้ได้ทั้งกล่องและซอง';
    } else {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
      note.textContent = ios
        ? 'iPhone ยังวัดแบบ AR บนเว็บไม่ได้ (Safari ไม่รองรับ) ใช้วัดจากรูปด้านล่าง โดยวางกระดาษ A4 หรือบัตรไว้ข้างของ หรือใช้แอป "วัดขนาด" (Measure) ที่มากับ iPhone'
        : 'เครื่องหรือเบราว์เซอร์นี้ยังวัดแบบ AR ไม่ได้ ให้เปิดลิงก์นี้ใน Chrome และติดตั้ง/อัปเดต "Google Play Services for AR" จาก Play Store แล้วเปิดใหม่ ระหว่างนี้ใช้วัดจากรูปด้านล่างได้';
    }
  }

  function setMode(m) {
    mode = m;
    ui.querySelectorAll('.arModes button').forEach(b => b.classList.toggle('on', b.dataset.a === m));
    hint();
  }
  function hint() {
    let t;
    const p = pts[mode];
    if (edges().every(k => pts[k].length === 2)) t = 'วัดครบแล้ว กด "เสร็จ" เพื่อดูน้ำหนัก (แตะปุ่มด้านบนเพื่อวัดด้านนั้นใหม่)';
    else if (!hitOk && !(mode === 'h' && p.length === 1)) t = 'ส่องกล้องไปที่พื้นหรือโต๊ะ แล้วขยับมือถือช้าๆ ไปมาจนเห็นวงกลม';
    else if (mode === 'h') t = p.length === 0 ? 'สูง: เล็งวงกลมที่มุมล่างของกล่อง (บนพื้น) แล้วกด วางจุด'
      : p.length === 1 ? 'ยกมือถือขึ้น เล็งจุดกลางจอที่มุมบนของกล่อง แล้วกด วางจุด' : 'วัดสูงแล้ว กดปุ่มด้านบนเพื่อวัดใหม่';
    else t = p.length === 0 ? `${NAME[mode]}: เล็งวงกลมที่มุมหนึ่งของขอบ แล้วกด วางจุด`
      : p.length === 1 ? 'เลื่อนไปที่อีกมุมหนึ่ง แล้วกด วางจุด' : `วัด${NAME[mode]}แล้ว`;
    $('arHint').textContent = t;
    for (const k of ['w', 'l', 'h']) $('a' + k).textContent = pts[k].length === 2 ? fmt(cm(pts[k][0], pts[k][1])) + ' cm' : '–';
    ui.querySelector('[data-a=h]').style.display = edges().includes('h') ? '' : 'none';
  }

  // point on the vertical line through base that is closest to the viewing ray
  function vertical(base) {
    if (!viewer) return null;
    const m = viewer.transform.matrix, o = [m[12], m[13], m[14]], d = [-m[8], -m[9], -m[10]];
    const u = [0, 1, 0], w0 = sub(base, o), b = dot(u, d), dd = dot(d, d);
    const den = dd - b * b; // a = |u|^2 = 1
    if (Math.abs(den) < 1e-6) return null;
    const s = (b * dot(d, w0) - dd * dot(u, w0)) / den;
    return [base[0], base[1] + Math.max(0, s), base[2]];
  }
  function target() {
    const p = pts[mode];
    if (mode === 'h' && p.length === 1) return vertical(p[0]);
    return hitOk ? cur : null;
  }

  function add() {
    const p = pts[mode], q = target();
    if (!q) return;
    if (p.length >= 2) pts[mode] = [];
    pts[mode].push(q.slice());
    if (pts[mode].length === 2) {
      window.dimApp && window.dimApp.setCm(mode, cm(pts[mode][0], pts[mode][1]));
      if (navigator.vibrate) navigator.vibrate(30);
      const nx = edges().find(k => pts[k].length < 2);
      if (nx) setMode(nx);
    }
    hint();
  }
  function undo() {
    if (pts[mode].length) pts[mode].pop();
    else { const k = [...edges()].reverse().find(k => pts[k].length); if (k) { setMode(k); pts[k].pop(); } }
    hint();
  }

  function project(p) {
    if (!lastView) return null;
    const P = lastView.projectionMatrix, V = lastView.transform.inverse.matrix;
    const v = [0, 0, 0, 0];
    for (let r = 0; r < 4; r++) v[r] = V[r] * p[0] + V[4 + r] * p[1] + V[8 + r] * p[2] + V[12 + r];
    const c = [0, 0, 0, 0];
    for (let r = 0; r < 4; r++) c[r] = P[r] * v[0] + P[4 + r] * v[1] + P[8 + r] * v[2] + P[12 + r] * v[3];
    if (c[3] <= 0.001) return null;
    return { x: (c[0] / c[3] + 1) / 2 * cv.width, y: (1 - c[1] / c[3]) / 2 * cv.height };
  }
  function label(txt, a, b, k) {
    const s = devicePixelRatio;
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    cx.font = `600 ${18 * s}px Prompt,sans-serif`;
    const tw = cx.measureText(txt).width;
    cx.fillStyle = '#000c'; cx.fillRect(m.x - tw / 2 - 8 * s, m.y - 30 * s, tw + 16 * s, 28 * s);
    cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.fillText(txt, m.x, m.y - 10 * s);
  }
  function seg(a, b, col, txt) {
    const A = project(a), B = project(b);
    if (!A || !B) return;
    const s = devicePixelRatio;
    cx.strokeStyle = col; cx.lineWidth = 4 * s; cx.beginPath(); cx.moveTo(A.x, A.y); cx.lineTo(B.x, B.y); cx.stroke();
    for (const q of [A, B]) { cx.beginPath(); cx.arc(q.x, q.y, 7 * s, 0, 7); cx.fillStyle = col; cx.fill(); cx.lineWidth = 2 * s; cx.strokeStyle = '#fff'; cx.stroke(); }
    if (txt) label(txt, A, B);
  }
  function render() {
    const s = devicePixelRatio, W = Math.round(innerWidth * s), H = Math.round(innerHeight * s);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    cx.clearRect(0, 0, W, H);
    for (const k of edges()) {
      const p = pts[k];
      if (p.length === 2) seg(p[0], p[1], COL[k], fmt(cm(p[0], p[1])) + ' cm');
      else if (p.length === 1 && k === mode) { const q = target(); if (q) seg(p[0], q, COL[k], fmt(cm(p[0], q)) + ' cm'); }
    }
    // reticle
    const q = target(), R = q && project(q);
    const c = R || { x: W / 2, y: H / 2 };
    cx.lineWidth = 3 * s; cx.strokeStyle = q ? '#fff' : '#fff7';
    cx.beginPath(); cx.arc(c.x, c.y, 16 * s, 0, 7); cx.stroke();
    cx.beginPath(); cx.arc(c.x, c.y, 3 * s, 0, 7); cx.fillStyle = q ? '#fff' : '#fff7'; cx.fill();
  }

  function onFrame(t, frame) {
    if (!session) return;
    session.requestAnimationFrame(onFrame);
    const layer = session.renderState.baseLayer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    viewer = frame.getViewerPose(refSpace);
    if (viewer) lastView = viewer.views[0];
    const hits = hitSource ? frame.getHitTestResults(hitSource) : [];
    const was = hitOk;
    if (hits.length) { const p = hits[0].getPose(refSpace); if (p) { const o = p.transform.position; cur = [o.x, o.y, o.z]; hitOk = true; } }
    else hitOk = false;
    if (was !== hitOk) hint();
    render();
  }

  async function start() {
    if (session) return;
    ui.hidden = false;
    try {
      session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test', 'local', 'dom-overlay'], domOverlay: { root: ui }
      });
    } catch (e) {
      ui.hidden = true; session = null;
      $('arNote').textContent = 'เปิดกล้อง AR ไม่สำเร็จ (' + (e.message || e) + ') ลองอัปเดต Google Play Services for AR และ Chrome แล้วลองใหม่ หรือใช้วัดจากรูปด้านล่าง';
      return;
    }
    pts = { w: [], l: [], h: [] }; hitOk = false; cur = null;
    const c = document.createElement('canvas');
    gl = c.getContext('webgl', { xrCompatible: true, alpha: true });
    session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
    refSpace = await session.requestReferenceSpace('local');
    const vs = await session.requestReferenceSpace('viewer');
    hitSource = await session.requestHitTestSource({ space: vs });
    session.addEventListener('end', () => { session = null; hitSource = null; ui.hidden = true; });
    session.addEventListener('select', add); // tap anywhere on the camera view
    setMode(edges()[0]);
    session.requestAnimationFrame(onFrame);
  }

  // taps on our buttons must not also place a point
  ui.querySelectorAll('button').forEach(b => b.addEventListener('beforexrselect', e => e.preventDefault()));
  ui.querySelector('.arTop').addEventListener('beforexrselect', e => e.preventDefault());
  ui.querySelector('.arBot').addEventListener('beforexrselect', e => e.preventDefault());
  ui.querySelectorAll('.arModes button').forEach(b => b.addEventListener('click', () => { pts[b.dataset.a] = pts[b.dataset.a].length === 2 ? [] : pts[b.dataset.a]; setMode(b.dataset.a); }));
  $('arAdd').addEventListener('click', add);
  $('arUndo').addEventListener('click', undo);
  $('arDone').addEventListener('click', () => {
    if (session) session.end();
    const out = document.getElementById('out');
    if (out) out.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  $('arStart').addEventListener('click', start);
  check();
})();
