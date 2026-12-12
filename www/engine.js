// 회의 엔진: 핸드폰 안에서 각 AI에 직접 연결해 토론을 진행합니다.
// 앱(Capacitor)에서는 CapacitorHttp가 fetch를 네이티브 요청으로 바꿔 주므로 브라우저 제한(CORS) 없이 호출됩니다.
window.STAFF_DEFS = [
  { id: 'claude',     name: 'Claude',     role: '논리 검토·정리 담당', type: 'anthropic', model: 'claude-sonnet-5-5', keyUrl: 'https://console.anthropic.com/settings/keys', orModel: 'anthropic/claude-sonnet-4.5' },
  { id: 'chatgpt',    name: 'ChatGPT',    role: '아이디어·폭넓은 지식 담당', type: 'openai', base: 'https://api.openai.com/v1', model: 'gpt-5', keyUrl: 'https://platform.openai.com/api-keys', orModel: 'openai/gpt-5' },
  { id: 'gemini',     name: 'Gemini',     role: '데이터·계산 검증 담당', type: 'gemini', model: 'gemini-2.5-pro', keyUrl: 'https://aistudio.google.com/apikey', orModel: 'google/gemini-2.5-pro' },
  { id: 'perplexity', name: 'Perplexity', role: '최신 정보·출처 조사 담당', type: 'openai', base: 'https://api.perplexity.ai', model: 'sonar-pro', keyUrl: 'https://www.perplexity.ai/settings/api', orModel: 'perplexity/sonar-pro' },
  { id: 'grok',       name: 'Grok',       role: '반대 의견·실시간 트렌드 담당', type: 'openai', base: 'https://api.x.ai/v1', model: 'grok-4', keyUrl: 'https://console.x.ai', orModel: 'x-ai/grok-4' },
  { id: 'deepseek',   name: 'DeepSeek',   role: '단계별 추론 담당', type: 'openai', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', keyUrl: 'https://platform.deepseek.com/api_keys', orModel: 'deepseek/deepseek-chat' },
];

window.Engine = (() => {
  async function callAI(s, system, user, mock) {
    if (mock) {
      await new Promise(r => setTimeout(r, 400 + Math.random() * 800));
      return `[연습 모드 · ${s.name}] ${s.role} 관점의 답변 예시예요. 설정에서 API 키를 넣으면 실제 답이 나와요.\n\n질문: ${user.slice(0, 100)}…`;
    }
    const signal = AbortSignal.timeout ? AbortSignal.timeout(120000) : undefined;
    let r, j;
    if (s.type === 'anthropic') {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', 'x-api-key': s.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: s.model, max_tokens: 4000, system, messages: [{ role: 'user', content: user }] }),
      });
      j = await r.json();
      if (!r.ok) throw new Error(j.error?.message || r.status);
      return j.content.map(c => c.text || '').join('');
    }
    if (s.type === 'gemini') {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.model)}:generateContent`, {
        method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': s.key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }] }),
      });
      j = await r.json();
      if (!r.ok) throw new Error(j.error?.message || r.status);
      return (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    }
    r = await fetch(`${s.base}/chat/completions`, {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${s.key}` },
      body: JSON.stringify({ model: s.model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    });
    j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || r.status);
    return j.choices[0].message.content;
  }

  const sysFor = (s, team, plugins) =>
    `당신은 'AI 직원 회의실'의 직원 ${s.name}입니다. 맡은 역할: ${s.role}.\n` +
    `함께 일하는 동료: ${team.filter(t => t.id !== s.id).map(t => `${t.name}(${t.role})`).join(', ')}.\n` +
    `대표님의 질문에 한국어로, 핵심부터 간결하게 답하세요. 계산이 있으면 과정을 보여 주고, 확실하지 않은 것은 확실하지 않다고 말하세요.` +
    plugins.filter(p => !p.staff || p.staff.includes(s.id)).map(p =>
      `\n\n[${p.kind}: ${p.name}]\n아래 지침을 따라 일하세요. 파일 만들기·캘린더 등록처럼 할 수 없는 도구 작업은 그 결과물을 글로 작성해 주세요.\n${p.instructions}`).join('');

  async function debate({ question, rounds, team, plugins, chairId, mock }, send) {
    const sys = s => sysFor(s, team, plugins);
    const latest = {};
    send({ type: 'start', plugins: plugins.map(p => p.name) });

    send({ type: 'round', title: '1라운드 · 각자 답변' });
    await Promise.all(team.map(async s => {
      try { latest[s.id] = await callAI(s, sys(s), question, mock); send({ type: 'msg', id: s.id, text: latest[s.id] }); }
      catch (e) { send({ type: 'error', id: s.id, message: String(e.message || e) }); }
    }));

    for (let r = 2; r <= rounds + 1; r++) {
      send({ type: 'round', title: `${r}라운드 · 교차 검토` });
      const snap = { ...latest };
      await Promise.all(team.filter(s => snap[s.id]).map(async s => {
        const others = team.filter(t => t.id !== s.id && snap[t.id]).map(t => `### ${t.name}의 답변\n${snap[t.id]}`).join('\n\n');
        if (!others) return;
        const prompt = `대표님 질문:\n${question}\n\n당신의 이전 답변:\n${snap[s.id]}\n\n동료들의 답변:\n${others}\n\n` +
          `동료 답변에서 틀린 점, 빠진 점, 계산 오류를 이름을 들어 지적하고 궁금한 점은 질문하세요. ` +
          `그다음 그 내용을 반영해 당신의 수정된 답을 제시하세요. 형식: "검토:" 다음 "수정 답변:".`;
        try { latest[s.id] = await callAI(s, sys(s), prompt, mock); send({ type: 'msg', id: s.id, text: latest[s.id] }); }
        catch (e) { send({ type: 'error', id: s.id, message: String(e.message || e) }); }
      }));
    }

    const chair = team.find(s => s.id === chairId && latest[s.id]) || team.find(s => latest[s.id]);
    if (!chair) return send({ type: 'final', text: '모든 직원이 답하지 못했어요. 설정에서 API 키와 모델 이름을 확인해 주세요.' });
    send({ type: 'round', title: `최종 결론 · 의장 ${chair.name}` });
    const all = team.filter(t => latest[t.id]).map(t => `### ${t.name}\n${latest[t.id]}`).join('\n\n');
    const finalPrompt = `대표님 질문:\n${question}\n\n토론을 거친 직원들의 최종 답변:\n${all}\n\n` +
      `당신은 회의 의장입니다. 모두가 동의한 내용과 근거가 가장 탄탄한 내용으로 하나의 완성된 답을 만드세요. ` +
      `계산은 다시 검산하세요. 마지막에 "남은 이견:"으로 직원들 의견이 끝까지 갈린 부분을 한두 줄로 적으세요(없으면 "없음").`;
    try { send({ type: 'final', id: chair.id, text: await callAI(chair, sys(chair), finalPrompt, mock) }); }
    catch (e) { send({ type: 'error', id: chair.id, message: String(e.message || e) }); }
  }
  return { debate };
})();
