{
const COLORS = {claude:'#d97757',chatgpt:'#10a37f',gemini:'#4285f4',llama:'#0866ff',deepseek:'#4d6bfe',qwen:'#7b5cff'};
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = { get(k, d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch{return d}}, set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}} };
const PLUGINS = window.PLUGINS || [];
const NativeApp = window.Capacitor?.Plugins?.App;
// cfg: { keys: {google, groq, openrouter, anthropic}, models: {staffId: model}, chair }
let cfg = store.get('cfg2', { keys: {}, models: {} }), chosen = new Set(store.get('plugins', [])), busy = false;
const save = () => store.set('cfg2', cfg);

const staffList = () => STAFF_DEFS.map(d => ({ ...d, key: cfg.keys[d.provider] || '', model: cfg.models[d.id] || d.model }));
const connected = () => staffList().filter(s => s.key);
const isMock = () => connected().length === 0;
const team = () => isMock() ? staffList().slice(0, 3) : connected();
const byId = id => STAFF_DEFS.find(s => s.id === id) || { name: id || '', role: '' };

function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 2000); }

let renderTeam = function () {
  $('team').innerHTML = team().map(s => `<span class="chip"><span class="dot" style="background:${COLORS[s.id]}"></span>${esc(s.name)}</span>`).join('')
    + (isMock() ? '<span class="chip mock">연습 모드 · 설정에서 AI 연결</span>' : '');
};
function renderPlugins() {
  [...chosen].forEach(id => PLUGINS.some(p => p.id === id) || chosen.delete(id));
  const groups = {};
  PLUGINS.forEach(p => (groups[p.kind === '스킬' ? '스킬 · ' + p.group : '플러그인'] ||= []).push(p));
  $('plugs').innerHTML = Object.entries(groups).map(([g, list]) => `<h3>${esc(g)}</h3>` + list.map(p =>
    `<label><input type="checkbox" value="${esc(p.id)}" ${chosen.has(p.id)?'checked':''}><span>${esc(p.name)}<small>${esc(p.description)}</small></span></label>`).join('')).join('');
  $('plugCount').textContent = chosen.size;
}
$('plugs').addEventListener('change', e => { e.target.checked ? chosen.add(e.target.value) : chosen.delete(e.target.value); store.set('plugins', [...chosen]); $('plugCount').textContent = chosen.size; });
$('plugBtn').onclick = () => $('plugs').hidden = !$('plugs').hidden;

// ---------- 설정: 연결 카드 ----------
function renderSettings() {
  $('provList').innerHTML = Object.entries(PROVIDERS).map(([id, p]) => {
    const on = !!cfg.keys[id], who = STAFF_DEFS.filter(s => s.provider === id).map(s => s.name).join(', ');
    const badge = on ? '<span class="badge on">연결됨</span>' : p.free ? '<span class="badge off">무료</span>' : '<span class="badge paid">유료</span>';
    const body = on
      ? `<div class="btnrow"><button type="button" class="ghost" data-off="${id}">연결 끊기</button></div>`
      : p.how === 'login'
        ? `<button type="button" class="connect" data-login="${id}" style="margin-top:8px">로그인해서 연결하기</button>
           <details style="margin-top:8px"><summary style="font-size:14px;color:var(--mute)">로그인이 안 되면 키로 연결</summary>
           <input id="key-${id}" type="password" autocomplete="off" placeholder="키 붙여넣기 (sk-or-…)">
           <div class="btnrow"><a class="ghost" href="${esc(p.keyUrl)}" target="_blank" rel="noopener">키 받으러 가기</a><button type="button" class="connect" data-save="${id}">연결</button></div></details>`
        : `<input id="key-${id}" type="password" autocomplete="off" placeholder="키 붙여넣기">
           <div class="btnrow"><a class="ghost" href="${esc(p.keyUrl)}" target="_blank" rel="noopener">${p.free ? '무료 키 받으러 가기' : '키 받으러 가기'}</a><button type="button" class="connect" data-save="${id}">연결</button></div>`;
    return `<div class="ai"><b>${esc(p.name)} ${badge}</b><p class="who">직원: ${esc(who)}</p><small>${esc(p.note)}</small>${body}</div>`;
  }).join('');
  $('chair').innerHTML = STAFF_DEFS.map(s => `<option value="${s.id}" ${(cfg.chair || 'gemini') === s.id ? 'selected' : ''}>${esc(s.name)}${cfg.keys[s.provider] ? '' : ' (연결 안 됨)'}</option>`).join('');
}
function openSettings() { renderSettings(); $('settings').hidden = false; }
function closeSettings() { $('settings').hidden = true; renderTeam(); }
$('setBtn').onclick = openSettings;
$('closeSet').onclick = closeSettings;
$('chair').onchange = () => { cfg.chair = $('chair').value; save(); };
$('provList').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.off) { delete cfg.keys[t.dataset.off]; save(); renderSettings(); renderTeam(); toast('연결을 끊었어요'); }
  if (t.dataset.save) {
    const id = t.dataset.save, k = $('key-' + id).value.trim();
    if (!k) return toast('키를 붙여넣어 주세요');
    cfg.keys[id] = k; save(); renderSettings(); renderTeam(); toast(PROVIDERS[id].name + ' 연결됨');
  }
  if (t.dataset.login === 'openrouter') startOpenRouter();
});

// OpenRouter 로그인 (OAuth PKCE)
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function startOpenRouter() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  store.set('orVerifier', verifier);
  const back = location.protocol === 'https:' ? location.origin + location.pathname : '';
  location.href = 'https://openrouter.ai/auth?' + new URLSearchParams({ ...(back && { callback_url: back }), code_challenge: challenge, code_challenge_method: 'S256' });
}
async function exchange(code) {
  toast('OpenRouter 연결하는 중…');
  try {
    const r = await fetch('https://openrouter.ai/api/v1/auth/keys', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: store.get('orVerifier', ''), code_challenge_method: 'S256' }) });
    const j = await r.json();
    if (!r.ok || !j.key) throw new Error(j.error?.message || '코드가 맞지 않아요');
    cfg.keys.openrouter = j.key; save(); toast('OpenRouter 연결됨');
  } catch (e) { toast('연결 실패: ' + e.message); }
  renderSettings(); renderTeam();
}

// ---------- 사무실 + 회의 ----------
const HAIR = {claude:'#5a3a2a',chatgpt:'#1e1e1e',gemini:'#3b2a1a',llama:'#c9a15b',deepseek:'#222a44',qwen:'#6b3fa0'};
const lastAnswer = {};
let finalText = '', logCount = 0;
const sheets = ['meeting', 'log', 'info'];
const anyOpen = () => sheets.find(id => !$(id).hidden);
const closeSheet = id => { $(id).hidden = true; };
const hint = t => { $('hint').textContent = t; };
document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) closeSheet(c.dataset.close); });

function syncOffice() { Office.setTeam(team().map(s => ({ id: s.id, name: s.name, color: COLORS[s.id], hair: HAIR[s.id] || '#333' }))); }
const _renderTeam = renderTeam;
renderTeam = function () { _renderTeam(); syncOffice(); };

Office.init($('world'), {
  onTable() {
    if (busy) return;
    Office.gather(); hint('직원들이 모이는 중…');
    setTimeout(() => { if (Office.mode === 'meeting' && !busy) { $('meeting').hidden = false; hint('회의 중 · 일을 맡겨 보세요'); } }, 1600);
  },
  onLeaveTable() { $('meeting').hidden = true; Office.release(); hint('바닥을 눌러 이동 · 가운데 테이블로 가면 회의 시작'); },
  onChar(id) {
    const s = byId(id);
    $('infoName').textContent = s.name; $('infoRole').textContent = s.role;
    $('infoBody').textContent = lastAnswer[id] || (busy ? '지금 일하는 중이에요…' : '아직 맡은 일이 없어요. 테이블에서 일을 맡겨 보세요.');
    $('info').hidden = false;
  },
  onBusyTap() { toast('직원들이 일하는 중이에요. 끝나면 테이블에 모여요'); },
});
$('leaveBtn').onclick = () => { $('meeting').hidden = true; Office.leaveTable(); hint('바닥을 눌러 이동 · 가운데 테이블로 가면 회의 시작'); };
$('logBtn').onclick = () => { $('log').hidden = false; logCount = 0; $('logN').hidden = true; const f = $('feed'); f.scrollTop = f.scrollHeight; };
$('resultBtn').onclick = () => { $('infoName').textContent = '최종 결론'; $('infoRole').textContent = ''; $('infoBody').textContent = finalText; $('info').hidden = false; };
$('newBtn').onclick = () => {
  if (busy) return toast('회의가 끝난 뒤에 비울 수 있어요');
  $('feed').innerHTML = '<div class="empty" id="empty"><b>아직 회의가 없어요</b>가운데 원형 테이블로 가서 직원들에게 일을 맡겨 보세요.</div>';
};
$('feed').addEventListener('click', async e => {
  const b = e.target.closest('.copy'); if (!b) return;
  try { await navigator.clipboard.writeText(b.parentElement.querySelector('.ftext').textContent); toast('복사했어요'); }
  catch { toast('복사하지 못했어요. 글자를 길게 눌러 복사해 주세요'); }
});

const q = $('q');
$('ask').onclick = async () => {
  const text = q.value.trim();
  if (!text) return toast('맡길 일을 입력해 주세요');
  if (busy) return;
  busy = true; $('meeting').hidden = true; $('plugs').hidden = true; $('empty')?.remove(); q.value = ''; q.blur();
  $('resultBtn').hidden = true; Object.keys(lastAnswer).forEach(k => delete lastAnswer[k]);
  const feed = $('feed');
  feed.insertAdjacentHTML('beforeend', `<div class="q">${esc(text)}</div>`);
  const add = html => { feed.insertAdjacentHTML('beforeend', html); feed.scrollTop = feed.scrollHeight; if ($('log').hidden) { logCount++; $('logN').textContent = logCount; $('logN').hidden = false; } };
  const send = d => {
    const s = byId(d.id);
    if (d.type === 'start' && d.plugins.length) add(`<div class="round">켜진 플러그인·스킬: ${esc(d.plugins.join(', '))}</div>`);
    if (d.type === 'round') {
      add(`<div class="round">${esc(d.title)}</div>`);
      if (d.stage === 'work') { Office.toDesks(); hint('각자 자리에서 일하는 중…'); }
      if (d.stage === 'review') { Office.review(); hint('서로의 답을 검토하는 중…'); }
      if (d.stage === 'final') { Office.finalMeeting(d.chair); hint(`테이블에 모여 ${byId(d.chair).name}이(가) 정리하는 중…`); }
    }
    if (d.type === 'msg') { lastAnswer[d.id] = d.text; Office.mark(d.id, 'done');
      add(`<details class="msg"><summary><span class="dot" style="background:${COLORS[d.id]}"></span>${esc(s.name)} <span class="role">${esc(s.role)}</span></summary><div class="body">${esc(d.text)}</div></details>`); }
    if (d.type === 'error') { if (d.id) { Office.mark(d.id, 'err'); lastAnswer[d.id] = '문제가 생겼어요: ' + d.message; }
      add(`<div class="msg err">${esc(s.name || '오류')}: ${esc(d.message)}</div>`); }
    if (d.type === 'final') { finalText = d.text; Office.mark(d.id, 'done');
      add(`<div class="final"><h2>최종 결론${d.id ? ' · 정리 ' + esc(s.name) : ''}</h2><div class="ftext">${esc(d.text)}</div><button type="button" class="copy">결론 복사</button></div>`); }
  };
  const onSwap = (id, model) => { cfg.models[id] = model; save(); };
  try {
    await Engine.debate({ question: text, rounds: Number($('rounds').value), team: team(),
      plugins: PLUGINS.filter(p => chosen.has(p.id)), chairId: cfg.chair || 'gemini', mock: isMock(), onSwap }, send);
  } catch (err) { send({ type: 'error', message: String(err.message || err) }); }
  busy = false;
  if (finalText) { $('resultBtn').hidden = false; $('resultBtn').onclick(); }
  hint('회의 끝 · 직원을 누르면 각자 답을 볼 수 있어요');
  setTimeout(() => { if (!busy) { Office.release(); hint('바닥을 눌러 이동 · 가운데 테이블로 가면 회의 시작'); } }, 6000);
};

// ---------- 안드로이드 뒤로가기 ----------
let lastBack = 0;
NativeApp?.addListener('backButton', () => {
  if (!$('settings').hidden) return closeSettings();
  if (!$('plugs').hidden) { $('plugs').hidden = true; return; }
  const open = anyOpen();
  if (open === 'meeting') return $('leaveBtn').onclick();
  if (open) return closeSheet(open);
  if (Date.now() - lastBack < 2000) return NativeApp.exitApp();
  lastBack = Date.now(); toast('한 번 더 누르면 앱이 종료돼요');
});

// ---------- 시작 ----------
const old = store.get('cfg', null);  // 이전 버전 설정 옮기기
if (old?.orKey && !cfg.keys.openrouter) { cfg.keys.openrouter = old.orKey; save(); }
renderTeam(); renderPlugins();
const backCode = new URLSearchParams(location.search).get('code');
if (backCode) { history.replaceState(null, '', location.pathname); openSettings(); exchange(backCode); }
else if (isMock()) openSettings();
}
