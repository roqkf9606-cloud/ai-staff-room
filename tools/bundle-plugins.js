// plugins 폴더(JSON 플러그인 + SKILL.md 스킬)를 앱 안에 넣을 www/plugins.js 로 묶습니다.
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'plugins'), out = [];
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
  const f = path.join(d, e.name);
  if (e.isDirectory()) { walk(f); continue; }
  if (e.name.endsWith('.json') && d === dir) {
    const p = JSON.parse(fs.readFileSync(f, 'utf8')); if (p.id && p.instructions) out.push({ ...p, kind: '플러그인' });
  } else if (e.name === 'SKILL.md') {
    const t = fs.readFileSync(f, 'utf8'), fm = t.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/), meta = {};
    if (fm) for (const l of fm[1].split('\n')) { const m = l.match(/^(\w[\w-]*):\s*(.*)$/); if (m) meta[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
    const rel = path.relative(dir, d).split(path.sep);
    out.push({ id: 'skill:' + rel.join('/'), name: meta.name || path.basename(d), description: meta.description || '',
      kind: '스킬', group: rel[0], instructions: (fm ? t.slice(fm[0].length) : t).trim().slice(0, 20000) });
  } } };
if (fs.existsSync(dir)) walk(dir);
fs.writeFileSync(path.join(__dirname, '..', 'www', 'plugins.js'), 'window.PLUGINS = ' + JSON.stringify(out, null, 1).replace(/</g, '\\u003c') + ';\n');
console.log(`플러그인·스킬 ${out.length}개를 묶었어요.`);
