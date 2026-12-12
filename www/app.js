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

function renderTeam() {
  $('team').innerHTML = team().map(s => `<span class="chip"><span class="dot" style="background:${COLORS[s.id]}"></span>${esc(s.name)}</span>`).join('')
    + (isMock() ? '<span class="chip mock">연습 모드 · 설정에서 AI 연결</span>' : '');
}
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

// ---------- 대화 ----------
const q = $('q');
q.addEventListener('input', () => { q.style.height = 'auto'; q.style.height = q.scrollHeight + 'px'; });
$('newBtn').onclick = () => {
  if (busy) return toast('회의가 끝난 뒤에 새로 시작할 수 있어요');
  $('feed').innerHTML = '<div class="empty" id="empty"><b>대표님, 무엇을 논의할까요?</b>질문하면 AI 직원들이 각자 답하고, 서로의 답을 검토·반박한 뒤 하나의 결론을 냅니다.</div>';
};
$('feed').addEventListener('click', async e => {
  const b = e.target.closest('.copy'); if (!b) return;
  try { await navigator.clipboard.writeText(b.parentElement.querySelector('.ftext').textContent); toast('복사했어요'); }
  catch { toast('복사하지 못했어요. 글자를 길게 눌러 복사해 주세요'); }
});
$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const text = q.value.trim();
  if (!text || busy) return;
  busy = true; $('send').disabled = true; $('plugs').hidden = true; $('empty')?.remove(); q.blur();
  const feed = $('feed');
  feed.insertAdjacentHTML('beforeend', `<div class="q">${esc(text)}</div><div class="wait">직원들이 생각하는 중…</div>`);
  const wait = feed.lastElementChild;
  q.value = ''; q.style.height = 'auto';
  const add = html => { wait.insertAdjacentHTML('beforebegin', html); feed.scrollTop = feed.scrollHeight; };
  const send = d => {
    const s = byId(d.id);
    if (d.type === 'start' && d.plugins.length) add(`<div class="round">켜진 플러그인·스킬: ${esc(d.plugins.join(', '))}</div>`);
    if (d.type === 'round') add(`<div class="round">${esc(d.title)}</div>`);
    if (d.type === 'msg') add(`<details class="msg"><summary><span class="dot" style="background:${COLORS[d.id]}"></span>${esc(s.name)} <span class="role">${esc(s.role)}</span></summary><div class="body">${esc(d.text)}</div></details>`);
    if (d.type === 'error') add(`<div class="msg err">${esc(s.name || '오류')}: ${esc(d.message)}</div>`);
    if (d.type === 'final') add(`<div class="final"><h2>최종 결론${d.id ? ' · 정리 ' + esc(s.name) : ''}</h2><div class="ftext">${esc(d.text)}</div><button type="button" class="copy">결론 복사</button></div>`);
  };
  const onSwap = (id, model) => { cfg.models[id] = model; save(); };
  try {
    await Engine.debate({ question: text, rounds: Number($('rounds').value), team: team(),
      plugins: PLUGINS.filter(p => chosen.has(p.id)), chairId: cfg.chair || 'gemini', mock: isMock(), onSwap }, send);
  } catch (err) { send({ type: 'error', message: String(err.message || err) }); }
  wait.remove(); busy = false; $('send').disabled = false;
});

// ---------- 안드로이드 뒤로가기 ----------
let lastBack = 0;
NativeApp?.addListener('backButton', () => {
  if (!$('settings').hidden) return closeSettings();
  if (!$('plugs').hidden) { $('plugs').hidden = true; return; }
  const open = $('feed').querySelector('details[open]');
  if (open) { open.open = false; return; }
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
