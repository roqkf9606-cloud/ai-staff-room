// 사무실 화면: 캔버스에 사무실과 캐릭터를 그리고 움직입니다.
window.Office = (() => {
  const W = 400, H = 720;                 // 사무실 크기 (게임 좌표)
  const TABLE = { x: 200, y: 360, r: 46 };
  const DESKS = [                          // 직원 책상 (왼쪽 3개, 오른쪽 3개)
    { x: 58, y: 215, side: 1 }, { x: 58, y: 365, side: 1 }, { x: 58, y: 515, side: 1 },
    { x: 342, y: 215, side: -1 }, { x: 342, y: 365, side: -1 }, { x: 342, y: 515, side: -1 },
  ];
  const DOOR = { x: 200, y: 668 };
  const SPEED = 75;

  let cv, ctx, scale = 1, ox = 0, oy = 0, dpr = 1, bg;
  let chars = [], player, t0 = performance.now(), mode = 'free', hooks = {};

  // ---------- 캐릭터 ----------
  function makeChar(id, name, color, hair, i) {
    const d = DESKS[i % DESKS.length];
    return { id, name, color, hair, desk: d, x: d.x + 44 * d.side, y: d.y + 40, tx: null, path: [], dir: 1,
             state: 'idle', wait: Math.random() * 2, bubble: null, sit: false, phase: Math.random() * 6 };
  }
  function setTeam(list) {
    const old = Object.fromEntries(chars.map(c => [c.id, c]));
    chars = list.map((s, i) => {
      const c = old[s.id] || makeChar(s.id, s.name, s.color, s.hair, i);
      c.desk = DESKS[i % DESKS.length]; c.name = s.name; c.color = s.color;
      return c;
    });
    if (mode === 'free') chars.forEach(c => { if (c.state !== 'walk') c.state = 'idle'; });
  }
  const workSpot = c => ({ x: c.desk.x + 40 * c.desk.side, y: c.desk.y + 4 });
  function seatSpot(i, n) {
    const a = Math.PI / 2 + (i + 1) * (2 * Math.PI) / (n + 1);
    return { x: TABLE.x + Math.cos(a) * 72, y: TABLE.y + Math.sin(a) * 66 + 6 };
  }
  const playerSeat = () => ({ x: TABLE.x, y: TABLE.y + 80 });

  // 가운데 테이블을 돌아가는 길
  function route(from, to) {
    const dx = to.x - from.x, dy = to.y - from.y, L2 = dx * dx + dy * dy || 1;
    let t = ((TABLE.x - from.x) * dx + (TABLE.y - from.y) * dy) / L2; t = Math.max(0, Math.min(1, t));
    const px = from.x + dx * t, py = from.y + dy * t, d = Math.hypot(px - TABLE.x, py - TABLE.y);
    if (d > 66 || t <= 0 || t >= 1) return [to];
    let nx = px - TABLE.x, ny = py - TABLE.y; const nl = Math.hypot(nx, ny);
    if (nl < 1) { nx = -dy; ny = dx; } const k = 82 / Math.hypot(nx, ny);
    return [{ x: TABLE.x + nx * k, y: TABLE.y + ny * k }, to];
  }
  function goTo(c, p, then) { c.path = route(c, p); c.state = 'walk'; c.sit = false; c.then = then || null; }

  function freePoint() {
    for (let i = 0; i < 40; i++) {
      const p = { x: 110 + Math.random() * 180, y: 150 + Math.random() * 470 };
      if (Math.hypot(p.x - TABLE.x, p.y - TABLE.y) > 80) return p;
    }
    return { x: 200, y: 600 };
  }
  function clampFree(p) {
    let x = Math.max(28, Math.min(W - 28, p.x)), y = Math.max(140, Math.min(H - 40, p.y));
    for (const d of DESKS) if (Math.abs(x - d.x) < 36 && Math.abs(y - d.y) < 26) x = d.x + 46 * d.side;
    return { x, y };
  }

  // ---------- 외부에서 부르는 동작 ----------
  function gather() {
    mode = 'meeting';
    chars.forEach((c, i) => { c.bubble = null; c.mark = null; goTo(c, seatSpot(i, chars.length), () => { c.state = 'seat'; c.sit = true; c.dir = TABLE.x > c.x ? 1 : -1; }); });
  }
  function release() {
    mode = 'free';
    chars.forEach(c => { c.bubble = null; if (c.state === 'seat' || c.state === 'work' || c.state === 'done') { c.state = 'idle'; c.sit = false; c.wait = Math.random() * 1.5; } });
  }
  function toDesks() {
    mode = 'working';
    chars.forEach(c => { c.bubble = null; c.mark = null; goTo(c, workSpot(c), () => { c.state = 'work'; c.sit = true; c.dir = -c.desk.side; c.bubble = c.mark || 'dots'; }); });
  }
  function review() {
    chars.forEach((c, i) => {
      if (c.mark === 'err') return;
      c.mark = null;
      const mate = chars[(i + 1) % chars.length];
      if (!mate || mate === c) return;
      c.bubble = null;
      const s = workSpot(mate);
      goTo(c, { x: s.x + 18 * mate.desk.side, y: s.y + 22 }, () => {
        c.state = 'visit'; c.bubble = c.mark || 'q';
        setTimeout(() => { if (mode !== 'working') return; goTo(c, workSpot(c), () => { c.state = 'work'; c.sit = true; c.dir = -c.desk.side; c.bubble = c.mark || 'dots'; }); }, 1800);
      });
    });
  }
  function mark(id, kind) { const c = chars.find(x => x.id === id); if (c) { c.bubble = kind; c.mark = kind === 'dots' ? null : kind; } }
  function finalMeeting(chairId) { gather(); setTimeout(() => mark(chairId, 'dots'), 600); }
  function walkPlayerToTable() { goTo(player, playerSeat(), () => { player.state = 'seat'; player.sit = true; player.dir = 1; }); }

  // ---------- 그리기 ----------
  function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
  function drawBackground() {
    bg = document.createElement('canvas'); bg.width = W * 2; bg.height = H * 2;
    const g = bg.getContext('2d'); g.scale(2, 2);
    // 바닥 (나무 마루)
    g.fillStyle = '#e9cfa3'; g.fillRect(0, 0, W, H);
    for (let y = 120; y < H; y += 22) {
      g.fillStyle = (y / 22) % 2 ? '#e3c697' : '#edd5ab'; g.fillRect(0, y, W, 22);
      g.fillStyle = 'rgba(120,80,40,.12)'; g.fillRect(0, y, W, 1);
      for (let x = ((y / 22) % 3) * 40; x < W; x += 120) g.fillRect(x, y, 1, 22);
    }
    // 벽과 창문
    g.fillStyle = '#2f5d55'; g.fillRect(0, 0, W, 120);
    g.fillStyle = '#244a44'; g.fillRect(0, 112, W, 8);
    for (let x = 30; x < W - 20; x += 118) {
      g.fillStyle = '#cfe9f2'; rr(g, x, 26, 96, 60, 4); g.fill();
      g.fillStyle = '#a9d6e6'; g.fillRect(x, 60, 96, 26);
      g.fillStyle = '#f5f1e6'; g.fillRect(x + 47, 26, 3, 60); g.fillRect(x, 54, 96, 3);
    }
    // 화이트보드
    g.fillStyle = '#fafafa'; rr(g, 140, 92, 120, 18, 3); g.fill();
    g.fillStyle = '#4285f4'; g.fillRect(150, 99, 40, 2); g.fillStyle = '#d97757'; g.fillRect(196, 99, 26, 2); g.fillStyle = '#10a37f'; g.fillRect(150, 104, 60, 2);
    // 러그 + 원형 테이블 의자
    g.fillStyle = '#c8553d'; g.beginPath(); g.ellipse(TABLE.x, TABLE.y + 8, 112, 102, 0, 0, 7); g.fill();
    g.strokeStyle = '#f2d0a4'; g.lineWidth = 3; g.beginPath(); g.ellipse(TABLE.x, TABLE.y + 8, 100, 90, 0, 0, 7); g.stroke();
    // 책상
    for (const d of DESKS) {
      g.fillStyle = 'rgba(0,0,0,.12)'; rr(g, d.x - 30, d.y - 22, 64, 50, 6); g.fill();
      g.fillStyle = '#8a5a3b'; rr(g, d.x - 32, d.y - 26, 64, 50, 6); g.fill();
      g.fillStyle = '#a06c47'; rr(g, d.x - 32, d.y - 26, 64, 44, 6); g.fill();
      // 모니터
      const mx = d.x - 6 * d.side;
      g.fillStyle = '#2b2b2b'; rr(g, mx - 6, d.y - 20, 12, 34, 2); g.fill();
      g.fillStyle = '#3d4a5c'; rr(g, mx - 4, d.y - 17, 8, 28, 1); g.fill();
      g.fillStyle = '#ddd'; rr(g, d.x + 12 * d.side - 4, d.y - 10, 8, 20, 2); g.fill();   // 키보드
      g.fillStyle = '#f4f4f4'; g.fillRect(d.x - 26 * d.side - 5, d.y + 6, 10, 12);         // 서류
      // 의자
      g.fillStyle = '#39444f'; rr(g, d.x + 40 * d.side - 9, d.y - 2, 18, 18, 5); g.fill();
    }
    // 화분, 커피머신, 문
    const plant = (x, y) => { g.fillStyle = '#b5652e'; rr(g, x - 9, y, 18, 16, 3); g.fill(); g.fillStyle = '#3f8f4e';
      [[0, -8, 10], [-8, -2, 8], [8, -2, 8], [0, -16, 7]].forEach(([a, b, r]) => { g.beginPath(); g.arc(x + a, y + b, r, 0, 7); g.fill(); }); };
    plant(22, 140); plant(378, 140); plant(22, 640); plant(378, 640);
    g.fillStyle = '#555'; rr(g, 300, 128, 34, 26, 4); g.fill(); g.fillStyle = '#c0392b'; g.fillRect(306, 134, 8, 4); g.fillStyle = '#fff'; rr(g, 318, 140, 8, 10, 2); g.fill();
    g.fillStyle = '#6b4a32'; g.fillRect(DOOR.x - 34, H - 14, 68, 14); g.fillStyle = '#d9b27c'; g.fillRect(DOOR.x - 30, H - 12, 60, 12);
  }
  function drawTable(g) {
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(TABLE.x + 3, TABLE.y + 10, TABLE.r + 2, TABLE.r - 6, 0, 0, 7); g.fill();
    g.fillStyle = '#7a4a2c'; g.beginPath(); g.ellipse(TABLE.x, TABLE.y + 6, TABLE.r, TABLE.r - 8, 0, 0, 7); g.fill();
    g.fillStyle = '#b07a4f'; g.beginPath(); g.ellipse(TABLE.x, TABLE.y, TABLE.r, TABLE.r - 8, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.ellipse(TABLE.x - 12, TABLE.y - 10, 18, 8, -0.4, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.fillRect(TABLE.x - 10, TABLE.y - 4, 14, 10); g.fillStyle = '#f7e7c4'; g.fillRect(TABLE.x + 8, TABLE.y + 2, 10, 8);
    if (mode === 'free') { // 회의 시작 안내 표시
      const a = 0.5 + 0.5 * Math.sin(performance.now() / 300);
      g.strokeStyle = `rgba(255,255,255,${0.35 + 0.4 * a})`; g.lineWidth = 2; g.setLineDash([6, 6]);
      g.beginPath(); g.ellipse(TABLE.x, TABLE.y + 4, 92, 84, 0, 0, 7); g.stroke(); g.setLineDash([]);
    }
  }
  function drawChar(g, c, now, isPlayer) {
    const walking = c.state === 'walk', ph = walking ? Math.sin(now / 90 + c.phase) : 0;
    const y = c.y + (c.sit ? 2 : 0) - (walking ? Math.abs(ph) * 1.5 : 0), x = c.x;
    g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(x, c.y + 1, 10, 4, 0, 0, 7); g.fill();
    if (!c.sit) { g.fillStyle = '#2d2d38'; g.fillRect(x - 5, y - 8 + ph * 2, 4, 8 - ph * 2); g.fillRect(x + 1, y - 8 - ph * 2, 4, 8 + ph * 2); }
    // 몸
    g.fillStyle = c.color; rr(g, x - 8, y - 22, 16, 15, 5); g.fill();
    if (isPlayer) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - 3, y - 22); g.lineTo(x + 3, y - 22); g.lineTo(x, y - 17); g.fill(); g.fillStyle = '#c0392b'; g.fillRect(x - 1, y - 20, 2, 8); }
    const typing = c.state === 'work' && c.bubble === 'dots' ? Math.sin(now / 70 + c.phase) * 1.5 : 0;
    g.fillStyle = '#f2c9a0'; g.beginPath(); g.arc(x + c.dir * 8, y - 14 + typing, 2.5, 0, 7); g.fill();
    // 머리
    g.fillStyle = '#f2c9a0'; g.beginPath(); g.arc(x, y - 29, 8, 0, 7); g.fill();
    g.fillStyle = c.hair; g.beginPath(); g.arc(x, y - 31, 8.4, Math.PI * 1.02, Math.PI * 1.98); g.fill(); g.fillRect(x - 8.4, y - 32, 16.8, 3);
    g.fillStyle = '#2b2b2b'; g.fillRect(x + c.dir * 2 - 1, y - 29, 2, 2.5); g.fillRect(x + c.dir * 5.5 - 1, y - 29, 2, 2.5);
    // 이름표
    g.font = '600 10px -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif'; g.textAlign = 'center';
    const tw = g.measureText(c.name).width + 10;
    g.fillStyle = isPlayer ? '#13302a' : 'rgba(255,255,255,.92)'; rr(g, x - tw / 2, y - 52, tw, 14, 7); g.fill();
    g.fillStyle = isPlayer ? '#fff' : '#1d2b27'; g.fillText(c.name, x, y - 41.5);
    if (c.bubble) drawBubble(g, x + 12, y - 66, c.bubble, now);
  }
  function drawBubble(g, x, y, kind, now) {
    const col = { dots: '#ffffff', done: '#19a374', err: '#d9534f', q: '#ffe08a' }[kind] || '#fff';
    g.fillStyle = 'rgba(0,0,0,.15)'; rr(g, x - 13, y - 9, 28, 18, 9); g.fill();
    g.fillStyle = col; rr(g, x - 14, y - 10, 28, 18, 9); g.fill();
    g.beginPath(); g.moveTo(x - 8, y + 7); g.lineTo(x - 12, y + 13); g.lineTo(x - 2, y + 7); g.fill();
    if (kind === 'dots') { for (let i = 0; i < 3; i++) { g.fillStyle = Math.floor(now / 250) % 3 === i ? '#19a374' : '#9aa8a2'; g.beginPath(); g.arc(x - 6 + i * 6, y - 1, 2.2, 0, 7); g.fill(); } }
    else { g.fillStyle = kind === 'q' ? '#7a5200' : '#fff'; g.font = '700 12px sans-serif'; g.textAlign = 'center'; g.fillText(kind === 'done' ? '✓' : kind === 'err' ? '!' : '?', x, y + 3.5); }
  }

  // ---------- 움직임 ----------
  function step(c, dt) {
    if (c.state === 'walk') {
      const p = c.path[0];
      if (!p) { c.state = 'idle'; return; }
      const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy);
      if (Math.abs(dx) > 1) c.dir = dx > 0 ? 1 : -1;
      if (d < 2) { c.x = p.x; c.y = p.y; c.path.shift(); if (!c.path.length) { c.state = 'idle'; const f = c.then; c.then = null; f?.(); } return; }
      const s = Math.min(d, SPEED * dt); c.x += dx / d * s; c.y += dy / d * s;
    } else if (c.state === 'idle' && c !== player && mode === 'free') {
      c.wait -= dt;
      if (c.wait <= 0) { c.wait = 1.5 + Math.random() * 3.5;
        const r = Math.random();
        goTo(c, r < 0.35 ? workSpot(c) : r < 0.45 ? { x: 290 + Math.random() * 40, y: 168 } : freePoint(),
          () => { if (mode === 'free' && Math.random() < 0.5 && Math.hypot(c.x - workSpot(c).x, c.y - workSpot(c).y) < 3) { c.sit = true; c.dir = -c.desk.side; } });
      }
    }
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
    chars.forEach(c => step(c, dt)); step(player, dt);
    if (mode === 'free' && player.state !== 'walk' && Math.hypot(player.x - TABLE.x, player.y - TABLE.y) < 100 && !player.atTable) {
      player.atTable = true; hooks.onTable?.();
    }
    if (Math.hypot(player.x - TABLE.x, player.y - TABLE.y) > 110) player.atTable = false;
    // 그리기
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#d9bd8f'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    ctx.drawImage(bg, 0, 0, W, H);
    const items = [...chars.map(c => ({ y: c.y, c })), { y: player.y, c: player, me: true }, { y: TABLE.y + 8, table: true }].sort((a, b) => a.y - b.y);
    for (const it of items) it.table ? drawTable(ctx) : drawChar(ctx, it.c, now, it.me);
    if (player.target) { ctx.strokeStyle = 'rgba(19,48,42,.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(player.target.x, player.target.y, 9, 4, 0, 0, 7); ctx.stroke(); if (player.state !== 'walk') player.target = null; }
    raf = requestAnimationFrame(frame);
  }
  let raf;

  function resize() {
    const r = cv.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    scale = Math.min(r.width / W, r.height / H); ox = (r.width - W * scale) / 2; oy = (r.height - H * scale) / 2;
  }
  function onTap(e) {
    const r = cv.getBoundingClientRect();
    const p = { x: (e.clientX - r.left - ox) / scale, y: (e.clientY - r.top - oy) / scale };
    const hit = chars.find(c => Math.abs(p.x - c.x) < 14 && p.y > c.y - 42 && p.y < c.y + 4);
    if (hit) return hooks.onChar?.(hit.id);
    if (Math.hypot(p.x - player.x, p.y - player.y + 20) < 16) return;
    if (mode === 'working') return hooks.onBusyTap?.();
    if (Math.hypot(p.x - TABLE.x, p.y - TABLE.y) < 90) { player.target = playerSeat(); return walkPlayerToTable(); }
    if (mode === 'meeting') { hooks.onLeaveTable?.(); }
    const q = clampFree(p); player.target = q; player.atTable = false; goTo(player, q);
  }

  function init(canvas, h) {
    cv = canvas; ctx = cv.getContext('2d'); hooks = h;
    player = { id: 'me', name: '대표님', color: '#1f3a5f', hair: '#2b211c', x: DOOR.x, y: DOOR.y - 20, path: [], dir: 1, state: 'idle', sit: false, phase: 0, bubble: null };
    drawBackground(); resize();
    addEventListener('resize', resize);
    cv.addEventListener('click', onTap);
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else { t0 = performance.now(); raf = requestAnimationFrame(frame); } });
    raf = requestAnimationFrame(frame);
  }
  return { init, setTeam, gather, release, toDesks, review, mark, finalMeeting, walkPlayerToTable,
           get mode() { return mode; }, leaveTable() { goTo(player, { x: TABLE.x, y: TABLE.y + 140 }); release(); } };
})();
