{
const COLORS = {claude:'#d97757',chatgpt:'#10a37f',gemini:'#4285f4',perplexity:'#20b8cd',grok:'#9aa0a6',deepseek:'#4d6bfe'};
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = { get(k, d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch{return d}}, set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}} };
const PLUGINS = window.PLUGINS || [];
let cfg = store.get('cfg', {}), chosen = new Set(store.get('plugins', [])), busy = false;

const staffList = () => STAFF_DEFS.map(d => ({ ...d, key: cfg[d.id]?.key || '', model: cfg[d.id]?.model || d.model }));
const team = () => { const all = staffList(), on = all.filter(s => s.key); return on.length ? on : all.slice(0, 3); };
const isMock = () => !staffList().some(s => s.key);
const byId = id => STAFF_DEFS.find(s => s.id === id) || { name: id || '', role: '' };

function renderTeam() {
  $('team').innerHTML = team().map(s => `<span class="chip"><span class="dot" style="background:${COLORS[s.id]}"></span>${esc(s.name)}</span>`).join('')
    + (isMock() ? '<span class="chip mock">연습 모드</span>' : '');
}
function renderPlugins() {
  PLUGINS.forEach(() => {}); [...chosen].forEach(id => PLUGINS.some(p => p.id === id) || chosen.delete(id));
  const groups = {};
  PLUGINS.forEach(p => (groups[p.kind === '스킬' ? '스킬 · ' + p.group : '플러그인'] ||= []).push(p));
  $('plugs').innerHTML = Object.entries(groups).map(([g, list]) => `<h3>${esc(g)}</h3>` + list.map(p =>
    `<label><input type="checkbox" value="${esc(p.id)}" ${chosen.has(p.id)?'checked':''}><span>${esc(p.name)}<small>${esc(p.description)}</small></span></label>`).join('')).join('');
  $('plugCount').textContent = chosen.size;
}
$('plugs').addEventListener('change', e => { e.target.checked ? chosen.add(e.target.value) : chosen.delete(e.target.value); store.set('plugins', [...chosen]); $('plugCount').textContent = chosen.size; });
$('plugBtn').onclick = () => $('plugs').hidden = !$('plugs').hidden;

// 설정 화면
function openSettings() {
  $('aiList').innerHTML = staffList().map(s => `<div class="ai"><b><span class="dot" style="background:${COLORS[s.id]}"></span>${esc(s.name)} <small>${esc(s.role)}</small></b>
    <input id="key-${s.id}" type="password" autocomplete="off" placeholder="API 키 (${esc(s.keyUrl)}에서 발급)" value="${esc(s.key)}">
    <input id="model-${s.id}" type="text" autocomplete="off" placeholder="모델 이름" value="${esc(s.model)}"></div>`).join('');
  $('chair').innerHTML = STAFF_DEFS.map(s => `<option value="${s.id}" ${ (cfg.chair || 'claude') === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  $('settings').hidden = false;
}
$('setBtn').onclick = openSettings;
$('saveSet').onclick = () => {
  STAFF_DEFS.forEach(s => { cfg[s.id] = { key: $('key-' + s.id).value.trim(), model: $('model-' + s.id).value.trim() || s.model }; });
  cfg.chair = $('chair').value; store.set('cfg', cfg);
  $('settings').hidden = true; renderTeam();
};

const q = $('q');
q.addEventListener('input', () => { q.style.height = 'auto'; q.style.height = q.scrollHeight + 'px'; });
$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const text = q.value.trim();
  if (!text || busy) return;
  busy = true; $('send').disabled = true; $('plugs').hidden = true; $('empty')?.remove();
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
    if (d.type === 'final') add(`<div class="final"><h2>최종 결론${d.id ? ' · 정리 ' + esc(s.name) : ''}</h2>${esc(d.text)}</div>`);
  };
  try {
    await Engine.debate({ question: text, rounds: Number($('rounds').value), team: team(),
      plugins: PLUGINS.filter(p => chosen.has(p.id)), chairId: cfg.chair || 'claude', mock: isMock() }, send);
  } catch (err) { send({ type: 'error', message: String(err.message || err) }); }
  wait.remove(); busy = false; $('send').disabled = false;
});

renderTeam(); renderPlugins();
}
