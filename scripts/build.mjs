// Build assets/year-{light,dark}.svg: this year's totals of commits, changed lines and AI tokens.
// Runs on the owner's Mac: token counts come from local Claude Code / Codex logs (ccusage).
// Usage: node scripts/build.mjs   (GitHub token: $GITHUB_TOKEN, else `gh auth token --user wifecooky`)
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const LOGIN = 'wifecooky';
const now = new Date();
const YEAR = now.getUTCFullYear();
const token = process.env.GITHUB_TOKEN ||
  execFileSync('gh', ['auth', 'token', '--user', LOGIN], { encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function gh(path) {
  const r = await fetch(`https://api.github.com${path}`, {
    headers: { Authorization: `bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'profile-build' },
  });
  if (r.status === 202 || r.status === 204) return { status: r.status, body: null, link: '' };
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return { status: r.status, body: await r.json(), link: r.headers.get('link') || '' };
}

async function all(path) {
  const out = [];
  for (let p = 1; ; p++) {
    const { body, link } = await gh(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${p}`);
    out.push(...body);
    if (!link.includes('rel="next"')) return out;
  }
}

// Commits and changed lines: default-branch contributor stats of every repo pushed this year.
async function codeStats() {
  const repos = (await all('/user/repos?affiliation=owner,collaborator,organization_member'))
    .filter((r) => !r.fork && r.pushed_at >= `${YEAR}-01-01`);
  let commits = 0, add = 0, del = 0, active = 0, todo = repos.map((r) => r.full_name);
  for (let round = 0; todo.length && round < 8; round++) {
    const next = [];
    for (const name of todo) {
      const { status, body } = await gh(`/repos/${name}/stats/contributors`);
      if (status === 202) { next.push(name); continue; }
      const me = (body || []).find((c) => c.author && c.author.login === LOGIN);
      const weeks = (me ? me.weeks : []).filter((w) => w.c && new Date(w.w * 1000).getUTCFullYear() === YEAR);
      for (const w of weeks) { commits += w.c; add += w.a; del += w.d; }
      if (weeks.length) active++;
    }
    todo = next;
    if (todo.length) await sleep(6000);
  }
  if (todo.length) throw new Error(`stats still computing for ${todo.length} repos; run again in a minute`);
  return { commits, add, del, active };
}

function tokenStats() {
  const raw = execFileSync('npx', ['-y', 'ccusage@20.1.2', 'monthly', '--json', '--by-agent', '--since', `${YEAR}0101`],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 });
  let total = 0, cacheRead = 0;
  for (const row of JSON.parse(raw).monthly) {
    if (!row.period.startsWith(`${YEAR}-`)) continue;
    for (const a of row.agents || []) { total += a.totalTokens; cacheRead += a.cacheReadTokens || 0; }
  }
  return { total, cacheRead };
}

const code = await codeStats();
const tok = tokenStats();

// ---- drawing ----
const THEMES = {
  light: { fg: '#1f2328', muted: '#59636e', line: '#d1d9e0', add: '#1a7f37', del: '#cf222e' },
  dark: { fg: '#f0f6fc', muted: '#9198a1', line: '#3d444d', add: '#3fb950', del: '#f85149' },
};
const font = `-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans SC','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const grp = (n) => Math.round(n).toLocaleString('en-US');
function cn(n) {
  if (n >= 1e8) return `${(n / 1e8).toFixed(n >= 1e10 ? 0 : 1)} 亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(n >= 1e6 ? 0 : 1)} 万`;
  return grp(n);
}

function stat(x, t, title, big, sub) {
  return `<text x="${x}" y="50" font-size="13" fill="${t.muted}">${esc(title)}</text>` +
    `<text x="${x}" y="92" font-size="34" font-weight="600" fill="${t.fg}">${big}</text>` +
    `<text x="${x}" y="116" font-size="12" fill="${t.muted}">${esc(sub)}</text>`;
}

function svg(t) {
  const W = 840, H = 128;
  const cachePct = tok.total ? Math.round((tok.cacheRead / tok.total) * 100) : 0;
  const cols = [0, 250, 580];
  const lines = `<tspan fill="${t.add}">+${cn(code.add)}</tspan><tspan fill="${t.muted}" font-weight="400"> / </tspan><tspan fill="${t.del}">−${cn(code.del)}</tspan>`;
  const label = `${YEAR} 年到目前：commits ${grp(code.commits)}，代码增加 ${grp(code.add)} 行、删除 ${grp(code.del)} 行，AI 编程 token ${cn(tok.total)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${font}" role="img" aria-label="${esc(label)}">
<text x="0" y="16" font-size="18" font-weight="600" fill="${t.fg}">${YEAR} 年到目前</text>
<text x="${W}" y="16" text-anchor="end" font-size="12" fill="${t.muted}">数据截至 ${now.toISOString().slice(0, 10)}</text>
<line x1="${cols[1] - 24}" x2="${cols[1] - 24}" y1="38" y2="120" stroke="${t.line}"/>
<line x1="${cols[2] - 24}" x2="${cols[2] - 24}" y1="38" y2="120" stroke="${t.line}"/>
${stat(cols[0], t, 'Commits', grp(code.commits), `分布在 ${code.active} 个仓库（含私有）`)}
${stat(cols[1], t, '代码行数（增加 / 删除）', lines, '含数据文件和生成文件')}
${stat(cols[2], t, 'AI 编程用掉的 token', cn(tok.total), `${cachePct}% 是缓存读取 · 按本机日志统计`)}
</svg>
`;
}

mkdirSync(new URL('../assets/', import.meta.url), { recursive: true });
for (const [name, t] of Object.entries(THEMES)) writeFileSync(new URL(`../assets/year-${name}.svg`, import.meta.url), svg(t));
console.log({ ...code, tokens: tok.total, cacheRead: tok.cacheRead });
