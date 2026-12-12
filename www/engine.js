// 회의 엔진: 핸드폰 안에서 각 AI에 직접 연결해 토론을 진행합니다.
// 앱(Capacitor)에서는 CapacitorHttp가 fetch를 네이티브 요청으로 바꿔 주므로 브라우저 제한(CORS) 없이 호출됩니다.

// 연결 방법(제공처). free: 결제 없이 쓸 수 있는지
window.PROVIDERS = {
  google:     { name: 'Google AI Studio', free: true,  how: 'key',   keyUrl: 'https://aistudio.google.com/apikey',
                note: '구글 계정으로 로그인 → "Create API key" → 복사해서 붙여넣기. 카드 등록 없이 무료.' },
  groq:       { name: 'Groq',             free: true,  how: 'key',   keyUrl: 'https://console.groq.com/keys',
                note: '구글 계정으로 로그인 → "Create API Key" → 복사해서 붙여넣기. 카드 등록 없이 무료.' },
  openrouter: { name: 'OpenRouter',       free: true,  how: 'login', keyUrl: 'https://openrouter.ai/settings/keys',
                note: '버튼을 눌러 로그인만 하면 연결돼요. 무료 모델은 하루 50번까지 (결제 불필요).' },
  anthropic:  { name: 'Anthropic',        free: false, how: 'key',   keyUrl: 'https://console.anthropic.com/settings/keys',
                note: 'Claude 구독(Pro·Max) 계정 로그인은 Anthropic 규정상 다른 앱에서 쓸 수 없어서, 별도 API 키(쓴 만큼 결제)가 필요해요. 없으면 Claude 없이 회의해요.' },
};

// 직원. pick: 모델이 바뀌거나 사라졌을 때 목록에서 대신 고를 이름 패턴
window.STAFF_DEFS = [
  { id: 'gemini',   name: 'Gemini',   role: '데이터·계산 검증 담당',      provider: 'google',     model: 'gemini-flash-latest', pick: /gemini-.*flash(?!.*(image|tts|live|audio))/ },
  { id: 'chatgpt',  name: 'ChatGPT',  role: '아이디어·폭넓은 지식 담당',  provider: 'groq',       model: 'openai/gpt-oss-120b', pick: /gpt-oss/ },
  { id: 'llama',    name: 'Llama',    role: '반대 의견·허점 찾기 담당',   provider: 'groq',       model: 'llama-3.3-70b-versatile', pick: /llama/ },
  { id: 'deepseek', name: 'DeepSeek', role: '단계별 추론 담당',           provider: 'openrouter', model: 'deepseek/deepseek-chat-v3-0324:free', pick: /deepseek.*:free$/ },
  { id: 'qwen',     name: 'Qwen',     role: '실무 정리·한국어 문장 담당', provider: 'openrouter', model: 'qwen/qwen3-235b-a22b:free', pick: /qwen.*:free$/ },
  { id: 'claude',   name: 'Claude',   role: '논리 검토·최종 정리 담당',   provider: 'anthropic',  model: 'claude-sonnet-5-5', pick: /claude-sonnet/ },
];

window.Engine = (() => {
  const BASE = { groq: 'https://api.groq.com/openai/v1', openrouter: 'https://openrouter.ai/api/v1' };
  const err = (status, msg) => Object.assign(new Error(msg || `오류 ${status}`), { status });

  async function raw(s, system, user) {
    const signal = AbortSignal.timeout ? AbortSignal.timeout(120000) : undefined;
    let r, j;
    if (s.provider === 'anthropic') {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', 'x-api-key': s.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: s.model, max_tokens: 4000, system, messages: [{ role: 'user', content: user }] }),
      });
      j = await r.json().catch(() => ({}));
      if (!r.ok) throw err(r.status, j.error?.message);
      return j.content.map(c => c.text || '').join('');
    }
    if (s.provider === 'google') {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.model)}:generateContent`, {
        method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': s.key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }] }),
      });
      j = await r.json().catch(() => ({}));
      if (!r.ok) throw err(r.status, j.error?.message);
      return (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    }
    r = await fetch(`${BASE[s.provider]}/chat/completions`, {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${s.key}`, 'X-Title': 'AI Staff Room' },
      body: JSON.stringify({ model: s.model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    });
    j = await r.json().catch(() => ({}));
    if (!r.ok) throw err(r.status, j.error?.message);
    return j.choices?.[0]?.message?.content || '';
  }

  // 무료 모델은 자주 바뀌어서, 모델이 사라지면 목록에서 비슷한 모델을 골라 다시 시도
  async function listModels(s) {
    if (s.provider === 'google') {
      const j = await (await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': s.key } })).json();
      return (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, ''));
    }
    if (s.provider === 'anthropic') return [];
    const j = await (await fetch(`${BASE[s.provider]}/models`, { headers: { authorization: `Bearer ${s.key}` } })).json();
    return (j.data || []).map(m => m.id);
  }
  async function callAI(s, system, user, mock, onSwap) {
    if (mock) {
      await new Promise(r => setTimeout(r, 2500 + Math.random() * 2500));
      return `[연습 모드 · ${s.name}] ${s.role} 관점의 답변 예시예요. 설정에서 무료 AI를 연결하면 실제 답이 나와요.\n\n질문: ${user.slice(0, 100)}…`;
    }
    try { return await raw(s, system, user); }
    catch (e) {
      if (![400, 404, 410, 429, 503].includes(e.status)) throw e;
      const list = (await listModels(s).catch(() => [])).filter(id => s.pick.test(id) && id !== s.model);
      const alt = list.sort((a, b) => b.localeCompare(a))[0] || (s.provider === 'openrouter' && s.model !== 'openrouter/free' ? 'openrouter/free' : null);
      if (!alt) throw e;
      s.model = alt; onSwap?.(s.id, alt);
      return await raw(s, system, user);
    }
  }

  const sysFor = (s, team, plugins) =>
    `당신은 'AI 직원 회의실'의 직원 ${s.name}입니다. 맡은 역할: ${s.role}.\n` +
    `함께 일하는 동료: ${team.filter(t => t.id !== s.id).map(t => `${t.name}(${t.role})`).join(', ')}.\n` +
    `대표님의 질문에 반드시 한국어로, 핵심부터 간결하게 답하세요. 계산이 있으면 과정을 보여 주고, 확실하지 않은 것은 확실하지 않다고 말하세요.` +
    plugins.filter(p => !p.staff || p.staff.includes(s.id)).map(p =>
      `\n\n[${p.kind}: ${p.name}]\n아래 지침을 따라 일하세요. 파일 만들기·캘린더 등록처럼 할 수 없는 도구 작업은 그 결과물을 글로 작성해 주세요.\n${p.instructions}`).join('');

  function friendly(e) {
    if (e.status === 401 || e.status === 403) return '연결 키가 맞지 않아요. 설정에서 다시 연결해 주세요.';
    if (e.status === 429) return '오늘 무료 사용량을 다 썼거나 너무 빨리 물어봤어요. 잠시 뒤 다시 해 보세요.';
    if (e.status === 402) return '이 AI는 결제가 필요한 상태예요.';
    return String(e.message || e);
  }

  async function debate({ question, rounds, team, plugins, chairId, mock, onSwap }, send) {
    const sys = s => sysFor(s, team, plugins);
    const call = (s, u) => callAI(s, sys(s), u, mock, onSwap);
    const latest = {};
    send({ type: 'start', plugins: plugins.map(p => p.name) });

    send({ type: 'round', stage: 'work', title: '1라운드 · 각자 답변' });
    await Promise.all(team.map(async s => {
      try { latest[s.id] = await call(s, question); send({ type: 'msg', id: s.id, text: latest[s.id] }); }
      catch (e) { send({ type: 'error', id: s.id, message: friendly(e) }); }
    }));

    for (let r = 2; r <= rounds + 1; r++) {
      send({ type: 'round', stage: 'review', title: `${r}라운드 · 교차 검토` });
      const snap = { ...latest };
      await Promise.all(team.filter(s => snap[s.id]).map(async s => {
        const others = team.filter(t => t.id !== s.id && snap[t.id]).map(t => `### ${t.name}의 답변\n${snap[t.id]}`).join('\n\n');
        if (!others) return;
        const prompt = `대표님 질문:\n${question}\n\n당신의 이전 답변:\n${snap[s.id]}\n\n동료들의 답변:\n${others}\n\n` +
          `동료 답변에서 틀린 점, 빠진 점, 계산 오류를 이름을 들어 지적하고 궁금한 점은 질문하세요. ` +
          `그다음 그 내용을 반영해 당신의 수정된 답을 제시하세요. 형식: "검토:" 다음 "수정 답변:".`;
        try { latest[s.id] = await call(s, prompt); send({ type: 'msg', id: s.id, text: latest[s.id] }); }
        catch (e) { send({ type: 'error', id: s.id, message: friendly(e) }); }
      }));
    }

    const chair = team.find(s => s.id === chairId && latest[s.id]) || team.find(s => latest[s.id]);
    if (!chair) return send({ type: 'final', text: '모든 직원이 답하지 못했어요. 설정에서 연결 상태를 확인해 주세요.' });
    send({ type: 'round', stage: 'final', chair: chair.id, title: `최종 결론 · 의장 ${chair.name}` });
    const all = team.filter(t => latest[t.id]).map(t => `### ${t.name}\n${latest[t.id]}`).join('\n\n');
    const finalPrompt = `대표님 질문:\n${question}\n\n토론을 거친 직원들의 최종 답변:\n${all}\n\n` +
      `당신은 회의 의장입니다. 모두가 동의한 내용과 근거가 가장 탄탄한 내용으로 하나의 완성된 답을 만드세요. ` +
      `계산은 다시 검산하세요. 마지막에 "남은 이견:"으로 직원들 의견이 끝까지 갈린 부분을 한두 줄로 적으세요(없으면 "없음").`;
    try { send({ type: 'final', id: chair.id, text: await call(chair, finalPrompt) }); }
    catch (e) { send({ type: 'error', id: chair.id, message: friendly(e) }); }
  }
  return { debate };
})();
